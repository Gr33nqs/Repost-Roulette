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
import {
  AVATAR_OPTIONS,
  type RepostItem,
  type RoomClientState,
  type RoomSettings,
} from "@/lib/types";

function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "";
  const key = "rr_device_id";
  let existing = localStorage.getItem(key);
  if (!existing) {
    existing =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, existing);
  }
  return existing;
}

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
  const [pendingAvatar, setPendingAvatar] = useState<string>(AVATAR_OPTIONS[0].id);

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
      const deviceId = getOrCreateDeviceId();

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
            deviceId,
          },
          (ack: {
            error?: string;
            playerId?: string;
            sessionToken?: string;
            state?: RoomClientState;
            myReposts?: RepostItem[];
          }) => {
            if (ack?.error) {
              setConnectError(ack.error);
              return;
            }
            if (ack?.playerId && ack?.state) {
              if (ack.sessionToken && typeof window !== "undefined") {
                localStorage.setItem(tokenKey, ack.sessionToken);
              }
              if (Array.isArray(ack.myReposts)) {
                setMyReposts(ack.myReposts);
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
    const savedName = localStorage.getItem("rr_display_name") || "";
    const savedAvatar = localStorage.getItem("rr_avatar_id") || AVATAR_OPTIONS[0].id;
    const savedToken = localStorage.getItem(`rr_token_${roomCode}`);
    const sp = new URLSearchParams(window.location.search);
    const isExplicitJoin = sp.get("join") === "1";

    if (isExplicitJoin || !savedToken) {
      setPendingName(savedName);
      setPendingAvatar(savedAvatar);
      setNeedsProfile(true);
      if (isExplicitJoin) {
        window.history.replaceState({}, "", window.location.pathname);
      }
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
    localStorage.setItem("rr_avatar_id", pendingAvatar);
    setNeedsProfile(false);
    connectToRoom(cleaned, pendingAvatar);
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
        {/* Popup to enter pseudo when joining via QR code or room code */}
        {needsProfile && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F0A10]/55 p-5 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            aria-label="Entre ton pseudo"
          >
            <form
              onSubmit={handleJoinWithProfile}
              className="w-full max-w-sm space-y-4 rounded-[28px] border-2 border-[#FFE0EA] bg-white p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-xl font-bold text-[#1F0A10]">
                    Entre ton pseudo
                  </h1>
                  <p className="text-xs font-medium text-[#7A5260]">
                    Salon{" "}
                    <span className="font-mono-code font-bold text-[#E61938]">
                      {roomCode}
                    </span>
                  </p>
                </div>
                <LogoRR size="sm" />
              </div>

              <input
                type="text"
                autoFocus
                required
                minLength={2}
                maxLength={24}
                value={pendingName}
                onChange={(e) => setPendingName(e.target.value)}
                placeholder="Ton pseudo"
                className="h-12 w-full rounded-xl border-2 border-[#FFE0EA] bg-[#FFF7F9] px-4 text-sm font-bold text-[#1F0A10] outline-none focus:border-[#E61938]"
              />

              <div>
                <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-[#7A5260]">
                  Ta couleur
                </span>
                <div className="grid grid-cols-8 gap-1.5">
                  {AVATAR_OPTIONS.map((av) => {
                    const active = pendingAvatar === av.id;
                    const initials = (pendingName.trim().slice(0, 2) || "R").toUpperCase();
                    return (
                      <button
                        key={av.id}
                        type="button"
                        onClick={() => setPendingAvatar(av.id)}
                        aria-label={av.label}
                        style={{ backgroundColor: av.bg, color: av.fg }}
                        className={`flex h-9 items-center justify-center rounded-xl text-[11px] font-bold transition-transform active:scale-90 ${
                          active
                            ? "ring-2 ring-[#1F0A10] ring-offset-1 scale-105"
                            : "opacity-80"
                        }`}
                      >
                        {initials}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                className="min-h-[52px] w-full rounded-2xl bg-[#E61938] text-sm font-bold text-white shadow-[0_8px_20px_rgba(230,25,56,0.22)] transition-transform active:scale-[0.98]"
              >
                Rejoindre le salon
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
