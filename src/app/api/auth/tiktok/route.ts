import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { encryptToken } from "@/lib/crypto";
import { syncSocialReposts } from "@/lib/socialIngestion";

const AuthBodySchema = z.object({
  handle: z.string().trim().min(1).max(60),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const redirectUri = process.env.TIKTOK_REDIRECT_URI;
  const roomCode = (searchParams.get("roomCode") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

  if (clientKey && redirectUri) {
    const nonce = crypto.randomBytes(16).toString("hex");
    const state = `${roomCode}:${nonce}`;
    const oauthUrl = new URL("https://www.tiktok.com/v2/auth/authorize/");
    oauthUrl.searchParams.set("client_key", clientKey);
    oauthUrl.searchParams.set("redirect_uri", redirectUri);
    oauthUrl.searchParams.set("response_type", "code");
    oauthUrl.searchParams.set("scope", "user.info.basic,video.list");
    oauthUrl.searchParams.set("state", state);

    const response = NextResponse.redirect(oauthUrl);
    response.cookies.set("rr_oauth_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
    return response;
  }

  return NextResponse.json({
    configured: false,
    message:
      "OAuth TikTok Login Kit prêt (ajoutez TIKTOK_CLIENT_KEY et TIKTOK_REDIRECT_URI pour l'OAuth officiel). Utilisez POST ou l'import JSON/Liens/Démo.",
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = AuthBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Identifiant TikTok invalide." },
        { status: 400 }
      );
    }

    const encryptedPreview = encryptToken(`tt-session:${parsed.data.handle}:${Date.now()}`);
    const result = await syncSocialReposts({
      platform: "tiktok",
      handle: parsed.data.handle,
      syncMode: "oauth_api",
    });

    return NextResponse.json({
      ...result,
      tokenSecured: Boolean(encryptedPreview),
    });
  } catch {
    return NextResponse.json(
      { error: "Impossible de synchroniser ce compte TikTok." },
      { status: 500 }
    );
  }
}
