import type { RepostItem, SocialPlatform } from "./types";

interface ParsedExportResult {
  platform: SocialPlatform | null;
  items: RepostItem[];
  warnings: string[];
}

function extractUrlsDeep(obj: unknown, collected: { url: string; date?: string }[] = [], parentDate?: string) {
  if (!obj || typeof obj !== "object") return collected;

  if (Array.isArray(obj)) {
    for (const entry of obj) {
      extractUrlsDeep(entry, collected, parentDate);
    }
    return collected;
  }

  const record = obj as Record<string, unknown>;
  const dateStr =
    typeof record.Date === "string"
      ? record.Date
      : typeof record.timestamp === "number"
      ? new Date(record.timestamp * 1000).toISOString()
      : parentDate;

  for (const [key, val] of Object.entries(record)) {
    if (typeof val === "string" && /^https?:\/\//i.test(val)) {
      collected.push({ url: val, date: dateStr });
    } else if (key === "href" && typeof val === "string" && /^https?:\/\//i.test(val)) {
      collected.push({ url: val, date: dateStr });
    } else if (typeof val === "object" && val !== null) {
      extractUrlsDeep(val, collected, dateStr);
    }
  }
  return collected;
}

export function normalizeSocialUrl(
  rawUrl: string
): { platform: SocialPlatform; cleanUrl: string; embedUrl: string } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (host.includes("tiktok.com") || host.includes("tiktokv.com")) {
      const videoMatch = parsed.pathname.match(/\/video\/(\d+)/);
      const embedUrl = videoMatch
        ? `https://www.tiktok.com/embed/v2/${videoMatch[1]}`
        : "";
      return {
        platform: "tiktok",
        cleanUrl: parsed.toString(),
        embedUrl,
      };
    }

    if (host.includes("instagram.com")) {
      const reelOrPostMatch = parsed.pathname.match(/\/(reel|p|tv)\/([A-Za-z0-9_-]+)/);
      const embedUrl = reelOrPostMatch
        ? `https://www.instagram.com/${reelOrPostMatch[1]}/${reelOrPostMatch[2]}/embed`
        : "";
      return {
        platform: "instagram",
        cleanUrl: parsed.toString(),
        embedUrl,
      };
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Parses official TikTok (`user_data_tiktok.json`, `Share History.json`, `Repost List`)
 * and Instagram (`your_instagram_activity/*.json`) data exports strictly in-memory / client-side.
 * Only normalized repost URLs are returned.
 */
export function parseSocialJsonExport(
  rawJsonText: string,
  preferredPlatform?: SocialPlatform
): ParsedExportResult {
  const warnings: string[] = [];
  let data: unknown;

  try {
    data = JSON.parse(rawJsonText);
  } catch {
    return {
      platform: null,
      items: [],
      warnings: ["Fichier JSON invalide ou corrompu."],
    };
  }

  // Prioritize Repost / Share sections if present in TikTok user_data_tiktok.json
  let targetNode: unknown = data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const root = data as Record<string, unknown>;
    const activity = (root.Activity ?? root["Your Activity"]) as Record<string, unknown> | undefined;
    if (activity) {
      targetNode =
        activity["Repost List"] ??
        activity["Reposts"] ??
        activity["Share History"] ??
        activity["Favorite Videos"] ??
        activity;
    } else if (root["RepostList"] || root["ShareHistoryList"] || root["reposts"]) {
      targetNode = root["RepostList"] ?? root["ShareHistoryList"] ?? root["reposts"];
    }
  }

  const rawUrls = extractUrlsDeep(targetNode);
  const seen = new Set<string>();
  const items: RepostItem[] = [];

  for (const entry of rawUrls) {
    const normalized = normalizeSocialUrl(entry.url);
    if (!normalized) continue;
    if (preferredPlatform && normalized.platform !== preferredPlatform) continue;
    if (seen.has(normalized.cleanUrl)) continue;
    seen.add(normalized.cleanUrl);

    items.push({
      id: `export-${normalized.platform}-${items.length + 1}-${Date.now()}`,
      platform: normalized.platform,
      sourceUrl: normalized.cleanUrl,
      embedOrMediaUrl: normalized.embedUrl,
      thumbnailUrl: "",
      creatorHandle:
        normalized.platform === "tiktok" ? "@tiktok.repost" : "@instagram.repost",
      captionClean: entry.date
        ? `Republication importée (${entry.date.slice(0, 10)})`
        : "Republication importée depuis votre archive JSON",
      audioTitle: "Son original du post",
      durationSec: 15,
      accentColor: normalized.platform === "tiktok" ? "#E61938" : "#FF4D88",
      visualEmoji: normalized.platform === "tiktok" ? "🎵" : "📸",
      isDemo: false,
    });

    if (items.length >= 40) break;
  }

  if (items.length === 0) {
    warnings.push(
      "Aucune URL Instagram ou TikTok trouvée dans ce fichier JSON. Essayez l'export 'Activity / Reposts' ou collez vos liens directement."
    );
  }

  const detectedPlatform =
    items[0]?.platform ?? preferredPlatform ?? null;

  return {
    platform: detectedPlatform,
    items,
    warnings,
  };
}

export function parseManualLinks(
  rawLines: string[],
  fallbackPlatform?: SocialPlatform
): RepostItem[] {
  const seen = new Set<string>();
  const items: RepostItem[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const normalized = normalizeSocialUrl(trimmed);
    if (!normalized) continue;
    if (seen.has(normalized.cleanUrl)) continue;
    seen.add(normalized.cleanUrl);

    const plat = normalized.platform ?? fallbackPlatform;
    if (!plat) continue;

    items.push({
      id: `manual-${plat}-${items.length + 1}-${Date.now()}`,
      platform: plat,
      sourceUrl: normalized.cleanUrl,
      embedOrMediaUrl: normalized.embedUrl,
      thumbnailUrl: "",
      creatorHandle: plat === "tiktok" ? "@tiktok.link" : "@instagram.reel",
      captionClean: "Republication ajoutée manuellement",
      audioTitle: "Audio original",
      durationSec: 15,
      accentColor: plat === "tiktok" ? "#E61938" : "#FF4D88",
      visualEmoji: plat === "tiktok" ? "🎬" : "✨",
      isDemo: false,
    });

    if (items.length >= 30) break;
  }

  return items;
}
