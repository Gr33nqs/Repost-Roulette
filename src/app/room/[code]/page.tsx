"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { AlertTriangle, ArrowLeft, Eye, Loader2 } from "lucide-react";
import { LogoRR } from "@/components/logos/LogoRR";
import { RepostArrowsIcon } from "@/components/logos/RepostArrowsIcon";
import { SocialConnectSheet } from "@/components/SocialConnectSheet";
import { LobbyView } from "@/components/game/LobbyView";
import { SpinningOverlay } from "@/components/game/SpinningOverlay";
import { WatchingStage } from "@/components/game/WatchingStage";
import { RevealView } from "@/components/game/RevealView";
import { PodiumView } from "@/components/game/PodiumView";
import { soundEngine } from "@/lib/soundEngine";
import type {
  RepostItem,
  RoomClientState,
  RoomSettings,
} from "@/lib/types";

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const roomCode = (params.code || "").toUpperCase();

  const socketRef = useRef<Socket | null>(null);
  const [room, setRoom] = useState<RoomClientState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [socialSheetOpen, setSocialSheetOpen] = useState(false);
  const [myReposts, setMyReposts] = useState<RepostItem[]>([]);
  const [soundMuted, setSoundMuted] = useState(false);

  const [needsProfile, setNeedsProfile] = useState(false);
  const [pendingName, setPendingName] = useState("");

  useEffect(() => {
    setSoundMuted(soundEngine.isMuted());
  }, []);

  function handleToggleSound() {
    soundEngine.unlock();
    const next = !soundMuted;
    soundEngine.setMuted(next);
    setSoundMuted(next);
  }

  const connectToRoom = useCallback(
    (displayName: string, avatarId: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }

      const tokenKey = `rr_token_${roomCode}`;
      const existingToken =
        typeof window !== "undefined"
          ? localStorage.getItem(tokenKey) ?? undefined
          : undefined;

      const socket = io({
        path: "/socket.io",
        transports: ["websocket", "polling"],
      });
      socketRef.current = socket;

      socket.on("connect", () => {
        socket.emit(
          "room:join",
          {
            code: roomCode,
            displayName,
            avatarId,
            sessionToken: existingToken,
          },
          (ack: {
            error?: string;
            playerId?: string;
            sessionToken?: string;
            state?: RoomClientState;
          }) => {
            if (ack?.error) {
              setConnectError(ack.error);
              return;
            }
            if (ack?.playerId && ack?.state) {
              if (ack.sessionToken && typeof window !== "undefined") {
                localStorage.setItem(tokenKey, ack.sessionToken);
              }
              setMyPlayerId(ack.playerId);
              setRoom(ack.state);
              setConnectError(null);
            }
          }
        );
      });

      socket.on("room:state", (nextState: RoomClientState) => {
        setRoom(nextState);
      });

      socket.on("room:kicked", () => {
        setConnectError("Tu as été exclu(e) de ce salon par l'hôte.");
        setRoom(null);
      });

      socket.on("connect_error", () => {
        setConnectError("Connexion perdue. Reconnexion...");
      });
    },
    [roomCode]
  );

  useEffect(() => {
    if (!roomCode) return;
    localStorage.setItem("rr_last_room_code", roomCode);
    const savedName = localStorage.getItem("rr_display_name");
    const savedAvatar = localStorage.getItem("rr_avatar_id") || "flame";
    const savedToken = localStorage.getItem(`rr_token_${roomCode}`);

    if (!savedName && !savedToken) {
      setNeedsProfile(true);
      return;
    }

    connectToRoom(savedName || "Joueur", savedAvatar);

    return () => {
      socketRef.current?.disconnect();
    };
  }, [roomCode, connectToRoom]);

  const me = useMemo(
    () => room?.players.find((p) => p.id === myPlayerId) ?? null,
    [room, myPlayerId]
  );

  function handleJoinWithProfile(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = pendingName.trim();
    if (cleaned.length < 2) return;
    localStorage.setItem("rr_display_name", cleaned);
    localStorage.setItem("rr_avatar_id", "cherry");
    setNeedsProfile(false);
    connectToRoom(cleaned, "cherry");
  }

  function emitWithAck(event: string, payload?: unknown) {
    setActionError(null);
    socketRef.current?.emit(event, payload, (res?: { error?: string }) => {
      if (res?.error) {
        setActionError(res.error);
      }
    });
  }

  function handleLeaveRoom() {
    socketRef.current?.emit("room:leave", undefined, () => {
      socketRef.current?.disconnect();
      router.push("/");
    });
  }

  async function handleSetReposts(nextReposts: RepostItem[]): Promise<string | null> {
    setActionError(null);
    const previousReposts = myReposts;
    setMyReposts(nextReposts);
    const syncError = await new Promise<string | null>((resolve) => {
      socketRef.current?.emit(
        "room:setReposts",
        {
          code: roomCode,
          reposts: nextReposts,
        },
        (res?: { ok?: boolean; error?: string }) => {
          if (res?.error) {
            resolve(res.error);
          } else {
            resolve(null);
          }
        }
      );
    });
    if (syncError) {
      setMyReposts(previousReposts);
      setActionError(syncError);
    }
    return syncError;
  }

  async function handlePurgeMyData() {
    if (!me) return;
    setMyReposts([]);
    await fetch("/api/privacy/purge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomCode, playerId: me.id }),
    });
    socketRef.current?.emit("room:disconnectData");
  }

  const isVideoVotePhase =
    room?.phase === "WATCHING" || room?.phase === "VOTING";

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-[#FFF7F9] sm:p-6">
      <div
        className={`relative min-h-dvh w-full overflow-hidden transition-all sm:min-h-[760px] sm:rounded-[32px] sm:border-2 sm:border-[#FFE0EA] sm:shadow-[0_20px_56px_rgba(230,25,56,0.10)] ${
          isVideoVotePhase
            ? "max-w-[460px] bg-[#1C060B] md:max-w-[820px]"
            : "max-w-[460px] bg-[#FFF7F9] sm:bg-white"
        }`}
      >
        {/* Shared link direct join prompt */}
        {needsProfile && (
          <div className="flex min-h-dvh flex-col justify-center px-6 sm:min-h-[760px]">
            <div className="mb-6 flex justify-center">
              <LogoRR size="lg" withWordmark />
            </div>
            <form
              onSubmit={handleJoinWithProfile}
              className="space-y-4 rounded-[28px] border-2 border-[#FFE0EA] bg-white p-6"
            >
              <h1 className="text-xl font-bold text-[#1F0A10]">
                Rejoindre le salon{" "}
                <span className="font-mono-code text-[#E61938]">{roomCode}</span>
              </h1>
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                value={pendingName}
                onChange={(e) => setPendingName(e.target.value)}
                placeholder="Ton pseudo"
                className="h-12 w-full rounded-xl border-2 border-[#FFE0EA] bg-[#FFF7F9] px-4 text-sm font-bold outline-none focus:border-[#E61938]"
              />
              <button
                type="submit"
                className="min-h-[50px] w-full rounded-2xl bg-[#E61938] text-sm font-bold text-white"
              >
                Entrer
              </button>
            </form>
          </div>
        )}

        {/* Error state */}
        {!needsProfile && connectError && !room && (
          <div className="flex min-h-dvh flex-col items-center justify-center px-6 text-center sm:min-h-[760px]">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#FFE0EA] text-[#E61938]">
              <AlertTriangle className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-bold text-[#1F0A10]">
              Salon indisponible
            </h1>
            <p className="mt-2 text-sm text-[#7A5260]">{connectError}</p>
            <Link
              href="/"
              className="mt-6 inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#E61938] px-5 text-sm font-bold text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Retour
            </Link>
          </div>
        )}

        {/* Loading state */}
        {!needsProfile && !connectError && (!room || !me) && (
          <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center sm:min-h-[760px]">
            <RepostArrowsIcon size={56} spinning />
            <div className="flex items-center gap-2 text-sm font-bold text-[#7A5260]">
              <Loader2 className="h-4 w-4 animate-spin text-[#E61938]" />
              Ouverture du salon {roomCode}...
            </div>
          </div>
        )}

        {/* Active Room State Machine */}
        {room && me && (
          <>
            {me.isSpectator && (
              <div className="flex items-center justify-center gap-1.5 bg-[#1F0A10] px-3 py-1.5 text-[11px] font-bold text-[#FFE0EA]">
                <Eye className="h-3.5 w-3.5 text-[#FF4D88]" />
                Mode spectateur — tu joueras à la prochaine partie.
              </div>
            )}

            {room.phase === "LOBBY" && (
              <LobbyView
                room={room}
                me={me}
                soundMuted={soundMuted}
                onToggleSound={handleToggleSound}
                onOpenSocialSheet={() => setSocialSheetOpen(true)}
                onToggleReady={() => emitWithAck("room:toggleReady")}
                onAddBot={() => emitWithAck("room:addBot")}
                onKickPlayer={(targetPlayerId) =>
                  emitWithAck("room:kick", { targetPlayerId })
                }
                onLeaveRoom={handleLeaveRoom}
                onUpdateSettings={(next: Partial<RoomSettings>) =>
                  emitWithAck("room:updateSettings", next)
                }
                actionError={actionError}
              />
            )}

            {room.phase === "SPINNING" && room.currentRound && (
              <SpinningOverlay
                roundNumber={room.currentRound.roundNumber}
                totalRounds={room.currentRound.totalRounds}
                platform={room.currentRound.repost.platform}
              />
            )}

            {isVideoVotePhase && room.currentRound && (
              <WatchingStage
                round={room.currentRound}
                players={room.players}
                me={me}
                soundMuted={soundMuted}
                onToggleSound={handleToggleSound}
                onVote={(guessedPlayerId) =>
                  emitWithAck("round:vote", { guessedPlayerId })
                }
              />
            )}

            {room.phase === "REVEAL" && room.currentRound && (
              <RevealView
                players={room.players}
                me={me}
                round={room.currentRound}
              />
            )}

            {room.phase === "PODIUM" && (
              <PodiumView
                players={room.players}
                awards={room.awards}
                me={me}
                onPlayAgain={() => emitWithAck("room:playAgain")}
                onPurgeMyData={handlePurgeMyData}
              />
            )}

            <SocialConnectSheet
              open={socialSheetOpen}
              onClose={() => setSocialSheetOpen(false)}
              reposts={myReposts}
              onSetReposts={handleSetReposts}
            />
          </>
        )}
      </div>
    </main>
  );
}
