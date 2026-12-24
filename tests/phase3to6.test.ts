import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDemoRepostsForPlayer } from "../src/lib/demoReposts";
import { RoomManager, sanitizeRoomForClient } from "../src/server/gameEngine";

describe("Phase 3–6 Multiplayer Robustness & Chat", () => {
  it("removes disconnected players immediately, allows rejoining with score/reposts, and lets anyone join mid-game to vote", () => {
    const manager = new RoomManager();
    const { room, hostPlayer } = manager.createRoom("Camille", "flame");
    const igReposts = buildDemoRepostsForPlayer("camille", ["instagram"]);

    manager.setPlayerReposts(room.code, hostPlayer.id, igReposts);
    const friendJoin = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Sami",
      avatarId: "cherry",
      socketId: "sock-sami-1",
    });
    assert.ok(!("error" in friendJoin));
    manager.setPlayerReposts(
      room.code,
      friendJoin.player.id,
      buildDemoRepostsForPlayer("sami", ["tiktok"])
    );

    manager.toggleReady(room.code, hostPlayer.id);
    manager.toggleReady(room.code, friendJoin.player.id);
    assert.equal(room.phase, "SPINNING");

    // Earn points mid-game before disconnecting
    friendJoin.player.score = 1200;

    // Friend leaves/closes tab -> removed from room list immediately
    manager.markSocketDisconnected("sock-sami-1");
    assert.equal(
      sanitizeRoomForClient(room).players.some((p) => p.id === friendJoin.player.id),
      false
    );

    // Friend rejoins with sessionToken -> restored with score & videos intact
    const rejoined = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Sami",
      avatarId: "cherry",
      sessionToken: friendJoin.player.sessionToken,
      socketId: "sock-sami-2",
    });
    assert.ok(!("error" in rejoined));
    assert.equal(rejoined.player.score, 1200);
    assert.equal(rejoined.player.isSpectator, false);
    assert.equal(
      sanitizeRoomForClient(room).players.some((p) => p.id === friendJoin.player.id),
      true
    );

    // Brand-new player joins mid-game during VOTING -> immediately active & can vote!
    room.phase = "VOTING";
    const lateJoin = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Lucas",
      avatarId: "dice",
      socketId: "sock-lucas",
    });

    assert.ok(!("error" in lateJoin));
    assert.equal(lateJoin.player.isSpectator, false);

    const voteAttempt = manager.submitVote(
      room.code,
      lateJoin.player.id,
      hostPlayer.id
    );
    assert.equal(voteAttempt.ok, true);

    // Host and Sami vote -> leaving Sami doesn't block reveal
    manager.submitVote(room.code, hostPlayer.id, hostPlayer.id);
    assert.equal(room.phase, "VOTING");
    manager.markSocketDisconnected("sock-sami-2");
    assert.equal(room.phase, "REVEAL");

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

  it("deduplicates ghost players with same IP+UserAgent while keeping separate friends on same Wi-Fi distinct", () => {
    const manager = new RoomManager();
    const { room } = manager.createRoom("Host", "flame");

    // Player 1 joins from Firefox Android
    const first = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Nico",
      avatarId: "flame",
      clientIp: "82.120.1.10",
      userAgent: "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0",
      socketId: "sock-nico-1",
    });
    assert.ok(!("error" in first));
    first.player.score = 1000;

    // Same phone reopens Firefox after switching to TikTok (new tab, NO sessionToken!)
    const reopen = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Nico",
      avatarId: "flame",
      clientIp: "82.120.1.10",
      userAgent: "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0",
      socketId: "sock-nico-2",
    });
    assert.ok(!("error" in reopen));
    assert.equal(reopen.player.id, first.player.id);
    assert.equal(reopen.player.score, 1000);
    assert.equal(reopen.replacedSocketId, "sock-nico-1");

    // Friend on same Wi-Fi IP with a different phone (iPhone Safari) & pseudo
    const friend = manager.joinOrReconnectPlayer({
      code: room.code,
      displayName: "Sarah",
      avatarId: "cherry",
      clientIp: "82.120.1.10",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15",
      socketId: "sock-sarah-1",
    });
    assert.ok(!("error" in friend));
    assert.notEqual(friend.player.id, first.player.id);
    assert.equal(room.players.size, 3); // Host + Nico + Sarah (no ghost!)

    manager.deleteRoom(room.code);
  });
});
