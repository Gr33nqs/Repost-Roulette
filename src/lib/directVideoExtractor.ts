import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { SocialPlatform } from "./types";

const execFileAsync = promisify(execFile);

const STREAM_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours ephemeral TTL matching room TTL
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface StreamEntry {
  videoUrl: string;
  platform: SocialPlatform;
  httpHeaders?: Record<string, string>;
  expiresAt: number;
}

export interface ExtractedDirectVideo {
  videoUrl: string;
  thumbnailUrl?: string;
  creatorHandle?: string;
  caption?: string;
  durationSec?: number;
  httpHeaders?: Record<string, string>;
}

declare global {
  // eslint-disable-next-line no-var
  var __rrMediaStreams: Map<string, StreamEntry> | undefined;
}

function getStreamRegistry(): Map<string, StreamEntry> {
  if (!globalThis.__rrMediaStreams) {
    globalThis.__rrMediaStreams = new Map();
  }
  return globalThis.__rrMediaStreams;
}

function pruneExpiredStreams(registry: Map<string, StreamEntry>) {
  const now = Date.now();
  for (const [id, entry] of registry.entries()) {
    if (now > entry.expiresAt) {
      registry.delete(id);
    }
  }
}

/**
 * Registers a server-extracted CDN MP4 URL behind an opaque random ID.
 * Prevents open-proxy SSRF because /api/media/stream only proxies registered IDs.
 */
export function registerStreamUrl(
  videoUrl: string,
  platform: SocialPlatform,
  httpHeaders?: Record<string, string>
): string {
  const registry = getStreamRegistry();
  if (registry.size > 500) {
    pruneExpiredStreams(registry);
  }
  const id = crypto.randomBytes(12).toString("hex");
  registry.set(id, {
    videoUrl,
    platform,
    httpHeaders,
    expiresAt: Date.now() + STREAM_TTL_MS,
  });
  return id;
}

export function getStreamEntry(streamId: string): StreamEntry | null {
  if (!/^[a-f0-9]{24}$/.test(streamId)) return null;
  const registry = getStreamRegistry();
  const entry = registry.get(streamId);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    registry.delete(streamId);
    return null;
  }
  return entry;
}

export function unescapeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw
      .replace(/\\\//g, "/")
      .replace(/\\u0026/g, "&")
      .replace(/\\u003d/g, "=")
      .replace(/\\u0025/g, "%")
      .replace(/&amp;/g, "&");
  }
}

/**
 * Parses Instagram embed captioned HTML for direct MP4 video_url, thumbnail, creator, and caption.
 */
export function parseInstagramEmbedHtml(html: string): ExtractedDirectVideo | null {
  // Match JSON-escaped or double-escaped video_url inside Instagram embed payload
  const videoPatterns = [
    /"video_url":"(https?:\\?\/\\?\/[^"]+)"/,
    /\\"video_url\\":\\"(https?:\\\\?\/\\\\?\/[^\\]+)\\"/,
    /<video[^>]+src="(https?:\/\/[^"]+)"/i,
  ];

  let videoUrl = "";
  for (const pat of videoPatterns) {
    const m = html.match(pat);
    if (m?.[1]) {
      const candidate = unescapeJsonString(m[1]).replace(/\\/g, "");
      if (candidate.startsWith("https://")) {
        videoUrl = candidate;
        break;
      }
    }
  }

  if (!videoUrl) return null;

  let thumbnailUrl: string | undefined;
  const thumbMatch =
    html.match(/"display_url":"(https?:\\?\/\\?\/[^"]+)"/) ||
    html.match(/<img[^>]+class="EmbeddedMediaImage"[^>]+src="(https?:\/\/[^"]+)"/i);
  if (thumbMatch?.[1]) {
    thumbnailUrl = unescapeJsonString(thumbMatch[1]).replace(/&amp;/g, "&");
  }

  let creatorHandle: string | undefined;
  const userMatch =
    html.match(/"username":"([A-Za-z0-9._]+)"/) ||
    html.match(/class="UsernameText">([^<]+)</);
  if (userMatch?.[1]) {
    const clean = userMatch[1].trim();
    creatorHandle = clean.startsWith("@") ? clean : `@${clean}`;
  }

  let caption: string | undefined;
  const capMatch = html.match(/class="CaptionUsername"[^>]*>.*?<\/a>\s*([^<]+)/s);
  if (capMatch?.[1]) {
    caption = capMatch[1].trim().slice(0, 220);
  }

  return {
    videoUrl,
    thumbnailUrl,
    creatorHandle,
    caption,
  };
}

/**
 * Parses TikWM free API JSON payload for watermark-free direct MP4 stream.
 */
export function parseTikWmPayload(payload: unknown): ExtractedDirectVideo | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as {
    code?: number;
    data?: {
      play?: string;
      wmplay?: string;
      cover?: string;
      title?: string;
      duration?: number;
      author?: { unique_id?: string; nickname?: string };
    };
  };

  if (root.code !== 0 || !root.data) return null;
  const videoUrl = root.data.play || root.data.wmplay;
  if (!videoUrl || !videoUrl.startsWith("https://")) return null;

  const uniqueId = root.data.author?.unique_id || root.data.author?.nickname;
  return {
    videoUrl,
    thumbnailUrl:
      root.data.cover && root.data.cover.startsWith("https://")
        ? root.data.cover
        : undefined,
    creatorHandle: uniqueId
      ? uniqueId.startsWith("@")
        ? uniqueId
        : `@${uniqueId}`
      : undefined,
    caption: root.data.title ? root.data.title.slice(0, 220) : undefined,
    durationSec:
      typeof root.data.duration === "number" && root.data.duration > 0
        ? Math.min(45, Math.max(4, Math.round(root.data.duration)))
        : undefined,
  };
}

interface YtDlpJson {
  url?: string;
  duration?: number;
  thumbnail?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  http_headers?: Record<string, string>;
  formats?: Array<{
    url?: string;
    ext?: string;
    vcodec?: string;
    acodec?: string;
    http_headers?: Record<string, string>;
  }>;
}

function sanitizeUpstreamHeaders(
  raw?: Record<string, string>
): Record<string, string> | undefined {
  if (!raw) return undefined;
  const allowed = new Set(["user-agent", "referer", "origin", "cookie"]);
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (allowed.has(key.toLowerCase()) && typeof val === "string" && val.length < 4096) {
      out[key] = val;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function execYtDlpJson(canonicalUrl: string): Promise<string | null> {
  const args = [
    "-J",
    "--no-warnings",
    "--no-playlist",
    "-f",
    "best[ext=mp4][acodec!=none]/best[ext=mp4]/best",
    canonicalUrl,
  ];
  const candidates: Array<[string, string[]]> = [
    ["yt-dlp", args],
    ["python", ["-m", "yt_dlp", ...args]],
  ];

  for (const [cmd, cmdArgs] of candidates) {
    try {
      const { stdout } = await execFileAsync(cmd, cmdArgs, {
        timeout: 15_000,
        maxBuffer: 8 * 1024 * 1024,
      });
      if (stdout.trim()) return stdout;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function tryYtDlp(
  canonicalUrl: string
): Promise<ExtractedDirectVideo | null> {
  const stdout = await execYtDlpJson(canonicalUrl);
  if (!stdout) return null;

  try {
    const info = JSON.parse(stdout) as YtDlpJson;
    let videoUrl = info.url;
    let headers = info.http_headers;

    if (!videoUrl && Array.isArray(info.formats)) {
      const mp4WithAudio = [...info.formats]
        .reverse()
        .find(
          (f) =>
            f.url &&
            f.url.startsWith("https://") &&
            f.ext === "mp4" &&
            f.vcodec !== "none" &&
            f.acodec !== "none"
        );
      const anyMp4 = [...info.formats]
        .reverse()
        .find(
          (f) =>
            f.url &&
            f.url.startsWith("https://") &&
            f.ext === "mp4" &&
            f.vcodec !== "none"
        );
      const chosen = mp4WithAudio ?? anyMp4;
      if (chosen?.url) {
        videoUrl = chosen.url;
        headers = chosen.http_headers ?? headers;
      }
    }

    if (!videoUrl || !videoUrl.startsWith("https://")) return null;

    const rawHandle = info.uploader || info.channel;
    return {
      videoUrl,
      thumbnailUrl:
        info.thumbnail && info.thumbnail.startsWith("https://")
          ? info.thumbnail
          : undefined,
      creatorHandle: rawHandle
        ? rawHandle.startsWith("@")
          ? rawHandle
          : `@${rawHandle}`
        : undefined,
      caption: info.title ? info.title.slice(0, 220) : undefined,
      durationSec:
        typeof info.duration === "number" && info.duration > 0
          ? Math.min(45, Math.max(4, Math.round(info.duration)))
          : undefined,
      httpHeaders: sanitizeUpstreamHeaders(headers),
    };
  } catch {
    return null;
  }
}

async function extractTikTokDirectVideo(
  canonicalUrl: string
): Promise<ExtractedDirectVideo | null> {
  // 1. Free TikWM API (watermark-free direct MP4)
  try {
    const apiUrl = new URL("https://www.tikwm.com/api/");
    apiUrl.searchParams.set("url", canonicalUrl);
    const res = await fetch(apiUrl, {
      headers: { "User-Agent": BROWSER_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const json = (await res.json()) as unknown;
      const parsed = parseTikWmPayload(json);
      if (parsed) return parsed;
    }
  } catch {
    // Continue to fallback
  }

  // 2. yt-dlp extractor (handles TikTok & updated web layouts reliably)
  const ytExtracted = await tryYtDlp(canonicalUrl);
  if (ytExtracted) return ytExtracted;

  // 3. Fallback: mobile HTML og:video / playAddr
  try {
    const res = await fetch(canonicalUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (res.ok) {
      const html = await res.text();
      const m =
        html.match(/"playAddr":"(https?:\\?\/\\?\/[^"]+)"/) ||
        html.match(/property="og:video"\s+content="(https?:\/\/[^"]+)"/i);
      if (m?.[1]) {
        const videoUrl = unescapeJsonString(m[1]);
        if (videoUrl.startsWith("https://")) {
          return { videoUrl };
        }
      }
    }
  } catch {
    // Ignore
  }

  return null;
}

async function extractInstagramDirectVideo(
  canonicalUrl: string
): Promise<ExtractedDirectVideo | null> {
  const igMatch = canonicalUrl.match(/instagram\.com\/(reel|p|tv)\/([A-Za-z0-9_-]+)/i);

  // 1. Parse Instagram's own embed captioned HTML payload
  if (igMatch) {
    const [, kind, shortcode] = igMatch;
    try {
      const embedUrl = `https://www.instagram.com/${kind}/${shortcode}/embed/captioned/`;
      const res = await fetch(embedUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
          "Sec-Fetch-Mode": "navigate",
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const html = await res.text();
        const parsed = parseInstagramEmbedHtml(html);
        if (parsed) return parsed;
      }
    } catch {
      // Continue to yt-dlp
    }
  }

  // 2. yt-dlp extractor (most reliable for public Instagram Reels)
  const ytExtracted = await tryYtDlp(canonicalUrl);
  if (ytExtracted) return ytExtracted;

  // 3. Public GraphQL shortcode query fallback
  if (igMatch) {
    const [, kind, shortcode] = igMatch;
    try {
      const gqlUrl = new URL("https://www.instagram.com/graphql/query/");
      gqlUrl.searchParams.set("query_hash", "b3055c01b4b222b8a47dc12b090e4e64");
      gqlUrl.searchParams.set(
        "variables",
        JSON.stringify({ shortcode, child_comment_count: 0, fetch_comment_count: 0, parent_comment_count: 0, has_threaded_comments: false })
      );
      const res = await fetch(gqlUrl, {
        headers: {
          "User-Agent": BROWSER_UA,
          "x-ig-app-id": "936619743392459",
          Accept: "application/json",
          Referer: `https://www.instagram.com/${kind}/${shortcode}/`,
        },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: {
            shortcode_media?: {
              video_url?: string;
              display_url?: string;
              video_duration?: number;
              owner?: { username?: string };
              edge_media_to_caption?: { edges?: { node?: { text?: string } }[] };
            };
          };
        };
        const media = json.data?.shortcode_media;
        if (media?.video_url && media.video_url.startsWith("https://")) {
          const cap = media.edge_media_to_caption?.edges?.[0]?.node?.text;
          return {
            videoUrl: media.video_url,
            thumbnailUrl: media.display_url,
            creatorHandle: media.owner?.username
              ? `@${media.owner.username}`
              : undefined,
            caption: cap ? cap.slice(0, 220) : undefined,
            durationSec:
              typeof media.video_duration === "number" && media.video_duration > 0
                ? Math.min(45, Math.max(4, Math.round(media.video_duration)))
                : undefined,
          };
        }
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

export async function extractDirectVideo(
  platform: SocialPlatform,
  canonicalUrl: string
): Promise<ExtractedDirectVideo | null> {
  if (platform === "tiktok") {
    return extractTikTokDirectVideo(canonicalUrl);
  }
  return extractInstagramDirectVideo(canonicalUrl);
}
