"use client";

import React, { useEffect } from "react";
import { motion } from "framer-motion";
import { Check, X } from "lucide-react";
import { PlayerAvatar } from "../PlayerAvatar";
import { RepostArrowsIcon } from "../logos/RepostArrowsIcon";
import { soundEngine } from "@/lib/soundEngine";
import type { PlayerPublicState, RoundPublicState } from "@/lib/types";

interface RevealViewProps {
  players: PlayerPublicState[];
  me: PlayerPublicState;
  round: RoundPublicState;
}

export function RevealView({ players, me, round }: RevealViewProps) {
  const owner = players.find((p) => p.id === round.ownerPlayerId);
  const myVote = round.votes?.find((v) => v.voterId === me.id);
  const sortedPlayers = [...players].sort((a, b) => b.score - a.score);

  useEffect(() => {
    soundEngine.playReveal(Boolean(myVote?.isCorrect));
  }, [round.roundNumber, myVote?.isCorrect]);

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#FFF7F9] px-4 pb-safe pt-safe">
      <div className="space-y-4 pt-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white border border-[#FFE0EA] px-3 py-1 text-xs font-extrabold text-[#1F0A10]">
            Révélation — Manche {round.roundNumber}/{round.totalRounds}
          </span>
          {myVote && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                myVote.isCorrect
                  ? "bg-[#E61938] text-white"
                  : "bg-[#FFE0EA] text-[#E61938]"
              }`}
            >
              {myVote.isCorrect ? (
                <>
                  <Check className="h-3.5 w-3.5" />+{myVote.pointsAwarded} pts
                </>
              ) : (
                <>
                  <X className="h-3.5 w-3.5" />
                  Raté !
                </>
              )}
            </span>
          )}
        </div>

        {/* True Owner Hero Reveal */}
        <motion.section
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="relative overflow-hidden rounded-[28px] border-2 border-[#E61938] bg-white p-5 text-center shadow-[0_14px_36px_rgba(230,25,56,0.14)]"
        >
          <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#FFE0EA] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#E61938]">
            <RepostArrowsIcon size={14} />
            C&apos;était la republication de
          </div>

          {owner && (
            <div className="flex flex-col items-center">
              <PlayerAvatar
                avatarId={owner.avatarId}
                displayName={owner.displayName}
                size="lg"
                platforms={owner.connectedPlatforms}
                highlightRing
              />
              <h1 className="mt-3 text-2xl font-bold text-[#1F0A10]">
                {owner.displayName}
              </h1>
              {round.chameleonBonusPlayerId === owner.id && (
                <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#FF4D88] px-3 py-1 text-xs font-bold text-white">
                  Bonus Caméléon +250 pts
                </span>
              )}
            </div>
          )}

          {/* Cross Votes Breakdown */}
          {round.votes && round.votes.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-1.5 border-t border-[#FFE0EA] pt-3">
              {round.votes.map((v) => {
                const voter = players.find((p) => p.id === v.voterId);
                const guessed = players.find((p) => p.id === v.guessedPlayerId);
                if (!voter || !guessed) return null;
                return (
                  <span
                    key={v.voterId}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ${
                      v.isCorrect
                        ? "bg-[#FFE0EA] text-[#E61938]"
                        : "bg-[#FFF7F9] text-[#7A5260] border border-[#FFE0EA]"
                    }`}
                  >
                    {voter.displayName} → {guessed.displayName}
                    {v.isCorrect ? " ✓" : ""}
                  </span>
                );
              })}
            </div>
          )}
        </motion.section>

        {/* Live Leaderboard */}
        <section className="space-y-2">
          <h2 className="px-1 font-display text-xs font-extrabold uppercase tracking-wider text-[#7A5260]">
            Classement en direct
          </h2>
          <ul className="space-y-1.5">
            {sortedPlayers.map((p, idx) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-[#FFE0EA] bg-white px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-code w-5 text-xs font-bold text-[#E61938]">
                    #{idx + 1}
                  </span>
                  <PlayerAvatar avatarId={p.avatarId} displayName={p.displayName} size="sm" />
                  <span className="font-display text-sm font-bold text-[#1F0A10]">
                    {p.displayName}
                  </span>
                </div>
                <span className="font-mono-code text-sm font-extrabold text-[#E61938]">
                  {p.score} pts
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <p className="py-3 text-center text-xs font-bold text-[#7A5260]">
        Prochaine manche dans un instant...
      </p>
    </div>
  );
}
