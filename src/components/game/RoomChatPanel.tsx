"use client";

import React, { useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { PlayerAvatar } from "../PlayerAvatar";
import type { ChatMessage } from "@/lib/types";

interface RoomChatPanelProps {
  messages: ChatMessage[];
  myPlayerId: string;
  onSendMessage: (text: string) => void;
  className?: string;
}

export function RoomChatPanel({
  messages,
  myPlayerId,
  onSendMessage,
  className = "",
}: RoomChatPanelProps) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft("");
  }

  return (
    <div
      className={`flex flex-col rounded-[24px] border-2 border-[#FFE0EA] bg-white overflow-hidden ${className}`}
    >
      <div className="border-b border-[#FFE0EA] bg-[#FFF7F9] px-4 py-2.5">
        <h3 className="font-display text-xs font-extrabold uppercase tracking-wider text-[#7A5260]">
          Chat du salon
        </h3>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3 min-h-[180px] max-h-[340px]">
        {messages.length === 0 ? (
          <p className="py-8 text-center text-xs font-medium text-[#7A5260]/80">
            Aucun message pour l&apos;instant. Lance un bluff ou réagis !
          </p>
        ) : (
          messages.map((msg) => {
            const isMine = msg.playerId === myPlayerId;
            return (
              <div
                key={msg.id}
                className={`flex items-end gap-2 ${
                  isMine ? "flex-row-reverse" : "flex-row"
                }`}
              >
                <PlayerAvatar avatarId={msg.avatarId} size="sm" />
                <div
                  className={`max-w-[78%] rounded-2xl px-3 py-2 text-xs ${
                    isMine
                      ? "bg-[#E61938] text-white"
                      : "bg-[#FFF7F9] text-[#1F0A10] border border-[#FFE0EA]"
                  }`}
                >
                  {!isMine && (
                    <p className="mb-0.5 text-[10px] font-extrabold text-[#E61938]">
                      {msg.playerName}
                    </p>
                  )}
                  <p className="break-words leading-snug">{msg.text}</p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-[#FFE0EA] bg-white p-2"
      >
        <input
          type="text"
          maxLength={160}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Écrire un message..."
          className="h-10 min-w-0 flex-1 rounded-xl border border-[#FFE0EA] bg-[#FFF7F9] px-3 text-xs font-semibold text-[#1F0A10] outline-none focus:border-[#E61938]"
        />
        <button
          type="submit"
          aria-label="Envoyer le message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E61938] text-white transition-transform active:scale-95"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
