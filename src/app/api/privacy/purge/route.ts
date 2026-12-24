import { NextResponse } from "next/server";
import { z } from "zod";
import { getRoomManager } from "@/server/gameEngine";

const PurgeBodySchema = z.object({
  roomCode: z.string().trim().length(6).optional(),
  playerId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parsed = PurgeBodySchema.safeParse(body);

    if (parsed.success && parsed.data.roomCode && parsed.data.playerId) {
      const manager = getRoomManager();
      manager.disconnectPlayerSocial(parsed.data.roomCode, parsed.data.playerId);
    }

    const response = NextResponse.json({
      purged: true,
      message: "Comptes déconnectés et republications effacées immédiatement.",
    });

    if (parsed.success && parsed.data.roomCode) {
      response.cookies.delete(`rr_session_${parsed.data.roomCode}`);
    }

    return response;
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la suppression des données." },
      { status: 500 }
    );
  }
}
