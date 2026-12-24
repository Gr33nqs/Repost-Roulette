"use client";

import React from "react";

interface LogoRRProps {
  size?: "sm" | "md" | "lg";
  withWordmark?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: 36,
  md: 48,
  lg: 68,
};

/**
 * Logo officiel Repost Roulette : deux R stylisés géométriques (Rouge #E61938 & Rose #FF4D88)
 * logés dans un cartouche blanc bordé d'un filet net rose poudré.
 */
export function LogoRR({
  size = "md",
  withWordmark = false,
  className = "",
}: LogoRRProps) {
  const px = SIZE_MAP[size];

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <svg
        width={px}
        height={px}
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Logo Repost Roulette RR"
        className="shrink-0 drop-shadow-[0_4px_12px_rgba(230,25,56,0.14)]"
      >
        {/* Cartouche blanc bordé */}
        <rect
          x="4"
          y="4"
          width="120"
          height="120"
          rx="28"
          fill="#FFFFFF"
          stroke="#FFE0EA"
          strokeWidth="4"
        />
        {/* Filet d'accent supérieur */}
        <path
          d="M28 16H100"
          stroke="#FFE0EA"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Premier R ancré verticalement en Rouge Roulette */}
        <path
          d="M22 96V32H50C62.5 32 69.5 39 69.5 50.2C69.5 59.3 64 65.8 54.8 68L70.5 96H55.5L41.8 70H35.5V96H22ZM35.5 59H47.8C53.2 59 56.2 56.1 56.2 51C56.2 46 53.2 43.2 47.8 43.2H35.5V59Z"
          fill="#E61938"
        />
        {/* Second R pivoté en miroir dynamique en Rose Republication */}
        <path
          d="M106 96V32H78C65.5 32 58.5 39 58.5 50.2C58.5 59.3 64 65.8 73.2 68L57.5 96H72.5L86.2 70H92.5V96H106ZM92.5 59H80.2C74.8 59 71.8 56.1 71.8 51C71.8 46 74.8 43.2 80.2 43.2H92.5V59Z"
          fill="#FF4D88"
          fillOpacity="0.92"
        />
        {/* Point pivot central évoquant le barillet de roulette */}
        <circle cx="64" cy="64" r="5" fill="#FFFFFF" stroke="#E61938" strokeWidth="2.5" />
      </svg>

      {withWordmark && (
        <span className="font-display text-xl font-bold tracking-tight text-[#1F0A10]">
          Repost <span className="text-[#E61938]">Roulette</span>
        </span>
      )}
    </div>
  );
}
