import crypto from "node:crypto";
import { buildDemoRepostsForPlayer } from "../lib/demoReposts";
import {
  persistRoomSnapshot,
  purgeExpiredRoomsInDb,
} from "./roomPersistence";
import type {
  ChatMessage,
  PlatformFilter,
  PodiumAward,
  PlayerPublicState,
  RepostItem,
  RoomClientState,
  RoomPhase,
  RoomSettings,
  RoundPublicState,
  SocialConnection,
  SocialPlatform,
  VoteRecordPublic,
} from "../lib/types";

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0, O, I, 1
const ROOM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours RGPD ephemeral TTL
const SPIN_DURATION_MS = 2500;
const REVEAL_DURATION_MS = 6000;
const HOST_MIGRATION_DELAY_MS = 15_000;
const MAX_CHAT_HISTORY = 50;

export const MIN_REPOSTS_TO_READY = 1;

export interface InternalVote {
  voterId: string;
  guessedPlayerId: string;
  responseTimeMs: number;
}

export interface InternalRound {
  roundNumber: number;
  repost: RepostItem;
  ownerPlayerId: string;
  startedAt: number;
  watchStartedAt: number | null;
  watchDeadlineAt: number | null;
  votingStartedAt: number | null;
  votingDeadlineAt: number | null;
  revealDeadlineAt: number | null;
  mediaEndedByPlayerIds: Set<string>;
  votes: Map<string, InternalVote>;
  resolvedVotes: VoteRecordPublic[];
  chameleonBonusPlayerId: string | null;
}

export interface InternalPlayer {
  id: string;
  sessionToken: string;
  clientIp: string;
  deviceKey: string;
  socketId: string | null;
  displayName: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  isBot: boolean;
  isSpectator: boolean;
  score: number;
  socialConnections: SocialConnection[];
  reposts: RepostItem[];
  correctGuesses: number;
  totalResponseTimeMs: number;
  timesDetected: number;
  timesOwnedRound: number;
}

export interface InternalRoom {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: Map<string, InternalPlayer>;
  disconnectedPlayers: Map<string, InternalPlayer>;
  usedRepostIds: Set<string>;
  lastOwnerPlayerId: string | null;
  roundsHistory: InternalRound[];
  currentRound: InternalRound | null;
  awards: PodiumAward[];
  chatMessages: ChatMessage[];
  createdAt: number;
  expiresAt: number;
}

export function generateRoomCode(existingCodes: Set<string>): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "";
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error("Impossible de générer un code salon unique.");
}

export function canPlayerMarkReady(
  player: Pick<InternalPlayer, "socialConnections" | "reposts">,
  platformFilter: PlatformFilter = "mixed"
): { ok: boolean; reason?: string } {
  const eligibleReposts = filterRepostsByPlatform(player.reposts, platformFilter);
  if (eligibleReposts.length < MIN_REPOSTS_TO_READY) {
    return {
      ok: false,
      reason: "Ajoute au moins 1 lien TikTok ou Reel Instagram pour pouvoir jouer.",
    };
  }

  return { ok: true };
}

export function filterRepostsByPlatform(
  reposts: RepostItem[],
  filter: PlatformFilter
): RepostItem[] {
  if (filter === "mixed") return reposts;
  return reposts.filter((item) => item.platform === filter);
}

/**
 * Fair 2-step random draw:
 * 1. Uniformly selects a player among eligible players (never biased by how many reposts each player has),
 *    avoiding consecutive turns for the same player when >= 2 players are eligible.
 * 2. Uniformly selects an unplayed repost from that chosen player.
 */
export function pickFairRoundRepost(
  players: InternalPlayer[],
  usedRepostIds: Set<string>,
  lastOwnerPlayerId: string | null,
  platformFilter: PlatformFilter,
  rng: () => number = Math.random
): { ownerPlayerId: string; repost: RepostItem } | null {
  const candidates = players
    .map((p) => ({
      player: p,
      available: filterRepostsByPlatform(p.reposts, platformFilter).filter(
        (r) => !usedRepostIds.has(r.id)
      ),
    }))
    .filter((entry) => entry.available.length > 0);

  if (candidates.length === 0) return null;

  const nonConsecutive =
    candidates.length > 1 && lastOwnerPlayerId
      ? candidates.filter((c) => c.player.id !== lastOwnerPlayerId)
      : candidates;

  const pool = nonConsecutive.length > 0 ? nonConsecutive : candidates;
  const chosenCandidate = pool[Math.floor(rng() * pool.length)];
  const chosenRepost =
    chosenCandidate.available[
      Math.floor(rng() * chosenCandidate.available.length)
    ];

  return {
    ownerPlayerId: chosenCandidate.player.id,
    repost: chosenRepost,
  };
}

export function calculateRoundScores(
  round: InternalRound,
  players: Map<string, InternalPlayer>,
  voteDurationMs: number
): {
  resolvedVotes: VoteRecordPublic[];
  chameleonBonusPlayerId: string | null;
} {
  const resolvedVotes: VoteRecordPublic[] = [];
  let correctNonOwnerVotes = 0;

  for (const vote of round.votes.values()) {
    const isCorrect = vote.guessedPlayerId === round.ownerPlayerId;
    let pointsAwarded = 0;

    if (isCorrect) {
      if (vote.voterId !== round.ownerPlayerId) {
        correctNonOwnerVotes++;
      }
      const speedRatio = Math.max(
        0,
        Math.min(1, 1 - vote.responseTimeMs / Math.max(1000, voteDurationMs))
      );
      const speedBonus = Math.round(speedRatio * 500);
      pointsAwarded = 1000 + speedBonus;
    }

    const voter = players.get(vote.voterId);
    if (voter) {
      voter.score += pointsAwarded;
      if (isCorrect) {
        voter.correctGuesses += 1;
        voter.totalResponseTimeMs += vote.responseTimeMs;
      }
    }

    resolvedVotes.push({
      voterId: vote.voterId,
      guessedPlayerId: vote.guessedPlayerId,
      responseTimeMs: vote.responseTimeMs,
      pointsAwarded,
      isCorrect,
    });
  }

  const owner = players.get(round.ownerPlayerId);
  let chameleonBonusPlayerId: string | null = null;
  if (owner) {
    owner.timesOwnedRound += 1;
    owner.timesDetected += correctNonOwnerVotes;

    // Bonus "Caméléon" si aucun adversaire n'a démasqué le propriétaire (avec >= 2 joueurs votants)
    const otherVotersCount = Array.from(round.votes.values()).filter(
      (v) => v.voterId !== round.ownerPlayerId
    ).length;
    if (otherVotersCount > 0 && correctNonOwnerVotes === 0) {
      owner.score += 250;
      chameleonBonusPlayerId = owner.id;
    }
  }

  return { resolvedVotes, chameleonBonusPlayerId };
}

export function computePodiumAwards(room: InternalRoom): PodiumAward[] {
  const players = Array.from(room.players.values());
  if (players.length === 0) return [];

  const awards: PodiumAward[] = [];

  // 1. Le Sniper (best average response time on correct guesses)
  const snipers = players
    .filter((p) => p.correctGuesses > 0)
    .sort(
      (a, b) =>
        a.totalResponseTimeMs / a.correctGuesses -
        b.totalResponseTimeMs / b.correctGuesses
    );
  if (snipers[0]) {
    const avgSec = (
      snipers[0].totalResponseTimeMs /
      snipers[0].correctGuesses /
      1000
    ).toFixed(1);
    awards.push({
      title: "Le Sniper",
      subtitle: "Réflexe de vote le plus rapide",
      playerId: snipers[0].id,
      playerName: snipers[0].displayName,
      metric: `${avgSec}s / bonne réponse`,
    });
  }

  // 2. Le Ninja (lowest detection rate among players who owned at least 1 round)
  const owners = players.filter((p) => p.timesOwnedRound > 0);
  const ninjas = [...owners].sort(
    (a, b) =>
      a.timesDetected / a.timesOwnedRound - b.timesDetected / b.timesOwnedRound
  );
  if (ninjas[0]) {
    awards.push({
      title: "Le Ninja",
      subtitle: "Republications les plus discrètes",
      playerId: ninjas[0].id,
      playerName: ninjas[0].displayName,
      metric: `${ninjas[0].timesDetected} démasquage(s)`,
    });
  }

  // 3. Le Repost le plus cramé (most detected)
  const exposed = [...owners].sort(
    (a, b) =>
      b.timesDetected / b.timesOwnedRound - a.timesDetected / a.timesOwnedRound
  );
  if (exposed[0] && exposed[0].timesDetected > 0) {
    awards.push({
      title: "Le Plus Cramé",
      subtitle: "Tout le salon reconnaît son feed",
      playerId: exposed[0].id,
      playerName: exposed[0].displayName,
      metric: `${exposed[0].timesDetected} fois démasqué`,
    });
  }

  return awards;
}

/**
 * STRICT ANTI-CHEAT SANITIZER:
 * Strips ownerPlayerId and individual vote choices during SPINNING, WATCHING, and VOTING.
 */
export function sanitizeRoomForClient(room: InternalRoom): RoomClientState {
  const players: PlayerPublicState[] = Array.from(room.players.values()).map(
    (p) => ({
      id: p.id,
      displayName: p.displayName,
      avatarId: p.avatarId,
      isHost: p.isHost,
      isReady: p.isReady,
      isConnected: p.isConnected,
      isBot: p.isBot,
      isSpectator: p.isSpectator,
      score: p.score,
      connectedPlatforms: p.socialConnections.map((c) => c.platform),
      socialConnections: p.socialConnections,
      repostCount: p.reposts.length,
    })
  );

  const canRevealOwner = room.phase === "REVEAL" || room.phase === "PODIUM";
  let currentRound: RoundPublicState | null = null;

  if (room.currentRound) {
    const r = room.currentRound;
    currentRound = {
      roundNumber: r.roundNumber,
      totalRounds: room.settings.totalRounds,
      repost: r.repost,
      startedAt: r.startedAt,
      watchStartedAt: r.watchStartedAt,
      watchDeadlineAt: r.watchDeadlineAt,
      votingStartedAt: r.votingStartedAt,
      votingDeadlineAt: r.votingDeadlineAt,
      revealDeadlineAt: r.revealDeadlineAt,
      votedPlayerIds: Array.from(r.votes.keys()),
      ownerPlayerId: canRevealOwner ? r.ownerPlayerId : null,
      votes: canRevealOwner ? r.resolvedVotes : null,
      chameleonBonusPlayerId: canRevealOwner ? r.chameleonBonusPlayerId : null,
    };
  }

  return {
    code: room.code,
    phase: room.phase,
    settings: room.settings,
    players,
    currentRound,
    awards: room.awards,
    expiresAt: room.expiresAt,
    serverTime: Date.now(),
  };
}

const DEMO_BOT_PROFILES = [
  { name: "Léa", avatarId: "cherry", platforms: ["instagram", "tiktok"] as SocialPlatform[] },
  { name: "Théo", avatarId: "bolt", platforms: ["tiktok"] as SocialPlatform[] },
  { name: "Inès", avatarId: "disco", platforms: ["instagram"] as SocialPlatform[] },
  { name: "Milo", avatarId: "ghost", platforms: ["instagram", "tiktok"] as SocialPlatform[] },
];

export class RoomManager {
  private rooms = new Map<string, InternalRoom>();
  private timers = new Map<string, NodeJS.Timeout>();
  private hostDisconnectTimers = new Map<string, NodeJS.Timeout>();
  private chatRateBuckets = new Map<string, number[]>();
  private onStateChange?: (roomCode: string) => void;

  constructor(onStateChange?: (roomCode: string) => void) {
    this.onStateChange = onStateChange;
  }

  setStateChangeListener(listener: (roomCode: string) => void) {
    this.onStateChange = listener;
  }

  private emitChange(roomCode: string) {
    const room = this.rooms.get(roomCode);
    if (room) {
      void persistRoomSnapshot(room);
    }
    this.onStateChange?.(roomCode);
  }

  private clearTimer(roomCode: string) {
    const existing = this.timers.get(roomCode);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(roomCode);
    }
  }

  private clearHostMigrationTimer(roomCode: string) {
    const existing = this.hostDisconnectTimers.get(roomCode);
    if (existing) {
      clearTimeout(existing);
      this.hostDisconnectTimers.delete(roomCode);
    }
  }

  private migrateHostIfNeeded(room: InternalRoom): boolean {
    const currentHost = Array.from(room.players.values()).find((p) => p.isHost);
    if (currentHost && currentHost.isConnected) return false;

    const nextHost = Array.from(room.players.values()).find(
      (p) => !p.isHost && !p.isBot && p.isConnected
    );
    if (!nextHost) return false;

    if (currentHost) currentHost.isHost = false;
    nextHost.isHost = true;
    return true;
  }

  createRoom(hostDisplayName: string, hostAvatarId: string): {
    room: InternalRoom;
    hostPlayer: InternalPlayer;
  } {
    const existingCodes = new Set(this.rooms.keys());
    const code = generateRoomCode(existingCodes);
    const now = Date.now();
    const hostId = crypto.randomUUID();
    const sessionToken = crypto.randomUUID();

    const hostPlayer: InternalPlayer = {
      id: hostId,
      sessionToken,
      clientIp: "",
      deviceKey: "",
      socketId: null,
      displayName: hostDisplayName.trim(),
      avatarId: hostAvatarId,
      isHost: true,
      isReady: false,
      isConnected: true,
      isBot: false,
      isSpectator: false,
      score: 0,
      socialConnections: [],
      reposts: [],
      correctGuesses: 0,
      totalResponseTimeMs: 0,
      timesDetected: 0,
      timesOwnedRound: 0,
    };

    const room: InternalRoom = {
      code,
      phase: "LOBBY",
      settings: {
        totalRounds: 5,
        voteDurationSec: 15,
        platformFilter: "mixed",
        maxWatchSec: 45,
      },
      players: new Map([[hostId, hostPlayer]]),
      disconnectedPlayers: new Map(),
      usedRepostIds: new Set(),
      lastOwnerPlayerId: null,
      roundsHistory: [],
      currentRound: null,
      awards: [],
      chatMessages: [],
      createdAt: now,
      expiresAt: now + ROOM_TTL_MS,
    };

    this.rooms.set(code, room);
    void persistRoomSnapshot(room);
    return { room, hostPlayer };
  }

  getActiveRoomCount(): number {
    return this.rooms.size;
  }

  getRoom(code: string): InternalRoom | undefined {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) return undefined;
    if (Date.now() > room.expiresAt) {
      this.deleteRoom(normalized);
      return undefined;
    }
    return room;
  }

  deleteRoom(code: string) {
    this.clearTimer(code);
    this.clearHostMigrationTimer(code);
    this.rooms.delete(code);
  }

  private removePlayerToHistory(room: InternalRoom, player: InternalPlayer) {
    const wasHost = player.isHost;
    room.players.delete(player.id);

    if (!player.isBot) {
      player.isConnected = false;
      player.isReady = false;
      player.isHost = false;
      player.socketId = null;
      room.disconnectedPlayers.set(player.sessionToken, player);
    }

    if (wasHost) {
      this.clearHostMigrationTimer(room.code);
      this.migrateHostIfNeeded(room);
    }

    // If a player leaves during VOTING, advance immediately if all remaining players voted
    if (room.phase === "VOTING" && room.currentRound) {
      const remainingVoters = Array.from(room.players.values()).filter(
        (p) => !p.isSpectator && (p.isConnected || p.isBot)
      );
      if (
        remainingVoters.length > 0 &&
        remainingVoters.every((p) => room.currentRound!.votes.has(p.id))
      ) {
        this.enterRevealPhase(room.code);
        return;
      }
    }

    if (room.phase === "LOBBY" && this.maybeAutoStart(room)) {
      return;
    }

    this.emitChange(room.code);
  }

  joinOrReconnectPlayer(params: {
    code: string;
    displayName: string;
    avatarId: string;
    sessionToken?: string;
    deviceId?: string;
    clientIp?: string;
    userAgent?: string;
    socketId: string;
  }):
    | { room: InternalRoom; player: InternalPlayer; replacedSocketId?: string | null }
    | { error: string } {
    const room = this.getRoom(params.code);
    if (!room) {
      return { error: "Salon introuvable ou expiré." };
    }

    const clientIp = (params.clientIp || "").trim();
    const userAgent = (params.userAgent || "").trim().slice(0, 200);
    const deviceKey = (params.deviceId || "").trim();
    const ipUaKey = clientIp && userAgent ? `${clientIp}|${userAgent}` : "";
    const normalizedName = params.displayName.trim().toLowerCase();

    const hasConnectedHost = (excludePlayerId?: string) =>
      Array.from(room.players.values()).some(
        (p) =>
          p.id !== excludePlayerId &&
          p.isHost &&
          !p.isBot &&
          p.isConnected
      );

    const matchesSameClient = (p: InternalPlayer): boolean => {
      if (p.isBot) return false;
      if (params.sessionToken && p.sessionToken === params.sessionToken) return true;
      if (deviceKey && p.deviceKey && p.deviceKey === deviceKey) return true;
      if (ipUaKey && p.clientIp && p.clientIp === ipUaKey) return true;
      if (
        clientIp &&
        p.clientIp &&
        p.clientIp.startsWith(`${clientIp}|`) &&
        normalizedName &&
        p.displayName.trim().toLowerCase() === normalizedName
      ) {
        return true;
      }
      return false;
    };

    const hydratePlayer = (p: InternalPlayer): {
      room: InternalRoom;
      player: InternalPlayer;
      replacedSocketId: string | null;
    } => {
      const replacedSocketId =
        p.socketId && p.socketId !== params.socketId ? p.socketId : null;
      p.socketId = params.socketId;
      p.isConnected = true;
      p.isSpectator = false;
      if (ipUaKey) p.clientIp = ipUaKey;
      if (deviceKey) p.deviceKey = deviceKey;
      if (params.sessionToken && p.sessionToken !== params.sessionToken && !deviceKey) {
        // Keep original sessionToken stable unless absent
      }
      if (p.isHost) {
        this.clearHostMigrationTimer(room.code);
      } else if (!hasConnectedHost(p.id)) {
        p.isHost = true;
      }
      if (params.displayName.trim()) {
        p.displayName = params.displayName.trim();
      }
      if (params.avatarId) {
        p.avatarId = params.avatarId;
      }
      return { room, player: p, replacedSocketId };
    };

    // 1. Reconnect / deduplicate player already active in room
    for (const p of room.players.values()) {
      if (matchesSameClient(p)) {
        const res = hydratePlayer(p);
        this.emitChange(room.code);
        return res;
      }
    }

    // 2. Restore player who previously left/closed the tab (preserves score & videos!)
    for (const [tokenKey, p] of room.disconnectedPlayers.entries()) {
      if (matchesSameClient(p)) {
        room.disconnectedPlayers.delete(tokenKey);
        const res = hydratePlayer(p);
        room.players.set(p.id, p);
        this.emitChange(room.code);
        return res;
      }
    }

    if (room.players.size >= 16) {
      return { error: "Ce salon est complet (16 participants max)." };
    }

    // 3. Anyone can join anytime, even mid-game, as an active player
    const playerId = crypto.randomUUID();
    const sessionToken = params.sessionToken || crypto.randomUUID();
    const player: InternalPlayer = {
      id: playerId,
      sessionToken,
      clientIp: ipUaKey,
      deviceKey,
      socketId: params.socketId,
      displayName: params.displayName.trim() || `Joueur ${room.players.size + 1}`,
      avatarId: params.avatarId || "cherry",
      isHost: !hasConnectedHost(),
      isReady: false,
      isConnected: true,
      isBot: false,
      isSpectator: false,
      score: 0,
      socialConnections: [],
      reposts: [],
      correctGuesses: 0,
      totalResponseTimeMs: 0,
      timesDetected: 0,
      timesOwnedRound: 0,
    };

    room.players.set(playerId, player);
    this.emitChange(room.code);
    return { room, player, replacedSocketId: null };
  }

  markSocketDisconnected(socketId: string) {
    for (const room of this.rooms.values()) {
      for (const player of room.players.values()) {
        if (player.socketId === socketId) {
          this.removePlayerToHistory(room, player);
          return;
        }
      }
    }
  }

  leaveRoom(code: string, playerId: string): { ok: boolean } {
    const room = this.getRoom(code);
    if (!room) return { ok: false };
    const player = room.players.get(playerId);
    if (!player) return { ok: false };

    this.removePlayerToHistory(room, player);
    return { ok: true };
  }

  kickPlayer(
    code: string,
    requesterId: string,
    targetPlayerId: string
  ): { ok: boolean; error?: string; kickedSocketId?: string | null } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const requester = room.players.get(requesterId);
    if (!requester?.isHost) return { ok: false, error: "Réservé à l'hôte." };
    if (requesterId === targetPlayerId) {
      return { ok: false, error: "Tu ne peux pas t'exclure toi-même." };
    }
    if (room.phase !== "LOBBY") {
      return { ok: false, error: "Exclusion possible uniquement dans le lobby." };
    }

    const target = room.players.get(targetPlayerId);
    if (!target) return { ok: false, error: "Joueur introuvable." };

    const kickedSocketId = target.socketId;
    room.players.delete(targetPlayerId);
    this.emitChange(room.code);
    return { ok: true, kickedSocketId };
  }

  addChatMessage(
    code: string,
    playerId: string,
    rawText: string
  ): { ok: boolean; message?: ChatMessage; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: "Joueur introuvable." };

    const text = rawText.trim().slice(0, 160);
    if (!text) return { ok: false, error: "Message vide." };

    const now = Date.now();
    const bucketKey = `${room.code}:${playerId}`;
    const recent = (this.chatRateBuckets.get(bucketKey) ?? []).filter(
      (t) => now - t < 10_000
    );
    if (recent.length >= 6) {
      return { ok: false, error: "Doucement sur le chat ! Réessaie dans quelques secondes." };
    }
    recent.push(now);
    this.chatRateBuckets.set(bucketKey, recent);

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      playerId: player.id,
      playerName: player.displayName,
      avatarId: player.avatarId,
      text,
      createdAt: now,
    };

    room.chatMessages.push(msg);
    if (room.chatMessages.length > MAX_CHAT_HISTORY) {
      room.chatMessages.splice(0, room.chatMessages.length - MAX_CHAT_HISTORY);
    }

    return { ok: true, message: msg };
  }

  updatePlayerSocial(params: {
    code: string;
    playerId: string;
    connection: SocialConnection;
    reposts: RepostItem[];
  }): { ok: boolean; error?: string } {
    const room = this.getRoom(params.code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const player = room.players.get(params.playerId);
    if (!player) return { ok: false, error: "Joueur introuvable." };

    // Replace existing connection for the same platform and merge reposts cleanly
    player.socialConnections = [
      ...player.socialConnections.filter(
        (c) => c.platform !== params.connection.platform
      ),
      params.connection,
    ];
    player.reposts = [
      ...player.reposts.filter((r) => r.platform !== params.connection.platform),
      ...params.reposts,
    ];

    const readyCheck = canPlayerMarkReady(player, room.settings.platformFilter);
    if (!readyCheck.ok) {
      player.isReady = false;
    }

    this.emitChange(room.code);
    return { ok: true };
  }

  setPlayerReposts(
    code: string,
    playerId: string,
    reposts: RepostItem[]
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: "Joueur introuvable." };

    player.reposts = reposts.slice(0, 40);

    const platforms = Array.from(
      new Set(player.reposts.map((item) => item.platform))
    );
    const nowIso = new Date().toISOString();
    player.socialConnections = platforms.map((platform) => {
      const itemsForPlatform = player.reposts.filter(
        (r) => r.platform === platform
      );
      const isOnlyDemo =
        itemsForPlatform.length > 0 &&
        itemsForPlatform.every((r) => Boolean(r.isDemo));
      return {
        platform,
        handle: isOnlyDemo ? `@demo.${platform}` : "liens.directs",
        syncMode: isOnlyDemo ? "demo" : "manual_links",
        repostCount: itemsForPlatform.length,
        lastSyncedAt: nowIso,
      };
    });

    const readyCheck = canPlayerMarkReady(player, room.settings.platformFilter);
    if (!readyCheck.ok) {
      player.isReady = false;
    }

    this.emitChange(room.code);
    return { ok: true };
  }

  disconnectPlayerSocial(code: string, playerId: string): boolean {
    const room = this.getRoom(code);
    if (!room) return false;
    const player = room.players.get(playerId);
    if (!player) return false;
    player.socialConnections = [];
    player.reposts = [];
    player.isReady = false;
    this.emitChange(room.code);
    return true;
  }

  private maybeAutoStart(room: InternalRoom): boolean {
    if (room.phase !== "LOBBY") return false;
    const players = Array.from(room.players.values());
    if (players.length < 2) return false;
    const allReady = players.every(
      (p) => p.isReady && canPlayerMarkReady(p, room.settings.platformFilter).ok
    );
    if (!allReady) return false;
    this.startGameInternal(room);
    return true;
  }

  private startGameInternal(room: InternalRoom) {
    const players = Array.from(room.players.values());
    room.usedRepostIds.clear();
    room.roundsHistory = [];
    room.awards = [];
    for (const p of players) {
      p.score = 0;
      p.correctGuesses = 0;
      p.totalResponseTimeMs = 0;
      p.timesDetected = 0;
      p.timesOwnedRound = 0;
    }
    this.advanceToNextRound(room);
  }

  toggleReady(
    code: string,
    playerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const player = room.players.get(playerId);
    if (!player) return { ok: false, error: "Joueur introuvable." };

    if (!player.isReady) {
      const check = canPlayerMarkReady(player, room.settings.platformFilter);
      if (!check.ok) {
        return { ok: false, error: check.reason };
      }
      player.isReady = true;
    } else {
      player.isReady = false;
    }

    if (!this.maybeAutoStart(room)) {
      this.emitChange(room.code);
    }
    return { ok: true };
  }

  updateSettings(
    code: string,
    playerId: string,
    nextSettings: Partial<RoomSettings>
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const player = room.players.get(playerId);
    if (!player?.isHost) return { ok: false, error: "Réservé à l'hôte." };
    if (room.phase !== "LOBBY") {
      return { ok: false, error: "Impossible de modifier en cours de partie." };
    }

    room.settings = { ...room.settings, ...nextSettings };
    for (const p of room.players.values()) {
      if (!canPlayerMarkReady(p, room.settings.platformFilter).ok) {
        p.isReady = false;
      }
    }

    this.emitChange(room.code);
    return { ok: true };
  }

  addDemoBot(code: string, requesterId: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const requester = room.players.get(requesterId);
    if (!requester?.isHost) return { ok: false, error: "Réservé à l'hôte." };
    if (room.phase !== "LOBBY") return { ok: false, error: "Uniquement dans le lobby." };
    if (room.players.size >= 12) return { ok: false, error: "Salon complet." };

    const botCount = Array.from(room.players.values()).filter((p) => p.isBot).length;
    const preset = DEMO_BOT_PROFILES[botCount % DEMO_BOT_PROFILES.length];
    const botId = crypto.randomUUID();
    const reposts = buildDemoRepostsForPlayer(
      `${preset.name}-${botCount}`,
      preset.platforms
    );

    const botPlayer: InternalPlayer = {
      id: botId,
      sessionToken: crypto.randomUUID(),
      clientIp: "",
      deviceKey: "",
      socketId: null,
      displayName: `${preset.name} (Démo)`,
      avatarId: preset.avatarId,
      isHost: false,
      isReady: true,
      isConnected: true,
      isBot: true,
      isSpectator: false,
      score: 0,
      socialConnections: preset.platforms.map((platform) => ({
        platform,
        handle: `@${preset.name.toLowerCase()}.demo`,
        syncMode: "demo",
        repostCount: reposts.filter((r) => r.platform === platform).length,
        lastSyncedAt: new Date().toISOString(),
      })),
      reposts,
      correctGuesses: 0,
      totalResponseTimeMs: 0,
      timesDetected: 0,
      timesOwnedRound: 0,
    };

    room.players.set(botId, botPlayer);
    if (!this.maybeAutoStart(room)) {
      this.emitChange(room.code);
    }
    return { ok: true };
  }

  startGame(code: string, requesterId: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const requester = room.players.get(requesterId);
    if (!requester?.isHost) return { ok: false, error: "Seul l'hôte peut lancer." };
    if (room.phase !== "LOBBY") return { ok: false, error: "Partie déjà lancée." };

    const players = Array.from(room.players.values());
    if (players.length < 2) {
      return {
        ok: false,
        error: "Il faut au moins 2 joueurs (ou ajoute un joueur Démo).",
      };
    }

    for (const p of players) {
      const check = canPlayerMarkReady(p, room.settings.platformFilter);
      if (!check.ok) {
        return {
          ok: false,
          error: `${p.displayName} doit ajouter au moins 1 lien TikTok ou Reel Instagram.`,
        };
      }
      if (!p.isReady) {
        return {
          ok: false,
          error: `${p.displayName} n'est pas encore prêt(e).`,
        };
      }
    }

    this.startGameInternal(room);
    return { ok: true };
  }

  private advanceToNextRound(room: InternalRoom) {
    this.clearTimer(room.code);
    const nextRoundNumber = room.roundsHistory.length + 1;

    if (nextRoundNumber > room.settings.totalRounds) {
      this.finishGame(room);
      return;
    }

    const pick = pickFairRoundRepost(
      Array.from(room.players.values()),
      room.usedRepostIds,
      room.lastOwnerPlayerId,
      room.settings.platformFilter
    );

    if (!pick) {
      this.finishGame(room);
      return;
    }

    room.usedRepostIds.add(pick.repost.id);
    room.lastOwnerPlayerId = pick.ownerPlayerId;

    const now = Date.now();
    room.phase = "SPINNING";
    room.currentRound = {
      roundNumber: nextRoundNumber,
      repost: pick.repost,
      ownerPlayerId: pick.ownerPlayerId,
      startedAt: now,
      watchStartedAt: null,
      watchDeadlineAt: null,
      votingStartedAt: null,
      votingDeadlineAt: null,
      revealDeadlineAt: null,
      mediaEndedByPlayerIds: new Set(),
      votes: new Map(),
      resolvedVotes: [],
      chameleonBonusPlayerId: null,
    };
    this.emitChange(room.code);

    const timer = setTimeout(() => {
      this.enterVotingPhase(room.code);
    }, SPIN_DURATION_MS);
    this.timers.set(room.code, timer);
  }

  reportMediaEnded(_code: string, _playerId: string, _forceHostSkip = false) {
    // Video now loops continuously until every active player has voted.
  }

  private enterVotingPhase(code: string) {
    const room = this.getRoom(code);
    if (!room || !room.currentRound) return;
    if (room.phase !== "SPINNING" && room.phase !== "WATCHING") return;
    this.clearTimer(code);

    const now = Date.now();
    room.phase = "VOTING";
    room.currentRound.watchStartedAt = now;
    room.currentRound.watchDeadlineAt = null;
    room.currentRound.votingStartedAt = now;
    room.currentRound.votingDeadlineAt = null;
    this.emitChange(code);

    // Schedule realistic bot votes so solo testing with + Joueur Démo progresses cleanly
    const allPlayerIds = Array.from(room.players.values())
      .filter((p) => !p.isSpectator)
      .map((p) => p.id);
    for (const p of room.players.values()) {
      if (p.isBot) {
        const botDelay = 2000 + Math.floor(Math.random() * 2500);
        setTimeout(() => {
          const current = this.getRoom(code);
          if (!current || current.phase !== "VOTING" || !current.currentRound) return;
          const pick =
            allPlayerIds[Math.floor(Math.random() * allPlayerIds.length)] ?? p.id;
          this.submitVote(code, p.id, pick);
        }, botDelay);
      }
    }
  }

  submitVote(
    code: string,
    voterId: string,
    guessedPlayerId: string
  ): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room || !room.currentRound) return { ok: false, error: "Salon introuvable." };
    if (room.phase !== "VOTING") return { ok: false, error: "Le vote est fermé." };
    const voter = room.players.get(voterId);
    if (!voter || !room.players.has(guessedPlayerId)) {
      return { ok: false, error: "Joueur invalide." };
    }
    if (voter.isSpectator) {
      return { ok: false, error: "Mode spectateur : tu joueras dès la prochaine partie." };
    }
    if (room.currentRound.votes.has(voterId)) {
      return { ok: false, error: "Vote déjà enregistré." };
    }

    const votingStartedAt = room.currentRound.votingStartedAt ?? Date.now();
    const responseTimeMs = Math.max(100, Date.now() - votingStartedAt);

    room.currentRound.votes.set(voterId, {
      voterId,
      guessedPlayerId,
      responseTimeMs,
    });

    const connectedVoters = Array.from(room.players.values()).filter(
      (p) => !p.isSpectator && (p.isConnected || p.isBot)
    );
    const allVoted = connectedVoters.every((p) =>
      room.currentRound!.votes.has(p.id)
    );

    if (allVoted) {
      this.enterRevealPhase(code);
    } else {
      this.emitChange(code);
    }

    return { ok: true };
  }

  private enterRevealPhase(code: string) {
    const room = this.getRoom(code);
    if (!room || !room.currentRound || room.phase !== "VOTING") return;
    this.clearTimer(code);

    const { resolvedVotes, chameleonBonusPlayerId } = calculateRoundScores(
      room.currentRound,
      room.players,
      20_000
    );

    room.currentRound.resolvedVotes = resolvedVotes;
    room.currentRound.chameleonBonusPlayerId = chameleonBonusPlayerId;
    room.currentRound.revealDeadlineAt = Date.now() + REVEAL_DURATION_MS;
    room.phase = "REVEAL";
    room.roundsHistory.push(room.currentRound);
    this.emitChange(code);

    const timer = setTimeout(() => {
      const active = this.getRoom(code);
      if (active && active.phase === "REVEAL") {
        this.advanceToNextRound(active);
      }
    }, REVEAL_DURATION_MS);
    this.timers.set(code, timer);
  }

  private finishGame(room: InternalRoom) {
    this.clearTimer(room.code);
    room.phase = "PODIUM";
    room.awards = computePodiumAwards(room);
    this.emitChange(room.code);
  }

  playAgain(code: string, requesterId: string): { ok: boolean; error?: string } {
    const room = this.getRoom(code);
    if (!room) return { ok: false, error: "Salon introuvable." };
    const requester = room.players.get(requesterId);
    if (!requester?.isHost) return { ok: false, error: "Seul l'hôte peut relancer." };

    this.clearTimer(code);
    room.phase = "LOBBY";
    room.currentRound = null;
    room.roundsHistory = [];
    room.awards = [];
    room.usedRepostIds.clear();
    room.lastOwnerPlayerId = null;

    for (const p of room.players.values()) {
      p.score = 0;
      p.correctGuesses = 0;
      p.totalResponseTimeMs = 0;
      p.timesDetected = 0;
      p.timesOwnedRound = 0;
      p.isSpectator = false;
      p.isReady = p.isBot;
    }

    this.emitChange(room.code);
    return { ok: true };
  }

  purgeExpiredRooms(): number {
    const now = Date.now();
    let purged = 0;
    for (const [code, room] of this.rooms.entries()) {
      if (now > room.expiresAt) {
        this.deleteRoom(code);
        purged++;
      }
    }
    void purgeExpiredRoomsInDb();
    return purged;
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __repostRouletteRoomManager: RoomManager | undefined;
}

export function getRoomManager(): RoomManager {
  if (!globalThis.__repostRouletteRoomManager) {
    globalThis.__repostRouletteRoomManager = new RoomManager();
  }
  return globalThis.__repostRouletteRoomManager;
}
