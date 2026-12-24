"use client";

import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  Copy,
  Link2,
  LogOut,
  QrCode,
  Settings2,
  UserPlus,
  UserX,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { LogoRR } from "../logos/LogoRR";
import { RepostArrowsIcon } from "../logos/RepostArrowsIcon";
import { PlayerAvatar } from "../PlayerAvatar";
import { soundEngine } from "@/lib/soundEngine";
import type {
  PlatformFilter,
  PlayerPublicState,
  RoomClientState,
  RoomSettings,
} from "@/lib/types";

interface LobbyViewProps {
  room: RoomClientState;
  me: PlayerPublicState;
  soundMuted: boolean;
  onToggleSound: () => void;
  onOpenSocialSheet: () => void;
  onToggleReady: () => void;
  onAddBot: () => void;
  onKickPlayer: (targetPlayerId: string) => void;
  onLeaveRoom: () => void;
  onUpdateSettings: (next: Partial<RoomSettings>) => void;
  actionError: string | null;
}

export function LobbyView({
  room,
  me,
  soundMuted,
  onToggleSound,
  onOpenSocialSheet,
  onToggleReady,
  onAddBot,
  onKickPlayer,
  onLeaveRoom,
  onUpdateSettings,
  actionError,
}: LobbyViewProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${room.code}`
      : `/room/${room.code}`;

  const hasSocial = me.repostCount >= 1;
  const readyCount = room.players.filter((p) => p.isReady).length;
  const totalPlayers = room.players.length;
  const totalPoolVideos = room.players.reduce((sum, p) => sum + p.repostCount, 0);

  async function handleCopyCode() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denial
    }
  }

  return (
    <div className="flex min-h-dvh flex-col justify-between bg-[#FFF7F9] px-4 pb-safe pt-safe sm:min-h-[760px] sm:bg-white sm:px-6 sm:py-5">
      {/* Top Bar */}
      <div className="space-y-4">
        <header className="flex items-center justify-between pt-2">
          <LogoRR size="sm" withWordmark />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLeaveRoom}
              aria-label="Quitter le salon"
              title="Quitter le salon"
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FFE0EA] bg-white text-[#7A5260] transition-colors hover:border-[#E61938] hover:text-[#E61938]"
            >
              <LogOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundMuted ? "Activer les sons" : "Couper les sons"}
              className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FFE0EA] bg-white text-[#1F0A10] transition-colors hover:border-[#E61938]"
            >
              {soundMuted ? (
                <VolumeX className="h-4 w-4 text-[#7A5260]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#E61938]" />
              )}
            </button>
            {me.isHost && (
              <button
                type="button"
                onClick={() => setShowSettings((v) => !v)}
                aria-label="Réglages du salon"
                className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FFE0EA] bg-white text-[#1F0A10] transition-colors hover:border-[#E61938]"
              >
                <Settings2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* Room Code Banner */}
        <section className="rounded-[24px] border-2 border-[#FFE0EA] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#7A5260]">
                Code du salon
              </p>
              <p className="font-mono-code text-3xl font-bold tracking-[0.16em] text-[#E61938]">
                {room.code}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                aria-label="Copier le lien du salon"
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFE0EA] text-[#E61938] transition-transform active:scale-95"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowQr(true)}
                aria-label="Afficher le QR Code"
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1F0A10] text-white transition-transform active:scale-95"
              >
                <QrCode className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#7A5260]">
            <span className="rounded-full bg-[#FFF7F9] px-2.5 py-1 border border-[#FFE0EA]">
              {room.settings.totalRounds} manches
            </span>
            <span className="rounded-full bg-[#FFF7F9] px-2.5 py-1 border border-[#FFE0EA]">
              {room.settings.platformFilter === "mixed"
                ? "IG + TikTok"
                : room.settings.platformFilter === "instagram"
                ? "Instagram seul"
                : "TikTok seul"}
            </span>
            <span className="rounded-full bg-[#FFE0EA] px-2.5 py-1 font-bold text-[#E61938]">
              {totalPoolVideos} vidéo{totalPoolVideos > 1 ? "s" : ""}
            </span>
          </div>
        </section>

        {/* Host Settings Panel */}
        {me.isHost && showSettings && (
          <section className="rounded-[24px] border-2 border-[#FF4D88]/40 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1F0A10]">
                Réglages de la partie
              </h3>
              <button
                type="button"
                onClick={() => setShowSettings(false)}
                className="text-xs font-bold text-[#7A5260]"
              >
                Fermer
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {([5, 10, 15] as const).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => onUpdateSettings({ totalRounds: n })}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                    room.settings.totalRounds === n
                      ? "border-[#E61938] bg-[#FFE0EA] text-[#E61938]"
                      : "border-[#FFE0EA] bg-[#FFF7F9] text-[#7A5260]"
                  }`}
                >
                  {n} manches
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "mixed", label: "IG + TikTok" },
                  { id: "instagram", label: "IG seul" },
                  { id: "tiktok", label: "TikTok seul" },
                ] as { id: PlatformFilter; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ platformFilter: opt.id })}
                  className={`min-h-[44px] rounded-xl text-xs font-bold border ${
                    room.settings.platformFilter === opt.id
                      ? "border-[#E61938] bg-[#FFE0EA] text-[#E61938]"
                      : "border-[#FFE0EA] bg-[#FFF7F9] text-[#7A5260]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Players List */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#7A5260]">
              Joueurs ({totalPlayers})
            </h2>
            {me.isHost && (
              <button
                type="button"
                onClick={onAddBot}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#FFE0EA] px-3 text-xs font-bold text-[#E61938] transition-colors hover:bg-[#FF4D88] hover:text-white"
              >
                <UserPlus className="h-3.5 w-3.5" />
                + Joueur Démo
              </button>
            )}
          </div>

          <ul className="space-y-2">
            {room.players.map((p) => {
              const isSelf = p.id === me.id;
              return (
                <li
                  key={p.id}
                  className={`flex items-center justify-between rounded-2xl border-2 bg-white p-3 transition-colors ${
                    p.isReady ? "border-[#FF4D88]" : "border-[#FFE0EA]"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <PlayerAvatar
                      avatarId={p.avatarId}
                      displayName={p.displayName}
                      platforms={p.connectedPlatforms}
                      highlightRing={p.isReady}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-[#1F0A10]">
                          {p.displayName}
                        </span>
                        {isSelf && (
                          <span className="rounded-md bg-[#FFE0EA] px-1.5 py-0.5 text-[10px] font-bold text-[#E61938]">
                            Toi
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#7A5260]">
                        {p.repostCount === 0
                          ? "Aucune vidéo"
                          : `${p.repostCount} vidéo${p.repostCount > 1 ? "s" : ""}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {p.isReady ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#E61938] px-3 py-1.5 text-xs font-bold text-white">
                        <RepostArrowsIcon size={13} variant="light" />
                        Prêt
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-[#FFF7F9] px-3 py-1.5 text-xs font-bold text-[#7A5260] border border-[#FFE0EA]">
                        En attente
                      </span>
                    )}
                    {me.isHost && !isSelf && (
                      <button
                        type="button"
                        onClick={() => onKickPlayer(p.id)}
                        aria-label={`Exclure ${p.displayName}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#FFE0EA] bg-[#FFF7F9] text-[#7A5260] transition-colors hover:border-[#E61938] hover:bg-[#FFE0EA] hover:text-[#E61938]"
                      >
                        <UserX className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Thumb Zone Controls: Only 2 clear buttons — auto-start when all ready */}
      <div className="sticky bottom-0 mt-6 space-y-2.5 pt-4">
        {actionError && (
          <div className="rounded-2xl border border-[#E61938]/30 bg-[#FFE0EA] px-4 py-2.5 text-center text-xs font-bold text-[#E61938]">
            {actionError}
          </div>
        )}

        <button
          type="button"
          onClick={onOpenSocialSheet}
          className={`flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-2 px-4 text-sm font-bold transition-all active:scale-[0.98] ${
            hasSocial
              ? "border-[#FF4D88] bg-white text-[#1F0A10]"
              : "border-[#E61938] bg-[#FFE0EA] text-[#E61938]"
          }`}
        >
          <Link2 className="h-4 w-4 text-[#E61938]" />
          {hasSocial
            ? `Mes vidéos (${me.repostCount}) — Ajouter / Gérer`
            : "Ajouter mon lien TikTok / Reel"}
        </button>

        <button
          type="button"
          disabled={!hasSocial}
          onClick={() => {
            soundEngine.unlock();
            onToggleReady();
          }}
          className={`flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-bold transition-all active:scale-[0.98] disabled:opacity-45 ${
            me.isReady
              ? "border-2 border-[#E61938] bg-white text-[#E61938]"
              : "bg-[#E61938] text-white shadow-[0_10px_24px_rgba(230,25,56,0.22)]"
          }`}
        >
          <RepostArrowsIcon
            size={18}
            variant={me.isReady ? "red" : "light"}
          />
          {me.isReady
            ? `Prêt (${readyCount}/${totalPlayers}) — Annuler`
            : `Je suis prêt (${readyCount}/${totalPlayers})`}
        </button>

        <p className="text-center text-[11px] font-medium text-[#7A5260]">
          La partie démarre automatiquement dès que tout le monde est prêt.
        </p>
      </div>

      {/* QR Code Modal */}
      {showQr && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F0A10]/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="QR Code du salon"
        >
          <div className="w-full max-w-xs rounded-[28px] border-2 border-[#FFE0EA] bg-white p-6 text-center shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-base font-bold text-[#1F0A10]">
                Rejoindre {room.code}
              </span>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#FFE0EA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mx-auto inline-flex rounded-2xl border-2 border-[#FFE0EA] bg-white p-4">
              <QRCodeSVG
                value={shareUrl}
                size={180}
                fgColor="#1F0A10"
                bgColor="#FFFFFF"
              />
            </div>
            <p className="mt-3 text-xs font-medium text-[#7A5260]">
              Scanne pour rejoindre le salon
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
