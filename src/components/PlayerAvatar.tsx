"use client";

import React from "react";
import { AVATAR_OPTIONS, type SocialPlatform } from "@/lib/types";

interface PlayerAvatarProps {
  avatarId: string;
  displayName?: string;
  size?: "sm" | "md" | "lg";
  platforms?: SocialPlatform[];
  highlightRing?: boolean;
  className?: string;
}

const SIZE_CLASSES = {
  sm: "h-9 w-9 text-xs",
  md: "h-11 w-11 text-sm",
  lg: "h-16 w-16 text-xl",
};

function getInitials(name?: string): string {
  const cleaned = (name || "").trim();
  if (!cleaned) return "R";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function PlayerAvatar({
  avatarId,
  displayName,
  size = "md",
  platforms = [],
  highlightRing = false,
  className = "",
}: PlayerAvatarProps) {
  const found =
    AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} flex items-center justify-center rounded-2xl border-2 font-bold tracking-tight transition-transform ${
          highlightRing
            ? "border-[#E61938] ring-4 ring-[#FFE0EA]"
            : "border-white/70"
        }`}
        style={{ backgroundColor: found.bg, color: found.fg }}
        aria-hidden="true"
      >
        <span>{getInitials(displayName)}</span>
      </div>

      {platforms.length > 0 && (
        <div className="absolute -bottom-1 -right-1 flex -space-x-1">
          {platforms.includes("instagram") && (
            <span
              title="Instagram"
              className="flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#FF4D88] text-[8px] font-bold text-white"
            >
              IG
            </span>
          )}
          {platforms.includes("tiktok") && (
            <span
              title="TikTok"
              className="flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#1F0A10] text-[8px] font-bold text-white"
            >
              TT
            </span>
          )}
        </div>
      )}
    </div>
  );
}
