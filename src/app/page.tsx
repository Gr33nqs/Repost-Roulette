"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Plus } from "lucide-react";
import { LogoRR } from "@/components/logos/LogoRR";
import { RepostArrowsIcon } from "@/components/logos/RepostArrowsIcon";
import { AVATAR_OPTIONS } from "@/lib/types";

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "R";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export default function HomePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [avatarId, setAvatarId] = useState<string>(AVATAR_OPTIONS[0].id);
  const [roomCode, setRoomCode] = useState("");
  const [loadingMode, setLoadingMode] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function savePlayerProfile(name: string, avatar: string) {
    if (typeof window !== "undefined") {
      localStorage.setItem("rr_display_name", name);
      localStorage.setItem("rr_avatar_id", avatar);
    }
  }

  async function handleCreateRoom() {
    const name = displayName.trim() || "Hôte";
    if (name.length < 2) {
      setError("Ton pseudo doit contenir au moins 2 caractères.");
      return;
    }

    setLoadingMode("create");
    setError(null);
    savePlayerProfile(name, avatarId);

    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: name, avatarId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Impossible de créer le salon.");
        return;
      }
      if (typeof window !== "undefined") {
        localStorage.setItem(`rr_token_${data.code}`, data.sessionToken);
      }
      router.push(`/room/${data.code}`);
    } catch {
      setError("Erreur réseau lors de la création du salon.");
    } finally {
      setLoadingMode(null);
    }
  }

  async function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    const cleanedCode = roomCode.trim().toUpperCase();
    const name = displayName.trim() || "Joueur";

    if (cleanedCode.length !== 6) {
      setError("Entre un code salon valide à 6 caractères.");
      return;
    }
    if (name.length < 2) {
      setError("Ton pseudo doit contenir au moins 2 caractères.");
      return;
    }

    setLoadingMode("join");
    setError(null);
    savePlayerProfile(name, avatarId);

    try {
      const res = await fetch("/api/rooms/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleanedCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Salon introuvable.");
        return;
      }
      router.push(`/room/${data.code}`);
    } catch {
      setError("Impossible de vérifier ce code salon.");
    } finally {
      setLoadingMode(null);
    }
  }

  const initials = getInitials(displayName);

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-[#FFF7F9] sm:p-6">
      <div className="flex min-h-dvh w-full max-w-[440px] flex-col justify-between bg-[#FFF7F9] px-5 pb-safe pt-safe sm:min-h-[760px] sm:rounded-[32px] sm:border-2 sm:border-[#FFE0EA] sm:bg-white sm:p-7 sm:shadow-[0_20px_56px_rgba(230,25,56,0.09)]">
        {/* Top Hero */}
        <div className="space-y-6 pt-3">
          <header className="flex items-center justify-between">
            <LogoRR size="md" withWordmark />
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#FFE0EA] bg-[#FFF7F9]">
              <RepostArrowsIcon size={24} />
            </div>
          </header>

          <section className="space-y-2.5">
            <h1 className="text-3xl font-bold leading-[1.08] tracking-tight text-[#1F0A10]">
              Devine qui a <span className="text-[#E61938]">republié</span> ça.
            </h1>
            <p className="text-sm leading-relaxed text-[#7A5260]">
              Colle le lien d&apos;une vidéo <strong>TikTok</strong> ou d&apos;un{" "}
              <strong>Reel Instagram</strong>, retrouve tes amis avec le code et
              devine qui l&apos;a republiée.
            </p>
          </section>

          {/* Player Profile Setup */}
          <section className="space-y-4">
            <div>
              <label
                htmlFor="nickname"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#7A5260]"
              >
                Ton pseudo
              </label>
              <input
                id="nickname"
                type="text"
                maxLength={24}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex. Camille"
                className="h-12 w-full rounded-2xl border-2 border-[#FFE0EA] bg-white px-4 text-sm font-semibold text-[#1F0A10] outline-none transition-colors focus:border-[#E61938]"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#7A5260]">
                Ta couleur
              </span>
              <div className="grid grid-cols-8 gap-2">
                {AVATAR_OPTIONS.map((av) => {
                  const active = avatarId === av.id;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setAvatarId(av.id)}
                      aria-label={av.label}
                      style={{ backgroundColor: av.bg, color: av.fg }}
                      className={`flex h-10 items-center justify-center rounded-xl text-xs font-bold transition-transform active:scale-90 ${
                        active
                          ? "ring-2 ring-[#1F0A10] ring-offset-2 scale-105"
                          : "opacity-80 hover:opacity-100"
                      }`}
                    >
                      {initials}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </div>

        {/* Thumb Zone Actions */}
        <div className="mt-8 space-y-3">
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[#E61938]/30 bg-[#FFE0EA] px-4 py-2.5 text-center text-xs font-bold text-[#E61938]"
            >
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={loadingMode !== null}
            onClick={handleCreateRoom}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-[#E61938] px-5 text-base font-bold text-white shadow-[0_10px_24px_rgba(230,25,56,0.22)] transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {loadingMode === "create" ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Plus className="h-5 w-5" />
            )}
            Créer un salon
          </button>

          <form
            onSubmit={handleJoinRoom}
            className="flex items-center gap-2 rounded-2xl border-2 border-[#FFE0EA] bg-white p-1.5"
          >
            <input
              type="text"
              maxLength={6}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              placeholder="CODE SALON"
              aria-label="Code du salon à 6 caractères"
              className="h-12 min-w-0 flex-1 bg-transparent px-3 text-sm font-bold uppercase tracking-[0.16em] text-[#1F0A10] placeholder:tracking-normal placeholder:text-[#7A5260]/60 outline-none"
            />
            <button
              type="submit"
              disabled={loadingMode !== null}
              className="flex min-h-[46px] shrink-0 items-center gap-1.5 rounded-xl bg-[#FF4D88] px-4 text-sm font-bold text-white transition-transform active:scale-95 disabled:opacity-60"
            >
              {loadingMode === "join" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  Rejoindre
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>

          <footer className="flex items-center justify-center gap-4 pt-2 text-[11px] font-medium text-[#7A5260]">
            <Link href="/mentions-legales" className="hover:text-[#E61938]">
              Mentions légales
            </Link>
            <span>•</span>
            <Link href="/confidentialite" className="hover:text-[#E61938]">
              Confidentialité
            </Link>
          </footer>
        </div>
      </div>
    </main>
  );
}
