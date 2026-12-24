import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDemoRepostsForPlayer } from "../src/lib/demoReposts";
import { RoomManager, sanitizeRoomForClient } from "../src/server/gameEngine";

describe("Phase 3–6 Multiplayer Robustness & Chat", () => {
  it("allows late joiners during an active game as spectators and promotes them on playAgain", () => {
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
    assert.equal(room.phase, "SPINNING");

    const lateJoin = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Lucas",
      avatarId: "dice",
      socketId: "sock-lucas",
    });

    assert.ok(!("error" in lateJoin));
    assert.equal(lateJoin.player.isSpectator, true);

    room.phase = "VOTING";
    const voteAttempt = manager.submitVote(
      room.code,
      lateJoin.player.id,
      hostPlayer.id
    );
    assert.equal(voteAttempt.ok, false);

    // Promote back to player on replay
    manager.playAgain(room.code, hostPlayer.id);
    assert.equal(lateJoin.player.isSpectator, false);
    manager.deleteRoom(room.code);
  });

  it("allows host to kick another player in lobby but forbids non-hosts", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Host", "flame");
    const joined = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Guest",
      avatarId: "cherry",
      socketId: "sock-guest",
    });
    assert.ok(!("error" in joined));

    const denied = manager.kickPlayer(
      room.code,
      joined.player.id,
      hostPlayer.id
    );
    assert.equal(denied.ok, false);

    const selfKick = manager.kickPlayer(
      room.code,
      hostPlayer.id,
      hostPlayer.id
    );
    assert.equal(selfKick.ok, false);

    const allowed = manager.kickPlayer(
      room.code,
      hostPlayer.id,
      joined.player.id
    );
    assert.equal(allowed.ok, true);
    assert.equal(allowed.kickedSocketId, "sock-guest");
    assert.equal(room.players.size, 1);

    manager.deleteRoom(room.code);
  });

  it("transfers host role immediately when host leaves the room", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Host", "flame");
    const joined = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "NextHost",
      avatarId: "bolt",
      socketId: "sock-next",
    });
    assert.ok(!("error" in joined));

    manager.leaveRoom(room.code, hostPlayer.id);
    assert.equal(joined.player.isHost, true);
    assert.equal(sanitizeRoomForClient(room).players.length, 1);

    manager.deleteRoom(room.code);
  });

  it("validates and rate-limits room chat messages", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Camille", "flame");

    const empty = manager.addChatMessage(room.code, hostPlayer.id, "   ");
    assert.equal(empty.ok, false);

    for (let i = 1; i <= 6; i++) {
      const ok = manager.addChatMessage(room.code, hostPlayer.id, `Msg ${i}`);
      assert.equal(ok.ok, true);
    }

    const spam = manager.addChatMessage(room.code, hostPlayer.id, "Msg 7");
    assert.equal(spam.ok, false);
    assert.equal(room.chatMessages.length, 6);

    manager.deleteRoom(room.code);
  });
});
