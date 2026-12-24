"use client";

import React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  REACTION_EMOJIS,
  type LiveReactionEvent,
  type ReactionEmoji,
} from "@/lib/types";

interface ReactionOverlayProps {
  reactions: LiveReactionEvent[];
  onSendReaction: (emoji: ReactionEmoji) => void;
  showBar?: boolean;
}

/**
 * Floating emoji bubbles synced across the room + compact reaction bar.
 */
export function ReactionOverlay({
  reactions,
  onSendReaction,
  showBar = true,
}: ReactionOverlayProps) {
  return (
    <>
      {/* Floating bubbles */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-20 top-16 z-30 overflow-hidden"
        aria-hidden="true"
      >
        <AnimatePresence>
          {reactions.map((r, idx) => {
            const leftPct = 15 + ((r.id.charCodeAt(0) + idx * 17) % 70);
            return (
              <motion.div
                key={r.id}
                initial={{ opacity: 0, y: 20, scale: 0.7 }}
                animate={{ opacity: 1, y: -220, scale: 1.15 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 1.9, ease: [0.22, 1, 0.36, 1] }}
                className="absolute bottom-0 flex flex-col items-center"
                style={{ left: `${leftPct}%` }}
              >
                <span className="text-3xl drop-shadow-md">{r.emoji}</span>
                <span className="mt-0.5 rounded-full bg-[#1F0A10]/80 px-2 py-0.5 text-[10px] font-bold text-white">
                  {r.playerName}
                </span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Compact tap bar */}
      {showBar && (
        <div className="pointer-events-auto absolute bottom-20 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[#FFE0EA]/60 bg-white/95 px-2 py-1 shadow-lg backdrop-blur-xs">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onSendReaction(emoji)}
              aria-label={`Réagir ${emoji}`}
              className="flex h-10 w-10 items-center justify-center rounded-full text-xl transition-transform hover:bg-[#FFE0EA] active:scale-125"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
