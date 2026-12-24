import { NextResponse } from "next/server";
import { getStreamEntry } from "@/lib/directVideoExtractor";

export const dynamic = "force-dynamic";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Streams a server-registered Instagram or TikTok MP4 URL with HTTP Range support
 * so native HTML5 <video> plays smoothly inside the app on desktop, iOS, and Android.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const streamId = searchParams.get("id") || "";
  const entry = getStreamEntry(streamId);

  if (!entry) {
    return NextResponse.json(
      { error: "Flux vidéo introuvable ou expiré." },
      { status: 404 }
    );
  }

  const upstreamHeaders: Record<string, string> = {
    "User-Agent": BROWSER_UA,
    Referer:
      entry.platform === "instagram"
        ? "https://www.instagram.com/"
        : "https://www.tiktok.com/",
    Accept: "video/mp4,video/*;q=0.9,*/*;q=0.8",
  };

  if (entry.httpHeaders) {
    const allowed = new Set(["user-agent", "referer", "origin", "cookie"]);
    for (const [k, v] of Object.entries(entry.httpHeaders)) {
      if (allowed.has(k.toLowerCase())) {
        upstreamHeaders[k] = v;
      }
    }
  }

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    upstreamHeaders.Range = rangeHeader;
  }

  try {
    const upstreamRes = await fetch(entry.videoUrl, {
      headers: upstreamHeaders,
      signal: AbortSignal.timeout(15_000),
    });

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return NextResponse.json(
        { error: "Impossible de récupérer le flux vidéo distant." },
        { status: 502 }
      );
    }

    const headers = new Headers();
    headers.set(
      "Content-Type",
      upstreamRes.headers.get("content-type") || "video/mp4"
    );
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "private, max-age=1800");

    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) headers.set("Content-Length", contentLength);

    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) headers.set("Content-Range", contentRange);

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      headers,
    });
  } catch {
    return NextResponse.json(
      { error: "Timeout lors du streaming vidéo." },
      { status: 504 }
    );
  }
}
