import { NextResponse } from "next/server";
import { CreateRoomBodySchema } from "@/lib/types";
import { getRoomManager } from "@/server/gameEngine";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = CreateRoomBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Pseudo invalide (2 à 24 caractères)." },
        { status: 400 }
      );
    }

    const manager = getRoomManager();
    const { room, hostPlayer } = manager.createRoom(
      parsed.data.displayName,
      parsed.data.avatarId
    );

    const response = NextResponse.json(
      {
        code: room.code,
        playerId: hostPlayer.id,
        sessionToken: hostPlayer.sessionToken,
      },
      { status: 201 }
    );

    response.cookies.set(`rr_session_${room.code}`, hostPlayer.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 2,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la création du salon." },
      { status: 500 }
    );
  }
}
