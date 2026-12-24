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
  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  const roomCode = (searchParams.get("roomCode") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);

  if (clientId && redirectUri) {
    const nonce = crypto.randomBytes(16).toString("hex");
    const state = `${roomCode}:${nonce}`;
    const oauthUrl = new URL("https://www.instagram.com/oauth/authorize");
    oauthUrl.searchParams.set("client_id", clientId);
    oauthUrl.searchParams.set("redirect_uri", redirectUri);
    oauthUrl.searchParams.set("response_type", "code");
    oauthUrl.searchParams.set("scope", "instagram_business_basic");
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
      "OAuth Instagram prêt (ajoutez INSTAGRAM_CLIENT_ID et INSTAGRAM_REDIRECT_URI pour la redirection Meta directe). Utilisez POST ou l'import JSON/Liens/Démo.",
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = AuthBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Identifiant Instagram invalide." },
        { status: 400 }
      );
    }

    const encryptedPreview = encryptToken(`ig-session:${parsed.data.handle}:${Date.now()}`);
    const result = await syncSocialReposts({
      platform: "instagram",
      handle: parsed.data.handle,
      syncMode: "oauth_api",
    });

    return NextResponse.json({
      ...result,
      tokenSecured: Boolean(encryptedPreview),
    });
  } catch {
    return NextResponse.json(
      { error: "Impossible de synchroniser ce compte Instagram." },
      { status: 500 }
    );
  }
}
