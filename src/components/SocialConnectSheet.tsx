"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Link2,
  Loader2,
  Plus,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { RepostArrowsIcon } from "./logos/RepostArrowsIcon";
import type { RepostItem } from "@/lib/types";

const SHARE_QUEUE_KEY = "rr_shared_repost_queue";

interface SocialConnectSheetProps {
  open: boolean;
  onClose: () => void;
  reposts: RepostItem[];
  onSetReposts: (nextReposts: RepostItem[]) => Promise<string | null> | string | null;
}

export function SocialConnectSheet({
  open,
  onClose,
  reposts,
  onSetReposts,
}: SocialConnectSheetProps) {
  const [linkInput, setLinkInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sharedQueue, setSharedQueue] = useState<RepostItem[]>([]);

  useEffect(() => {
    if (!open || typeof window === "undefined") return;
    setError(null);
    setSuccessMsg(null);
    try {
      const raw = localStorage.getItem(SHARE_QUEUE_KEY);
      if (!raw) {
        setSharedQueue([]);
        return;
      }
      const parsed = JSON.parse(raw) as RepostItem[];
      setSharedQueue(Array.isArray(parsed) ? parsed : []);
    } catch {
      setSharedQueue([]);
    }
  }, [open]);

  function mergeDeduplicated(base: RepostItem[], added: RepostItem[]): RepostItem[] {
    const seen = new Set(base.map((i) => i.sourceUrl));
    const merged = [...base];
    for (const item of added) {
      if (!seen.has(item.sourceUrl)) {
        seen.add(item.sourceUrl);
        merged.push(item);
      }
    }
    return merged.slice(0, 40);
  }

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault();
    const raw = linkInput.trim();
    if (!raw) {
      setError("Colle d'abord un lien TikTok ou Reel Instagram.");
      return;
    }

    setLoading(true);
    setError(null);
    setSuccessMsg(null);

    try {
      const res = await fetch("/api/media/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls: [raw] }),
      });
      const data = (await res.json()) as {
        items?: RepostItem[];
        failed?: { url: string; reason: string }[];
        error?: string;
      };

      if (!res.ok || !data.items || data.items.length === 0) {
        setError(
          data.failed?.[0]?.reason ||
            data.error ||
            "Lien invalide. Essaie un lien TikTok ou Reel Instagram."
        );
        return;
      }

      const added = data.items[0];
      const next = mergeDeduplicated(reposts, [added]);
      if (next.length === reposts.length) {
        setError("Cette vidéo est déjà dans ta liste.");
        return;
      }

      const syncError = await onSetReposts(next);
      if (syncError) {
        setError(syncError);
        return;
      }

      setLinkInput("");
      setSuccessMsg(
        added.directVideoUrl
          ? `Vidéo ${added.platform === "tiktok" ? "TikTok" : "Instagram"} prête en lecture directe.`
          : `Lien ${added.platform === "tiktok" ? "TikTok" : "Instagram"} ajouté.`
      );
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(25);
      }
    } catch {
      setError("Impossible de vérifier ce lien. Réessaie.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRemove(itemId: string) {
    setError(null);
    setSuccessMsg(null);
    const next = reposts.filter((r) => r.id !== itemId);
    const syncError = await onSetReposts(next);
    if (syncError) setError(syncError);
  }

  async function handleImportSharedQueue() {
    if (sharedQueue.length === 0) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = mergeDeduplicated(reposts, sharedQueue);
      const syncError = await onSetReposts(next);
      if (syncError) {
        setError(syncError);
        return;
      }
      localStorage.removeItem(SHARE_QUEUE_KEY);
      setSharedQueue([]);
      setSuccessMsg(`${next.length} vidéo(s) ajoutée(s).`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#1F0A10]/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Ajouter mes liens TikTok ou Reel Instagram"
        >
          <motion.div
            initial={{ y: "100%", opacity: 0.7 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md rounded-t-[28px] border border-[#FFE0EA] bg-white p-5 pb-safe shadow-2xl sm:rounded-[28px] max-h-[88dvh] overflow-y-auto"
          >
            {/* Header */}
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFE0EA]">
                  <RepostArrowsIcon size={22} />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-[#1F0A10]">
                    Ajoute tes liens vidéo
                  </h2>
                  <p className="text-xs text-[#7A5260]">
                    TikTok ou Reel Instagram
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer"
                className="flex h-11 w-11 items-center justify-center rounded-full text-[#7A5260] transition-colors hover:bg-[#FFE0EA]/60 hover:text-[#1F0A10]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mobile Web Share Target queue banner */}
            {sharedQueue.length > 0 && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-[#FF4D88]/50 bg-[#FFF7F9] p-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#1F0A10]">
                  <Share2 className="h-4 w-4 shrink-0 text-[#E61938]" />
                  <span>{sharedQueue.length} vidéo(s) partagée(s)</span>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleImportSharedQueue}
                  className="shrink-0 rounded-xl bg-[#E61938] px-3 py-1.5 text-xs font-bold text-white"
                >
                  Importer
                </button>
              </div>
            )}

            {/* Single-link paste form */}
            <form onSubmit={handleAddLink} className="space-y-3">
              <div>
                <label
                  htmlFor="video-link-input"
                  className="mb-1.5 block text-xs font-semibold text-[#7A5260]"
                >
                  Colle le lien de la vidéo
                </label>
                <div className="relative">
                  <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A5260]" />
                  <input
                    id="video-link-input"
                    type="url"
                    value={linkInput}
                    onChange={(e) => setLinkInput(e.target.value)}
                    placeholder="https://vm.tiktok.com/... ou instagram.com/reel/..."
                    className="h-12 w-full rounded-xl border-2 border-[#FFE0EA] bg-[#FFF7F9] pl-10 pr-4 text-xs font-medium text-[#1F0A10] outline-none focus:border-[#E61938]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#FF4D88] px-4 text-sm font-bold text-white shadow-sm transition-transform active:scale-[0.98] disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                Ajouter la vidéo
              </button>
            </form>

            {/* Feedback banners */}
            {error && (
              <div className="mt-3 flex items-start gap-2 rounded-xl bg-[#FFE0EA] p-3 text-xs font-bold text-[#E61938]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {successMsg && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FF4D88]/40 bg-[#FFF7F9] p-3 text-xs font-semibold text-[#1F0A10]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#E61938]" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Player's added videos list */}
            <div className="mt-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#7A5260]">
                Tes vidéos ({reposts.length})
              </p>

              {reposts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#FFE0EA] bg-[#FFF7F9] p-4 text-center text-xs font-medium text-[#7A5260]">
                  Aucune vidéo ajoutée pour le moment.
                </div>
              ) : (
                <ul className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                  {reposts.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#FFE0EA] bg-[#FFF7F9] p-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold text-white ${
                            item.platform === "tiktok"
                              ? "bg-[#1F0A10]"
                              : "bg-[#FF4D88]"
                          }`}
                        >
                          {item.platform === "tiktok" ? "TT" : "IG"}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-xs font-bold text-[#1F0A10]">
                              {item.creatorHandle}
                            </p>
                            {item.directVideoUrl && (
                              <span className="shrink-0 rounded-full bg-[#FFE0EA] px-1.5 py-0.5 text-[9px] font-bold text-[#E61938]">
                                Lecture directe
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[11px] text-[#7A5260]">
                            {item.captionClean}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        aria-label="Retirer cette vidéo"
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#7A5260] transition-colors hover:bg-[#FFE0EA] hover:text-[#E61938]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Instinctive Continue button replacing Demo Mode */}
            <div className="mt-5 border-t border-[#FFE0EA] pt-4">
              <button
                type="button"
                disabled={reposts.length === 0 || loading}
                onClick={onClose}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#E61938] px-4 text-sm font-bold text-white shadow-[0_8px_20px_rgba(230,25,56,0.22)] transition-transform active:scale-[0.98] disabled:opacity-40"
              >
                Continuer
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
