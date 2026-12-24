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

  if (error) return redirectWithError("tiktok_denied");
  if (!code || !state || !savedState || state !== savedState) {
    return redirectWithError("invalid_state");
  }

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  const redirectUri = process.env.TIKTOK_REDIRECT_URI;
  if (!clientKey || !clientSecret || !redirectUri) {
    return redirectWithError("not_configured");
  }

  try {
    const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: clientKey,
        client_secret: clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const tokenJson = (await tokenRes.json()) as {
      access_token?: string;
      open_id?: string;
    };
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectWithError("token_exchange_failed");
    }

    const encrypted = encryptToken(tokenJson.access_token);
    let username = `tiktok_${(tokenJson.open_id || "user").slice(0, 8)}`;

    const userRes = await fetch(
      "https://open.tiktokapis.com/v2/user/info/?fields=username,display_name",
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (userRes.ok) {
      const userJson = (await userRes.json()) as {
        data?: { user?: { username?: string; display_name?: string } };
      };
      username =
        userJson.data?.user?.username ||
        userJson.data?.user?.display_name ||
        username;
    }

    const target = new URL(safeRoomPath, origin);
    target.searchParams.set("oauth", "tiktok");
    target.searchParams.set("handle", username);

    const res = NextResponse.redirect(target);
    res.cookies.delete("rr_oauth_state");
    res.cookies.set("rr_tt_token", encrypted, {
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
