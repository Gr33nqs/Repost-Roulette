import { NextResponse } from "next/server";
import { getRoomManager } from "@/server/gameEngine";
import { checkDbHealth } from "@/server/roomPersistence";

export const dynamic = "force-dynamic";

export async function GET() {
  const manager = getRoomManager();
  const db = await checkDbHealth();

  return NextResponse.json({
    status: "ok",
    uptimeSec: Math.floor(process.uptime()),
    db,
    activeRooms: manager.getActiveRoomCount(),
  });
}
