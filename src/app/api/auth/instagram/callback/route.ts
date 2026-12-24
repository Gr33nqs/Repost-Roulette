import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { encryptToken } from "@/lib/crypto";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state") || "";
  const error = searchParams.get("error");

  const cookieStore = await cookies();
  const savedState = cookieStore.get("rr_oauth_state")?.value || "";
  const [roomCode] = state.split(":");
  const safeRoomPath = roomCode && /^[A-Z2-9]{6}$/.test(roomCode) ? `/room/${roomCode}` : "/";

  const redirectWithError = (reason: string) => {
    const target = new URL(safeRoomPath, origin);
    target.searchParams.set("oauth_error", reason);
    const res = NextResponse.redirect(target);
    res.cookies.delete("rr_oauth_state");
    return res;
  };

  if (error) return redirectWithError("instagram_denied");
  if (!code || !state || !savedState || state !== savedState) {
    return redirectWithError("invalid_state");
  }

  const clientId = process.env.INSTAGRAM_CLIENT_ID;
  const clientSecret = process.env.INSTAGRAM_CLIENT_SECRET;
  const redirectUri = process.env.INSTAGRAM_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    return redirectWithError("not_configured");
  }

  try {
    const tokenRes = await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
        code,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      user_id?: string | number;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectWithError("token_exchange_failed");
    }

    const encrypted = encryptToken(tokenJson.access_token);
    let username = `insta_${String(tokenJson.user_id || "user").slice(0, 8)}`;

    const meRes = await fetch(
      `https://graph.instagram.com/me?fields=username&access_token=${encodeURIComponent(tokenJson.access_token)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (meRes.ok) {
      const meJson = (await meRes.json()) as { username?: string };
      if (meJson.username) username = meJson.username;
    }

    const target = new URL(safeRoomPath, origin);
    target.searchParams.set("oauth", "instagram");
    target.searchParams.set("handle", username);

    const res = NextResponse.redirect(target);
    res.cookies.delete("rr_oauth_state");
    res.cookies.set("rr_ig_token", encrypted, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 2,
    });
    return res;
  } catch {
    return redirectWithError("network_error");
  }
}
