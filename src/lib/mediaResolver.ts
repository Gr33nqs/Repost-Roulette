import crypto from "node:crypto";
import {
  extractDirectVideo,
  registerStreamUrl,
} from "./directVideoExtractor";
import type { RepostItem, SocialPlatform } from "./types";

const ALLOWED_SOCIAL_HOSTS = new Set([
  "tiktok.com",
  "www.tiktok.com",
  "m.tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
  "tiktokv.com",
  "www.tiktokv.com",
  "instagram.com",
  "www.instagram.com",
  "instagr.am",
]);

const SHORT_LINK_HOSTS = new Set([
  "vm.tiktok.com",
  "vt.tiktok.com",
  "instagr.am",
]);

const MAX_REDIRECT_HOPS = 5;
const FETCH_TIMEOUT_MS = 5000;

/**
 * Strict SSRF guard: only permits HTTPS URLs targeting official TikTok / Instagram hostnames.
 * Rejects HTTP, IP literals, localhost, credentials in URLs, and arbitrary domains.
 */
export function isAllowedSocialUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_SOCIAL_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function detectSocialPlatform(rawUrl: string): SocialPlatform | null {
  try {
    const host = new URL(rawUrl.trim()).hostname.toLowerCase();
    if (!ALLOWED_SOCIAL_HOSTS.has(host)) return null;
    if (host.includes("tiktok")) return "tiktok";
    if (host.includes("instagram") || host === "instagr.am") return "instagram";
    return null;
  } catch {
    return null;
  }
}

/**
 * Builds the official embed player URL for a canonical TikTok or Instagram URL.
 * - TikTok uses Player v1 (`/player/v1/<id>`) which supports postMessage playback events.
 * - Instagram uses `/<type>/<shortcode>/embed/captioned/`.
 */
export function buildEmbedUrl(canonicalUrl: string): {
  platform: SocialPlatform | null;
  embedUrl: string;
  mediaId: string | null;
} {
  try {
    const parsed = new URL(canonicalUrl.trim());
    const host = parsed.hostname.toLowerCase();

    if (host.includes("tiktok")) {
      const videoMatch = parsed.pathname.match(/\/video\/(\d+)/);
      if (videoMatch) {
        const videoId = videoMatch[1];
        return {
          platform: "tiktok",
          mediaId: videoId,
          embedUrl: `https://www.tiktok.com/player/v1/${videoId}?music_info=1&description=1&rel=0&autoplay=1&loop=1`,
        };
      }
      return { platform: "tiktok", mediaId: null, embedUrl: "" };
    }

    if (host.includes("instagram") || host === "instagr.am") {
      const igMatch = parsed.pathname.match(/\/(reel|p|tv)\/([A-Za-z0-9_-]+)/);
      if (igMatch) {
        return {
          platform: "instagram",
          mediaId: igMatch[2],
          embedUrl: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/embed/captioned/`,
        };
      }
      return { platform: "instagram", mediaId: null, embedUrl: "" };
    }

    return { platform: null, mediaId: null, embedUrl: "" };
  } catch {
    return { platform: null, mediaId: null, embedUrl: "" };
  }
}

/**
 * Safely expands mobile short links (vm.tiktok.com, vt.tiktok.com, instagram.com/share/...)
 * by following redirects manually and validating every hop against the strict host allowlist.
 */
export async function resolveShortSocialUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!isAllowedSocialUrl(trimmed)) {
    throw new Error("Domaine non autorisé (seuls Instagram et TikTok HTTPS sont acceptés).");
  }

  let current = trimmed;
  const parsedInitial = new URL(current);
  const needsExpand =
    SHORT_LINK_HOSTS.has(parsedInitial.hostname.toLowerCase()) ||
    parsedInitial.pathname.startsWith("/share/");

  if (!needsExpand) {
    return current;
  }

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    try {
      const res = await fetch(current, {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; RepostRoulette/1.0; +https://repostroulette.app)",
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        const nextUrl = new URL(location, current).toString();
        if (!isAllowedSocialUrl(nextUrl)) {
          throw new Error("Redirection bloquée vers un domaine non autorisé.");
        }
        current = nextUrl;
        const nextParsed = new URL(current);
        if (
          !SHORT_LINK_HOSTS.has(nextParsed.hostname.toLowerCase()) &&
          !nextParsed.pathname.startsWith("/share/")
        ) {
          break;
        }
        continue;
      }
      break;
    } catch (err) {
      if (err instanceof Error && err.message.includes("bloquée")) {
        throw err;
      }
      // Graceful fallback to last safe URL if remote host times out
      break;
    }
  }

  return current;
}

interface TikTokOEmbedResponse {
  title?: string;
  author_name?: string;
  thumbnail_url?: string;
}

/**
 * Fetches free official TikTok oEmbed metadata (author, caption, HD thumbnail).
 * Returns null cleanly if offline or rate-limited.
 */
async function fetchTikTokOEmbed(
  canonicalUrl: string
): Promise<TikTokOEmbedResponse | null> {
  try {
    const oembedUrl = new URL("https://www.tiktok.com/oembed");
    oembedUrl.searchParams.set("url", canonicalUrl);
    const res = await fetch(oembedUrl, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as TikTokOEmbedResponse;
    return data;
  } catch {
    return null;
  }
}

export async function resolveSocialMediaItem(
  rawUrl: string
): Promise<RepostItem> {
  if (!isAllowedSocialUrl(rawUrl)) {
    throw new Error("URL non valide : seuls les liens https:// Instagram et TikTok sont acceptés.");
  }

  const canonicalUrl = await resolveShortSocialUrl(rawUrl);
  const { platform, embedUrl, mediaId } = buildEmbedUrl(canonicalUrl);
  if (!platform) {
    throw new Error("Plateforme sociale non reconnue.");
  }

  let creatorHandle =
    platform === "tiktok" ? "@tiktok.creator" : "@instagram.creator";
  let captionClean =
    platform === "tiktok"
      ? "Republication TikTok"
      : "Reel / Publication Instagram republiée";
  let thumbnailUrl = "";
  let durationSec = 30;
  let directVideoUrl: string | undefined;

  // Attempt free direct MP4 extraction so video plays natively inside the app
  const extracted = await extractDirectVideo(platform, canonicalUrl);
  if (extracted) {
    const streamId = registerStreamUrl(
      extracted.videoUrl,
      platform,
      extracted.httpHeaders
    );
    directVideoUrl = `/api/media/stream?id=${streamId}`;
    if (extracted.thumbnailUrl) thumbnailUrl = extracted.thumbnailUrl;
    if (extracted.creatorHandle) creatorHandle = extracted.creatorHandle;
    if (extracted.caption) captionClean = extracted.caption;
    if (extracted.durationSec) durationSec = extracted.durationSec;
  }

  if (platform === "tiktok" && !extracted) {
    // Try extracting @handle directly from canonical URL path if available
    const handleMatch = new URL(canonicalUrl).pathname.match(/^\/(@[A-Za-z0-9._-]+)/);
    if (handleMatch) {
      creatorHandle = handleMatch[1];
    }

    const oembed = await fetchTikTokOEmbed(canonicalUrl);
    if (oembed) {
      if (oembed.author_name) {
        creatorHandle = oembed.author_name.startsWith("@")
          ? oembed.author_name
          : `@${oembed.author_name}`;
      }
      if (oembed.title) {
        captionClean = oembed.title.slice(0, 220);
      }
      if (oembed.thumbnail_url && oembed.thumbnail_url.startsWith("https://")) {
        thumbnailUrl = oembed.thumbnail_url;
      }
    }
  }

  const stableId =
    mediaId || crypto.createHash("sha256").update(canonicalUrl).digest("hex").slice(0, 12);

  const safeThumbnail =
    thumbnailUrl && thumbnailUrl.length <= 4000 ? thumbnailUrl : "";

  return {
    id: `resolved-${platform}-${stableId}`,
    platform,
    sourceUrl: canonicalUrl.slice(0, 2000),
    embedOrMediaUrl: embedUrl.slice(0, 2000),
    directVideoUrl,
    thumbnailUrl: safeThumbnail,
    creatorHandle: (creatorHandle || `@${platform}`).slice(0, 120),
    captionClean: captionClean.slice(0, 480),
    audioTitle:
      platform === "tiktok" ? "Son original TikTok" : "Audio original Instagram",
    durationSec: Math.round(Math.min(120, Math.max(1, durationSec))),
    accentColor: platform === "tiktok" ? "#E61938" : "#FF4D88",
    visualEmoji: platform === "tiktok" ? "🎬" : "📸",
    isDemo: false,
  };
}
