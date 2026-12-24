import crypto from "node:crypto";
import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { z } from "zod";
import {
  REACTION_EMOJIS,
  RepostItemSchema,
  RoomSettingsSchema,
  type LiveReactionEvent,
} from "./src/lib/types";
import { getRoomManager, sanitizeRoomForClient } from "./src/server/gameEngine";

const dev =
  !process.argv.includes("--prod") && process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const JoinEventSchema = z.object({
  code: z.string().trim().min(6).max(6),
  displayName: z.string().trim().min(1).max(24),
  avatarId: z.string().min(1).max(24).default("flame"),
  sessionToken: z.string().optional(),
  deviceId: z.string().max(100).optional(),
});

const SocialUpdateSchema = z.object({
  code: z.string().trim().min(6).max(6),
  platform: z.enum(["instagram", "tiktok"]),
  handle: z.string().trim().min(1).max(60),
  syncMode: z.enum(["oauth_api", "json_export", "manual_links", "demo"]),
  reposts: z.array(RepostItemSchema).max(40),
});

const SetRepostsSchema = z.object({
  code: z.string().trim().min(6).max(6),
  reposts: z.array(RepostItemSchema).max(40),
});

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  const io = new Server(httpServer, {
    path: "/socket.io",
    cors: {
      origin: process.env.NEXT_PUBLIC_APP_URL || true,
      credentials: true,
    },
  });

  const roomManager = getRoomManager();

  roomManager.setStateChangeListener((roomCode: string) => {
    const room = roomManager.getRoom(roomCode);
    if (!room) return;
    io.to(roomCode).emit("room:state", sanitizeRoomForClient(room));
  });

  // Periodic RGPD TTL cleanup every 15 minutes
  setInterval(() => {
    roomManager.purgeExpiredRooms();
  }, 15 * 60 * 1000).unref();

  io.on("connection", (socket) => {
    let boundRoomCode: string | null = null;
    let boundPlayerId: string | null = null;
    let lastReactionAt = 0;

    socket.on("room:join", (rawPayload, ack?: (res: unknown) => void) => {
      const parsed = JoinEventSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: "Données d'entrée invalides." });
        return;
      }

      const forwarded = socket.handshake.headers["x-forwarded-for"];
      const clientIp = (
        Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0] || socket.handshake.address || ""
      ).trim();
      const userAgent = String(socket.handshake.headers["user-agent"] || "");

      const result = roomManager.joinOrReconnectPlayer({
        code: parsed.data.code.toUpperCase(),
        displayName: parsed.data.displayName,
        avatarId: parsed.data.avatarId,
        sessionToken: parsed.data.sessionToken,
        deviceId: parsed.data.deviceId,
        clientIp,
        userAgent,
        socketId: socket.id,
      });

      if ("error" in result) {
        ack?.({ error: result.error });
        return;
      }

      if (result.replacedSocketId) {
        const oldSocket = io.sockets.sockets.get(result.replacedSocketId);
        oldSocket?.leave(result.room.code);
      }

      boundRoomCode = result.room.code;
      boundPlayerId = result.player.id;
      socket.join(result.room.code);

      ack?.({
        playerId: result.player.id,
        sessionToken: result.player.sessionToken,
        state: sanitizeRoomForClient(result.room),
        chatMessages: result.room.chatMessages,
        myReposts: result.player.reposts,
      });
    });

    socket.on("room:setReposts", (rawPayload, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) {
        ack?.({ error: "Session joueur non initialisée." });
        return;
      }
      const parsed = SetRepostsSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: "Format de liens invalide." });
        return;
      }
      const res = roomManager.setPlayerReposts(
        boundRoomCode,
        boundPlayerId,
        parsed.data.reposts
      );
      ack?.(res);
    });

    socket.on("room:updateSocial", (rawPayload, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) {
        ack?.({ error: "Session joueur non initialisée." });
        return;
      }
      const parsed = SocialUpdateSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: "Format de republications invalide." });
        return;
      }

      const res = roomManager.updatePlayerSocial({
        code: boundRoomCode,
        playerId: boundPlayerId,
        connection: {
          platform: parsed.data.platform,
          handle: parsed.data.handle,
          syncMode: parsed.data.syncMode,
          repostCount: parsed.data.reposts.length,
          lastSyncedAt: new Date().toISOString(),
        },
        reposts: parsed.data.reposts,
      });
      ack?.(res);
    });

    socket.on("room:toggleReady", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const res = roomManager.toggleReady(boundRoomCode, boundPlayerId);
      ack?.(res);
    });

    socket.on("room:updateSettings", (rawSettings, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const parsed = RoomSettingsSchema.partial().safeParse(rawSettings);
      if (!parsed.success) {
        ack?.({ error: "Paramètres invalides." });
        return;
      }
      const res = roomManager.updateSettings(
        boundRoomCode,
        boundPlayerId,
        parsed.data
      );
      ack?.(res);
    });

    socket.on("room:addBot", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const res = roomManager.addDemoBot(boundRoomCode, boundPlayerId);
      ack?.(res);
    });

    socket.on("room:start", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const res = roomManager.startGame(boundRoomCode, boundPlayerId);
      ack?.(res);
    });

    socket.on("round:mediaEnded", () => {
      if (!boundRoomCode || !boundPlayerId) return;
      roomManager.reportMediaEnded(boundRoomCode, boundPlayerId, false);
    });

    socket.on("round:skipToVote", () => {
      if (!boundRoomCode || !boundPlayerId) return;
      roomManager.reportMediaEnded(boundRoomCode, boundPlayerId, true);
    });

    socket.on("round:vote", (rawPayload, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const guessedPlayerId =
        typeof rawPayload?.guessedPlayerId === "string"
          ? rawPayload.guessedPlayerId
          : "";
      const res = roomManager.submitVote(
        boundRoomCode,
        boundPlayerId,
        guessedPlayerId
      );
      ack?.(res);
    });

    socket.on("room:playAgain", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const res = roomManager.playAgain(boundRoomCode, boundPlayerId);
      ack?.(res);
    });

    socket.on("room:disconnectData", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const ok = roomManager.disconnectPlayerSocial(boundRoomCode, boundPlayerId);
      ack?.({ ok });
    });

    socket.on("room:kick", (rawPayload, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const targetPlayerId =
        typeof rawPayload?.targetPlayerId === "string"
          ? rawPayload.targetPlayerId
          : "";
      const res = roomManager.kickPlayer(
        boundRoomCode,
        boundPlayerId,
        targetPlayerId
      );
      if (res.ok && res.kickedSocketId) {
        io.to(res.kickedSocketId).emit("room:kicked");
        const kickedSocket = io.sockets.sockets.get(res.kickedSocketId);
        kickedSocket?.leave(boundRoomCode);
      }
      ack?.({ ok: res.ok, error: res.error });
    });

    socket.on("room:leave", (_, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const code = boundRoomCode;
      roomManager.leaveRoom(code, boundPlayerId);
      socket.leave(code);
      boundRoomCode = null;
      boundPlayerId = null;
      ack?.({ ok: true });
    });

    socket.on("room:reaction", (rawPayload) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const now = Date.now();
      if (now - lastReactionAt < 350) return; // Anti-spam throttle
      lastReactionAt = now;

      const emoji = rawPayload?.emoji;
      if (!REACTION_EMOJIS.includes(emoji)) return;

      const room = roomManager.getRoom(boundRoomCode);
      const player = room?.players.get(boundPlayerId);
      if (!room || !player) return;

      const event: LiveReactionEvent = {
        id: crypto.randomUUID(),
        playerId: player.id,
        playerName: player.displayName,
        emoji,
        createdAt: now,
      };
      io.to(boundRoomCode).emit("room:reaction", event);
    });

    socket.on("room:chat", (rawPayload, ack?: (res: unknown) => void) => {
      if (!boundRoomCode || !boundPlayerId) return;
      const text =
        typeof rawPayload?.text === "string" ? rawPayload.text : "";
      const res = roomManager.addChatMessage(
        boundRoomCode,
        boundPlayerId,
        text
      );
      if (res.ok && res.message) {
        io.to(boundRoomCode).emit("room:chat", res.message);
      }
      ack?.({ ok: res.ok, error: res.error });
    });

    socket.on("disconnect", () => {
      roomManager.markSocketDisconnected(socket.id);
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`> Repost Roulette ready on http://localhost:${port}`);
  });
});
