"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ExternalLink,
  Music2,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { RepostArrowsIcon } from "../logos/RepostArrowsIcon";
import { PlayerAvatar } from "../PlayerAvatar";
import { soundEngine } from "@/lib/soundEngine";
import type { PlayerPublicState, RoundPublicState } from "@/lib/types";

interface WatchingStageProps {
  round: RoundPublicState;
  players: PlayerPublicState[];
  me: PlayerPublicState;
  soundMuted: boolean;
  onToggleSound: () => void;
  onVote: (guessedPlayerId: string) => void;
}

/**
 * Unified Looping Video + Instant Vote screen:
 * - No countdown timer: the TikTok / Reel loops continuously until every active player votes.
 * - Uses dedicated `videoMuted` state so React never overrides browser-required muted autoplay.
 * - Zero emojis.
 */
export function WatchingStage({
  round,
  players,
  me,
  soundMuted,
  onToggleSound,
  onVote,
}: WatchingStageProps) {
  const { repost, roundNumber, totalRounds } = round;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [videoMuted, setVideoMuted] = useState(soundMuted);
  const [autoMutedNotice, setAutoMutedNotice] = useState(false);
  const [needsTapToPlay, setNeedsTapToPlay] = useState(false);
  const [isBuffering, setIsBuffering] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const hasDirectVideo = Boolean(repost.directVideoUrl) && !videoFailed;
  const hasVoted = round.votedPlayerIds.includes(me.id);
  const activePlayers = players.filter((p) => !p.isSpectator);

  const streamSrc = repost.directVideoUrl
    ? retryCount > 0
      ? `${repost.directVideoUrl}${repost.directVideoUrl.includes("?") ? "&" : "?"}retry=${retryCount}`
      : repost.directVideoUrl
    : undefined;

  // Reset local states on new round
  useEffect(() => {
    setSelectedId(null);
    setVideoFailed(false);
    setRetryCount(0);
    setNeedsTapToPlay(false);
    setAutoMutedNotice(false);
    setIsBuffering(Boolean(repost.directVideoUrl));
    setVideoMuted(soundMuted);
    soundEngine.playVoteOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repost.id, roundNumber]);

  // Reflect explicit user mute toggle into video element
  useEffect(() => {
    setVideoMuted(soundMuted);
    if (!soundMuted) {
      setAutoMutedNotice(false);
    }
    if (videoRef.current) {
      videoRef.current.muted = soundMuted;
    }
  }, [soundMuted]);

  const attemptImmediatePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el || !el.paused) return;

    el.muted = videoMuted;
    const promise = el.play();
    if (promise && typeof promise.catch === "function") {
      promise
        .then(() => {
          setNeedsTapToPlay(false);
          setIsBuffering(false);
        })
        .catch(() => {
          // Mobile browser blocked unmuted autoplay: switch state to muted so React keeps it muted!
          el.muted = true;
          setVideoMuted(true);
          el.play()
            .then(() => {
              setNeedsTapToPlay(false);
              setIsBuffering(false);
              if (!soundMuted) setAutoMutedNotice(true);
            })
            .catch(() => {
              setIsBuffering(false);
              setNeedsTapToPlay(true);
            });
        });
    }
  }, [videoMuted, soundMuted]);

  // Trigger autoplay on mount, video source retry, and returning to browser tab
  useEffect(() => {
    if (!hasDirectVideo) return;
    attemptImmediatePlay();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        attemptImmediatePlay();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [hasDirectVideo, streamSrc, attemptImmediatePlay]);

  const sendTikTokAudioCommand = useCallback(
    (muted: boolean) => {
      if (repost.platform !== "tiktok") return;
      const win = iframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        {
          "x-tiktok-player": true,
          type: muted ? "mute" : "unMute",
        },
        "https://www.tiktok.com"
      );
    },
    [repost.platform]
  );

  useEffect(() => {
    if (hasDirectVideo) return;
    sendTikTokAudioCommand(soundMuted);
  }, [soundMuted, hasDirectVideo, sendTikTokAudioCommand]);

  function handleVideoError() {
    if (retryCount < 1) {
      setRetryCount((c) => c + 1);
      setIsBuffering(true);
    } else {
      setVideoFailed(true);
      setIsBuffering(false);
    }
  }

  function handleManualPlayTap() {
    const el = videoRef.current;
    if (!el) return;
    el.muted = soundMuted;
    setVideoMuted(soundMuted);
    el.play()
      .then(() => {
        setNeedsTapToPlay(false);
        setAutoMutedNotice(false);
      })
      .catch(() => {
        el.muted = true;
        setVideoMuted(true);
        el.play().finally(() => setNeedsTapToPlay(false));
      });
  }

  function handleUnmutePill() {
    if (videoRef.current) {
      videoRef.current.muted = false;
      videoRef.current.play().catch(() => {});
    }
    setVideoMuted(false);
    setAutoMutedNotice(false);
    if (soundMuted) onToggleSound();
  }

  function handlePick(playerId: string) {
    if (hasVoted || me.isSpectator) return;
    setSelectedId(playerId);
    soundEngine.playVoteLock();
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(25);
    }
    onVote(playerId);
  }

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[#1C060B] px-3.5 pb-safe pt-safe text-white md:min-h-[760px] md:px-6 md:py-5">
      {/* Top Bar */}
      <header className="mb-3 flex items-center justify-between pt-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E61938] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
            <RepostArrowsIcon size={13} variant="light" />
            {repost.platform === "tiktok" ? "TikTok" : "Instagram"}
          </span>
          <span className="font-mono-code text-xs font-bold text-[#FFE0EA]">
            Manche {roundNumber}/{totalRounds}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            if (videoMuted && !soundMuted) {
              handleUnmutePill();
            } else {
              onToggleSound();
            }
          }}
          aria-label={videoMuted ? "Activer le son" : "Couper le son"}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
        >
          {videoMuted ? (
            <VolumeX className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
        </button>
      </header>

      {/* Main Responsive Layout */}
      <div className="flex flex-1 flex-col gap-3 md:flex-row md:items-center md:gap-6">
        {/* Video Player (Loops infinitely) */}
        <div className="flex flex-1 items-center justify-center md:flex-none md:w-[340px]">
          <motion.div
            key={repost.id}
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex aspect-[9/14] max-h-[52dvh] w-full max-w-[310px] flex-col justify-between overflow-hidden rounded-[24px] border-2 border-[#FF4D88]/40 bg-black shadow-[0_20px_50px_rgba(0,0,0,0.5)] md:max-h-[600px] md:max-w-[340px]"
          >
            {hasDirectVideo ? (
              <>
                <video
                  key={streamSrc}
                  ref={videoRef}
                  src={streamSrc}
                  poster={repost.thumbnailUrl || undefined}
                  autoPlay
                  loop
                  playsInline
                  muted={videoMuted}
                  preload="auto"
                  onLoadedMetadata={attemptImmediatePlay}
                  onLoadedData={attemptImmediatePlay}
                  onCanPlay={attemptImmediatePlay}
                  onPlaying={() => {
                    setIsBuffering(false);
                    setNeedsTapToPlay(false);
                  }}
                  onWaiting={() => setIsBuffering(true)}
                  onError={handleVideoError}
                  className="absolute inset-0 h-full w-full object-cover bg-black"
                />

                {isBuffering && !needsTapToPlay && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/35"
                  >
                    <RepostArrowsIcon size={40} spinning variant="light" />
                  </div>
                )}

                {autoMutedNotice && !needsTapToPlay && (
                  <button
                    type="button"
                    onClick={handleUnmutePill}
                    className="absolute left-1/2 top-12 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-[#E61938] px-3 py-1.5 text-[11px] font-bold text-white shadow-lg"
                  >
                    <VolumeX className="h-3.5 w-3.5" />
                    Activer le son
                  </button>
                )}

                <div className="pointer-events-none relative z-10 flex items-center justify-between p-3 bg-gradient-to-b from-black/60 to-transparent">
                  <span className="truncate rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-bold text-white">
                    {repost.creatorHandle}
                  </span>
                </div>

                {needsTapToPlay && (
                  <button
                    type="button"
                    onClick={handleManualPlayTap}
                    className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-black/55"
                  >
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#E61938] text-white shadow-xl">
                      <Play className="h-6 w-6 fill-current ml-0.5" />
                    </span>
                    <span className="rounded-full bg-black/65 px-3.5 py-1 text-xs font-bold text-white">
                      Lire la vidéo
                    </span>
                  </button>
                )}

                <div className="pointer-events-none relative z-10 mt-auto p-3 bg-gradient-to-t from-black/75 via-black/30 to-transparent">
                  <p className="line-clamp-2 text-[11px] font-medium text-white/95">
                    {repost.captionClean}
                  </p>
                </div>
              </>
            ) : repost.embedOrMediaUrl ? (
              <iframe
                ref={iframeRef}
                src={repost.embedOrMediaUrl}
                onLoad={() => sendTikTokAudioCommand(soundMuted)}
                className="absolute inset-0 h-full w-full border-0 bg-black"
                allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                allowFullScreen
                title="Vidéo anonyme"
              />
            ) : (
              <div className="relative flex h-full w-full flex-col justify-between bg-[#2C0B14] p-5">
                {repost.thumbnailUrl && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-cover bg-center opacity-30"
                    style={{ backgroundImage: `url(${repost.thumbnailUrl})` }}
                  />
                )}
                <div className="relative z-10">
                  <span className="inline-flex rounded-full bg-black/45 px-3 py-1 text-xs font-bold text-white">
                    {repost.creatorHandle}
                  </span>
                </div>
                <p className="relative z-10 my-auto text-center text-lg font-bold leading-snug text-white">
                  &laquo;&nbsp;{repost.captionClean}&nbsp;&raquo;
                </p>
                <div className="relative z-10 flex items-center gap-2 rounded-xl bg-black/45 px-3 py-2 text-xs text-[#FFE0EA]">
                  <Music2 className="h-3.5 w-3.5 shrink-0 text-[#FF4D88]" />
                  <span className="truncate font-medium">{repost.audioTitle}</span>
                </div>
              </div>
            )}
          </motion.div>
        </div>

        {/* Instant Vote Panel */}
        <section className="rounded-[24px] border border-[#FFE0EA]/25 bg-white p-4 text-[#1F0A10] md:flex-1 md:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-bold text-[#1F0A10] md:text-xl">
                Qui a republié ça ?
              </h1>
              <p className="text-[11px] font-medium text-[#7A5260] md:text-xs">
                {hasVoted
                  ? "Vote enregistré. En attente des autres joueurs."
                  : "Appuie sur le joueur suspect."}
              </p>
            </div>
            <span className="shrink-0 rounded-full bg-[#FFE0EA] px-2.5 py-1 text-[11px] font-bold text-[#E61938] font-mono-code">
              {round.votedPlayerIds.length}/{activePlayers.length}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {activePlayers.map((p) => {
              const isPicked = selectedId === p.id;
              const disabled = hasVoted || me.isSpectator;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handlePick(p.id)}
                  className={`flex min-h-[54px] items-center gap-2.5 rounded-2xl border-2 px-3 py-2 text-left transition-all active:scale-[0.97] ${
                    isPicked
                      ? "border-[#E61938] bg-[#FFE0EA]"
                      : disabled
                      ? "border-[#FFE0EA] bg-[#FFF7F9] opacity-55"
                      : "border-[#FFE0EA] bg-white hover:border-[#FF4D88]"
                  }`}
                >
                  <PlayerAvatar
                    avatarId={p.avatarId}
                    displayName={p.displayName}
                    size="sm"
                    highlightRing={isPicked}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#1F0A10] md:text-sm">
                      {p.displayName}
                    </p>
                    <p className="text-[10px] font-medium text-[#7A5260]">
                      {p.id === me.id ? "Moi" : `${p.score} pts`}
                    </p>
                  </div>
                  {isPicked && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#E61938]" />
                  )}
                </button>
              );
            })}
          </div>

          {!hasDirectVideo && repost.embedOrMediaUrl && repost.sourceUrl && (
            <div className="mt-3 flex justify-end">
              <a
                href={repost.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-[#FFF7F9] border border-[#FFE0EA] px-3 py-1 text-[11px] font-bold text-[#7A5260] hover:text-[#E61938]"
              >
                Ouvrir le lien
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
