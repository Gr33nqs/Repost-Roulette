"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Clock } from "lucide-react";
import { PlayerAvatar } from "../PlayerAvatar";
import { RepostArrowsIcon } from "../logos/RepostArrowsIcon";
import { soundEngine } from "@/lib/soundEngine";
import type { PlayerPublicState, RoundPublicState } from "@/lib/types";

interface VotingSheetProps {
  players: PlayerPublicState[];
  me: PlayerPublicState;
  round: RoundPublicState;
  voteDurationSec: number;
  clockOffsetMs: number;
  onVote: (guessedPlayerId: string) => void;
}

export function VotingSheet({
  players,
  me,
  round,
  voteDurationSec,
  clockOffsetMs,
  onVote,
}: VotingSheetProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(voteDurationSec);
  const lastTickSecRef = useRef<number | null>(null);

  const hasVoted = round.votedPlayerIds.includes(me.id);

  useEffect(() => {
    soundEngine.playVoteOpen();
    lastTickSecRef.current = null;
  }, [round.roundNumber]);

  useEffect(() => {
    const deadline =
      round.votingDeadlineAt ?? Date.now() + clockOffsetMs + voteDurationSec * 1000;
    const tick = () => {
      const rem = Math.max(
        0,
        Math.ceil((deadline - (Date.now() + clockOffsetMs)) / 1000)
      );
      setSecondsLeft(rem);
      if (rem >= 1 && rem <= 3 && lastTickSecRef.current !== rem) {
        lastTickSecRef.current = rem;
        soundEngine.playCountdownTick(true);
      }
    };
    tick();
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, [round.votingDeadlineAt, voteDurationSec, clockOffsetMs]);

  function handlePick(playerId: string) {
    if (hasVoted) return;
    setSelectedId(playerId);
    soundEngine.playVoteLock();
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(25);
    }
    onVote(playerId);
  }

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#FFF7F9] px-4 pb-safe pt-safe">
      {/* Top Context */}
      <div className="space-y-4 pt-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FFE0EA] px-3 py-1 text-xs font-extrabold text-[#E61938]">
            <RepostArrowsIcon size={14} />
            Manche {round.roundNumber}/{round.totalRounds}
          </span>
          <span
            className={`font-mono-code inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold ${
              secondsLeft <= 5
                ? "bg-[#E61938] text-white"
                : "bg-white text-[#1F0A10] border border-[#FFE0EA]"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            {secondsLeft}s
          </span>
        </div>

        {/* Repost Reminder Card */}
        <div className="rounded-[24px] border-2 border-[#FFE0EA] bg-white p-4 shadow-xs">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#7A5260]">
            Rappel de la republication ({round.repost.platform === "tiktok" ? "TikTok" : "Instagram"})
          </p>
          <p className="mt-1 font-display text-base font-bold text-[#1F0A10]">
            {round.repost.visualEmoji} &laquo;&nbsp;{round.repost.captionClean}&nbsp;&raquo;
          </p>
        </div>
      </div>

      {/* Bottom Sheet Vote Grid in Thumb Zone */}
      <motion.section
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="mt-6 rounded-t-[32px] border-t-2 border-[#FFE0EA] bg-white px-4 pb-6 pt-5 shadow-[0_-12px_40px_rgba(230,25,56,0.08)]"
      >
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h1 className="font-display text-xl font-extrabold text-[#1F0A10]">
              Qui a republié ça ?
            </h1>
            <p className="text-xs font-medium text-[#7A5260]">
              {me.isSpectator
                ? "Mode spectateur : tu joueras dès la prochaine partie !"
                : hasVoted
                ? "Vote verrouillé ! En attente des autres joueurs..."
                : "Tape sur la personne suspecte (tu peux bluffer !)"}
            </p>
          </div>
          <div className="rounded-full bg-[#FFF7F9] px-3 py-1.5 text-xs font-extrabold text-[#E61938] border border-[#FFE0EA]">
            {round.votedPlayerIds.length}/{players.filter((p) => !p.isSpectator).length} votés
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {players
            .filter((p) => !p.isSpectator)
            .map((p) => {
            const isPicked = selectedId === p.id;
            const disabled = hasVoted || me.isSpectator;
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                onClick={() => handlePick(p.id)}
                className={`flex min-h-[68px] items-center gap-3 rounded-2xl border-2 p-3 text-left transition-all active:scale-[0.97] ${
                  isPicked
                    ? "border-[#E61938] bg-[#FFE0EA] shadow-sm"
                    : disabled
                    ? "border-[#FFE0EA] bg-[#FFF7F9] opacity-55"
                    : "border-[#FFE0EA] bg-white hover:border-[#FF4D88]"
                }`}
              >
                <PlayerAvatar
                  avatarId={p.avatarId}
                  size="sm"
                  highlightRing={isPicked}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-extrabold text-[#1F0A10]">
                    {p.displayName}
                  </p>
                  <p className="text-[11px] font-semibold text-[#7A5260]">
                    {p.id === me.id ? "C'est moi" : `${p.score} pts`}
                  </p>
                </div>
                {isPicked && (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-[#E61938]" />
                )}
              </button>
            );
          })}
        </div>
      </motion.section>
    </div>
  );
}
