"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { LogoRR } from "@/components/logos/LogoRR";
import { RepostArrowsIcon } from "@/components/logos/RepostArrowsIcon";
import type { RepostItem } from "@/lib/types";

const QUEUE_KEY = "rr_shared_repost_queue";

function extractFirstUrl(raw: string): string | null {
  const match = raw.match(/https?:\/\/[^\s]+/i);
  return match ? match[0].replace(/[),.;]+$/, "") : null;
}

function ShareTargetContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("Analyse de la republication partagée...");
  const [resolvedItem, setResolvedItem] = useState<RepostItem | null>(null);
  const [lastRoomCode, setLastRoomCode] = useState<string | null>(null);
  const [queueCount, setQueueCount] = useState(0);

  useEffect(() => {
    const savedRoom = localStorage.getItem("rr_last_room_code");
    if (savedRoom && /^[A-Z2-9]{6}$/.test(savedRoom)) {
      setLastRoomCode(savedRoom);
    }

    const rawUrl = searchParams.get("url") || "";
    const rawText = searchParams.get("text") || "";
    const candidate =
      extractFirstUrl(rawUrl) || extractFirstUrl(rawText) || "";

    if (!candidate) {
      setStatus("error");
      setMessage(
        "Aucun lien Instagram ou TikTok détecté dans le contenu partagé."
      );
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/media/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ urls: [candidate] }),
        });
        const data = (await res.json()) as {
          items?: RepostItem[];
          failed?: { url: string; reason: string }[];
          error?: string;
        };

        if (cancelled) return;
        if (!res.ok || !data.items || data.items.length === 0) {
          setStatus("error");
          setMessage(
            data.failed?.[0]?.reason ||
              data.error ||
              "Impossible de valider ce lien."
          );
          return;
        }

        const item = data.items[0];
        const existingRaw = localStorage.getItem(QUEUE_KEY);
        const existing: RepostItem[] = existingRaw
          ? (JSON.parse(existingRaw) as RepostItem[])
          : [];
        const deduped = [
          ...existing.filter((e) => e.sourceUrl !== item.sourceUrl),
          item,
        ].slice(-30);
        localStorage.setItem(QUEUE_KEY, JSON.stringify(deduped));

        setResolvedItem(item);
        setQueueCount(deduped.length);
        setStatus("ok");
        setMessage("Republication ajoutée à ta file d'attente !");
      } catch {
        if (!cancelled) {
          setStatus("error");
          setMessage("Erreur réseau lors de la résolution du lien.");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-[#FFF7F9] p-5">
      <div className="w-full max-w-md space-y-5 rounded-[32px] border-2 border-[#FFE0EA] bg-white p-6 text-center shadow-lg">
        <div className="flex justify-center">
          <LogoRR size="md" withWordmark />
        </div>

        {status === "loading" && (
          <div className="flex flex-col items-center gap-3 py-6">
            <RepostArrowsIcon size={52} spinning />
            <p className="flex items-center gap-2 text-sm font-bold text-[#7A5260]">
              <Loader2 className="h-4 w-4 animate-spin text-[#E61938]" />
              {message}
            </p>
          </div>
        )}

        {status === "ok" && resolvedItem && (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFE0EA] text-[#E61938]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-[#1F0A10]">
                {message}
              </h1>
              <p className="mt-1 text-xs font-semibold text-[#7A5260]">
                {resolvedItem.platform === "tiktok" ? "TikTok" : "Instagram"} •{" "}
                {resolvedItem.creatorHandle}
              </p>
              <p className="mt-2 rounded-xl bg-[#FFF7F9] p-3 text-xs text-[#1F0A10] border border-[#FFE0EA]">
                {resolvedItem.captionClean}
              </p>
              <p className="mt-2 text-xs font-bold text-[#E61938]">
                {queueCount} lien(s) en attente d&apos;import dans ton salon
              </p>
            </div>
          </div>
        )}

        {status === "error" && (
          <div className="space-y-3 py-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFE0EA] text-[#E61938]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <p className="text-sm font-bold text-[#1F0A10]">{message}</p>
          </div>
        )}

        <div className="space-y-2.5 pt-2">
          {lastRoomCode && (
            <Link
              href={`/room/${lastRoomCode}`}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#E61938] px-4 text-sm font-extrabold text-white"
            >
              Retourner au salon {lastRoomCode}
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
          <Link
            href="/"
            className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border-2 border-[#FFE0EA] bg-[#FFF7F9] px-4 text-xs font-bold text-[#1F0A10]"
          >
            Aller à l&apos;accueil
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function ShareTargetPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-dvh items-center justify-center bg-[#FFF7F9]">
          <RepostArrowsIcon size={48} spinning />
        </main>
      }
    >
      <ShareTargetContent />
    </Suspense>
  );
}
