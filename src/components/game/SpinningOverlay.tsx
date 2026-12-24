"use client";

import React, { useEffect } from "react";
import { motion } from "framer-motion";
import { RepostArrowsIcon } from "../logos/RepostArrowsIcon";
import { soundEngine } from "@/lib/soundEngine";

interface SpinningOverlayProps {
  roundNumber: number;
  totalRounds: number;
  platform: "instagram" | "tiktok";
}

export function SpinningOverlay({
  roundNumber,
  totalRounds,
  platform,
}: SpinningOverlayProps) {
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([25, 45, 25]);
    }
    soundEngine.playSpinTick();
    const id = setInterval(() => {
      soundEngine.playSpinTick();
    }, 350);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#FFF7F9] px-6 text-center">
      <motion.div
        initial={{ scale: 0.86, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col items-center"
      >
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#FFE0EA] bg-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.14em] text-[#E61938]">
          Manche {roundNumber} / {totalRounds}
        </div>

        <div className="relative my-6 flex h-36 w-36 items-center justify-center rounded-[36px] border-4 border-[#FFE0EA] bg-white shadow-[0_18px_45px_rgba(230,25,56,0.16)]">
          <RepostArrowsIcon size={82} spinning />
        </div>

        <h2 className="font-display text-2xl font-extrabold text-[#1F0A10]">
          La roulette tourne...
        </h2>
        <p className="mt-2 text-sm font-medium text-[#7A5260]">
          Tirage d&apos;une republication{" "}
          <span className="font-bold text-[#E61938]">
            {platform === "tiktok" ? "TikTok" : "Instagram"}
          </span>{" "}
          anonyme
        </p>
      </motion.div>
    </div>
  );
}
