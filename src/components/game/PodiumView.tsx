"use client";

import React, { useEffect, useState } from "react";
import { RotateCcw, ShieldCheck, Trophy } from "lucide-react";
import { LogoRR } from "../logos/LogoRR";
import { PlayerAvatar } from "../PlayerAvatar";
import { soundEngine } from "@/lib/soundEngine";
import type { PodiumAward, PlayerPublicState } from "@/lib/types";

interface PodiumViewProps {
  players: PlayerPublicState[];
  awards: PodiumAward[];
  me: PlayerPublicState;
  onPlayAgain: () => void;
  onPurgeMyData: () => Promise<void>;
}

export function PodiumView({
  players,
  awards,
  me,
  onPlayAgain,
  onPurgeMyData,
}: PodiumViewProps) {
  const [purged, setPurged] = useState(false);
  const ranked = [...players].sort((a, b) => b.score - a.score);
  const winner = ranked[0];

  useEffect(() => {
    soundEngine.playPodiumFanfare();
  }, []);

  async function handlePurge() {
    await onPurgeMyData();
    setPurged(true);
  }

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#FFF7F9] px-4 pb-safe pt-safe">
      <div className="space-y-5 pt-2">
        <header className="flex items-center justify-between">
          <LogoRR size="sm" withWordmark />
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFE0EA] px-3 py-1 text-xs font-extrabold text-[#E61938]">
            <Trophy className="h-3.5 w-3.5" />
            Podium Final
          </span>
        </header>

        {/* Winner Spotlight */}
        {winner && (
          <section className="rounded-[28px] border-2 border-[#E61938] bg-white p-5 text-center shadow-[0_14px_36px_rgba(230,25,56,0.14)]">
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#FF4D88]">
              Grand Vainqueur
            </p>
            <div className="mt-3 flex flex-col items-center">
              <PlayerAvatar
                avatarId={winner.avatarId}
                displayName={winner.displayName}
                size="lg"
                platforms={winner.connectedPlatforms}
                highlightRing
              />
              <h1 className="mt-3 font-display text-2xl font-extrabold text-[#1F0A10]">
                {winner.displayName}
              </h1>
              <p className="font-mono-code mt-1 text-lg font-extrabold text-[#E61938]">
                {winner.score} points
              </p>
            </div>
          </section>
        )}

        {/* Full Ranking */}
        <section className="space-y-2">
          <h2 className="px-1 font-display text-xs font-extrabold uppercase tracking-wider text-[#7A5260]">
            Classement complet
          </h2>
          <ul className="space-y-2">
            {ranked.map((p, idx) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-2xl border border-[#FFE0EA] bg-white px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono-code text-sm font-extrabold text-[#E61938]">
                    #{idx + 1}
                  </span>
                  <PlayerAvatar
                    avatarId={p.avatarId}
                    displayName={p.displayName}
                    size="sm"
                    platforms={p.connectedPlatforms}
                  />
                  <span className="font-display text-sm font-bold text-[#1F0A10]">
                    {p.displayName}
                  </span>
                </div>
                <span className="font-mono-code text-sm font-extrabold text-[#1F0A10]">
                  {p.score} pts
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Party Awards */}
        {awards.length > 0 && (
          <section className="space-y-2">
            <h2 className="px-1 font-display text-xs font-extrabold uppercase tracking-wider text-[#7A5260]">
              Trophées de la soirée
            </h2>
            <div className="grid grid-cols-1 gap-2">
              {awards.map((award) => (
                <div
                  key={award.title}
                  className="flex items-center justify-between rounded-2xl border border-[#FFE0EA] bg-white px-4 py-3"
                >
                  <div>
                    <p className="font-display text-sm font-extrabold text-[#E61938]">
                      {award.title} — {award.playerName}
                    </p>
                    <p className="text-xs text-[#7A5260]">{award.subtitle}</p>
                  </div>
                  <span className="font-mono-code rounded-full bg-[#FFE0EA] px-2.5 py-1 text-[11px] font-bold text-[#E61938]">
                    {award.metric}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Bottom Actions */}
      <div className="mt-6 space-y-2.5 pb-2">
        {me.isHost && (
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#E61938] px-4 text-sm font-extrabold text-white shadow-md transition-transform active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" />
            Rejouer dans le même salon
          </button>
        )}

        <button
          type="button"
          disabled={purged}
          onClick={handlePurge}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#FFE0EA] bg-white px-4 text-xs font-bold text-[#7A5260] transition-colors hover:border-[#E61938] hover:text-[#E61938] disabled:opacity-60"
        >
          <ShieldCheck className="h-4 w-4 text-[#FF4D88]" />
          {purged
            ? "Comptes déconnectés et republications effacées"
            : "Déconnecter mes comptes & effacer mes données (RGPD)"}
        </button>
      </div>
    </div>
  );
}
