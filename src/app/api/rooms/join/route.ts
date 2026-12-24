import { NextResponse } from "next/server";
import { checkRateLimit } from "@/lib/rateLimit";
import { JoinRoomBodySchema } from "@/lib/types";
import { getRoomManager } from "@/server/gameEngine";

export async function POST(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "local";
  const limit = checkRateLimit(`join:${ip}`, 25, 60_000);

  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Trop de tentatives. Réessayez dans ${limit.retryAfterSec}s.`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await request.json();
    const parsed = JoinRoomBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Code salon invalide." },
        { status: 400 }
      );
    }

    const manager = getRoomManager();
    const room = manager.getRoom(parsed.data.code);
    if (!room) {
      return NextResponse.json(
        { error: "Aucun salon actif avec ce code." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      code: room.code,
      playerCount: room.players.size,
      phase: room.phase,
      asSpectator: room.phase !== "LOBBY",
    });
  } catch {
    return NextResponse.json(
      { error: "Requête invalide." },
      { status: 400 }
    );
  }
}
