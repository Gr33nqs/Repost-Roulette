import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateRoundScores,
  canPlayerMarkReady,
  generateRoomCode,
  pickFairRoundRepost,
  RoomManager,
  sanitizeRoomForClient,
  type InternalPlayer,
  type InternalRound,
} from "../src/server/gameEngine";
import { parseSocialJsonExport } from "../src/lib/jsonExportParser";
import { buildDemoRepostsForPlayer } from "../src/lib/demoReposts";

describe("Repost Roulette Game Engine", () => {
  it("generates unambiguous 6-character room codes", () => {
    const existing = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode(existing);
      assert.equal(code.length, 6);
      assert.doesNotMatch(code, /[0OI1]/);
      existing.add(code);
    }
  });

  it("blocks ready state until at least 1 TikTok or Instagram link is added", () => {
    const noLinks: Pick<InternalPlayer, "socialConnections" | "reposts"> = {
      socialConnections: [],
      reposts: [],
    };
    assert.equal(canPlayerMarkReady(noLinks).ok, false);

    const oneLink: Pick<InternalPlayer, "socialConnections" | "reposts"> = {
      socialConnections: [],
      reposts: buildDemoRepostsForPlayer("camille", ["tiktok"]).slice(0, 1),
    };
    assert.equal(canPlayerMarkReady(oneLink).ok, true);

    // Fails when room filter is instagram only and player only added tiktok
    assert.equal(canPlayerMarkReady(oneLink, "instagram").ok, false);
  });

  it("allows setting and clearing reposts directly via setPlayerReposts", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Camille", "flame");
    const oneTikTok = buildDemoRepostsForPlayer("camille", ["tiktok"]).slice(0, 1);

    assert.equal(manager.toggleReady(room.code, hostPlayer.id).ok, false);

    const setRes = manager.setPlayerReposts(room.code, hostPlayer.id, oneTikTok);
    assert.equal(setRes.ok, true);
    assert.equal(hostPlayer.reposts.length, 1);
    assert.equal(hostPlayer.socialConnections[0]?.platform, "tiktok");
    assert.equal(manager.toggleReady(room.code, hostPlayer.id).ok, true);
    assert.equal(hostPlayer.isReady, true);

    // Removing all links resets ready state back to false
    manager.setPlayerReposts(room.code, hostPlayer.id, []);
    assert.equal(hostPlayer.isReady, false);
    manager.deleteRoom(room.code);
  });

  it("picks players fairly regardless of repost pool size and avoids duplicates", () => {
    const p1Reposts = Array.from({ length: 40 }, (_, i) => ({
      ...buildDemoRepostsForPlayer("p1", ["tiktok"])[0],
      id: `p1-${i}`,
    }));
    const p2Reposts = Array.from({ length: 3 }, (_, i) => ({
      ...buildDemoRepostsForPlayer("p2", ["instagram"])[0],
      id: `p2-${i}`,
    }));

    const mkPlayer = (id: string, reposts: typeof p1Reposts): InternalPlayer => ({
      id,
      sessionToken: id,
      clientIp: "",
      deviceKey: "",
      socketId: null,
      displayName: id,
      avatarId: "flame",
      isHost: false,
      isReady: true,
      isConnected: true,
      isBot: false,
      isSpectator: false,
      score: 0,
      socialConnections: [],
      reposts,
      correctGuesses: 0,
      totalResponseTimeMs: 0,
      timesDetected: 0,
      timesOwnedRound: 0,
    });

    const p1 = mkPlayer("p1", p1Reposts);
    const p2 = mkPlayer("p2", p2Reposts);
    const used = new Set<string>();

    // First draw with rng=0.9 selects second player even though p1 has 40 items vs 3
    const first = pickFairRoundRepost([p1, p2], used, null, "mixed", () => 0.9);
    assert.equal(first?.ownerPlayerId, "p2");
    used.add(first!.repost.id);

    // Second draw avoids consecutive repeat of p2
    const second = pickFairRoundRepost([p1, p2], used, "p2", "mixed", () => 0.9);
    assert.equal(second?.ownerPlayerId, "p1");
  });

  it("strictly strips ownerPlayerId and votes before REVEAL (anti-cheat)", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Camille", "flame");
    const igReposts = buildDemoRepostsForPlayer("camille", ["instagram"]);

    manager.updatePlayerSocial({
      code: room.code,
      playerId: hostPlayer.id,
      connection: {
        platform: "instagram",
        handle: "@camille",
        syncMode: "demo",
        repostCount: igReposts.length,
        lastSyncedAt: new Date().toISOString(),
      },
      reposts: igReposts,
    });
    manager.toggleReady(room.code, hostPlayer.id);
    manager.addDemoBot(room.code, hostPlayer.id);

    // Game auto-starts when all >= 2 players are ready
    assert.equal(room.phase, "SPINNING");

    const clientDuringSpin = sanitizeRoomForClient(room);
    assert.equal(clientDuringSpin.currentRound?.ownerPlayerId, null);
    assert.equal(clientDuringSpin.currentRound?.votes, null);

    // Simulate WATCHING & VOTING
    room.phase = "VOTING";
    const clientDuringVote = sanitizeRoomForClient(room);
    assert.equal(clientDuringVote.currentRound?.ownerPlayerId, null);
    assert.equal(clientDuringVote.currentRound?.votes, null);

    // Simulate REVEAL
    room.phase = "REVEAL";
    const clientDuringReveal = sanitizeRoomForClient(room);
    assert.ok(clientDuringReveal.currentRound?.ownerPlayerId);

    manager.deleteRoom(room.code);
  });

  it("awards base + speed bonus and Chameleon bonus when undetected", () => {
    const repost = buildDemoRepostsForPlayer("owner", ["tiktok"])[0];
    const players = new Map<string, InternalPlayer>();
    const makeP = (id: string): InternalPlayer => ({
      id,
      sessionToken: id,
      clientIp: "",
      deviceKey: "",
      socketId: null,
      displayName: id,
      avatarId: "flame",
      isHost: id === "owner",
      isReady: true,
      isConnected: true,
      isBot: false,
      isSpectator: false,
      score: 0,
      socialConnections: [],
      reposts: [repost],
      correctGuesses: 0,
      totalResponseTimeMs: 0,
      timesDetected: 0,
      timesOwnedRound: 0,
    });

    players.set("owner", makeP("owner"));
    players.set("guesser", makeP("guesser"));

    const round: InternalRound = {
      roundNumber: 1,
      repost,
      ownerPlayerId: "owner",
      startedAt: 0,
      watchStartedAt: null,
      watchDeadlineAt: null,
      votingStartedAt: 0,
      votingDeadlineAt: 15000,
      revealDeadlineAt: null,
      mediaEndedByPlayerIds: new Set(),
      votes: new Map([
        // Guesser misses -> owner gets Chameleon bonus (+250)
        ["guesser", { voterId: "guesser", guessedPlayerId: "guesser", responseTimeMs: 2000 }],
        // Owner guesses self cleanly -> gets 1000 + speed bonus
        ["owner", { voterId: "owner", guessedPlayerId: "owner", responseTimeMs: 0 }],
      ]),
      resolvedVotes: [],
      chameleonBonusPlayerId: null,
    };

    const res = calculateRoundScores(round, players, 15000);
    assert.equal(res.chameleonBonusPlayerId, "owner");
    assert.equal(players.get("guesser")?.score, 0);
    assert.equal(players.get("owner")?.score, 1750);
  });

  it("parses TikTok JSON export activity repost/share URLs", () => {
    const sampleTikTokJson = JSON.stringify({
      Activity: {
        "Share History": {
          ShareHistoryList: [
            {
              Date: "2026-05-14 10:22:15",
              ShareMethod: "Copy Link",
              VideoLink: "https://www.tiktok.com/@alice/video/7123456789012345678",
            },
            {
              Date: "2026-05-15 12:00:00",
              ShareMethod: "WhatsApp",
              VideoLink: "https://www.tiktok.com/@bob/video/7987654321098765432",
            },
          ],
        },
      },
    });

    const parsed = parseSocialJsonExport(sampleTikTokJson, "tiktok");
    assert.equal(parsed.platform, "tiktok");
    assert.equal(parsed.items.length, 2);
    assert.equal(parsed.items[0]?.embedOrMediaUrl, "https://www.tiktok.com/embed/v2/7123456789012345678");
  });

  it("includes watchStartedAt and serverTime in client state for clock sync", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Alice", "flame");
    const ttReposts = buildDemoRepostsForPlayer("alice", ["tiktok"]);
    manager.updatePlayerSocial({
      code: room.code,
      playerId: hostPlayer.id,
      connection: {
        platform: "tiktok",
        handle: "@alice",
        syncMode: "demo",
        repostCount: ttReposts.length,
        lastSyncedAt: new Date().toISOString(),
      },
      reposts: ttReposts,
    });
    manager.toggleReady(room.code, hostPlayer.id);
    manager.addDemoBot(room.code, hostPlayer.id);
    assert.equal(room.phase, "SPINNING");

    const now = Date.now();
    if (room.currentRound) {
      room.phase = "WATCHING";
      room.currentRound.watchStartedAt = now;
    }

    const sanitized = sanitizeRoomForClient(room);
    assert.equal(typeof sanitized.serverTime, "number");
    assert.equal(sanitized.currentRound?.watchStartedAt, now);
    manager.deleteRoom(room.code);
  });
});
