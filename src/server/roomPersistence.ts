import { lt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { rooms } from "../db/schema";
import type { InternalRoom } from "./gameEngine";

/**
 * Persists room snapshots asynchronously to Neon Serverless Postgres when DATABASE_URL is configured.
 * When DATABASE_URL is absent, all methods safely no-op (local in-memory mode).
 */
export async function persistRoomSnapshot(room: InternalRoom): Promise<void> {
  const db = getDb();
  if (!db) return;

  const host =
    Array.from(room.players.values()).find((p) => p.isHost) ??
    Array.from(room.players.values())[0];
  if (!host) return;

  try {
    await db
      .insert(rooms)
      .values({
        code: room.code,
        hostUserId: host.id,
        status: room.phase,
        settingsJson: room.settings,
        currentRound: room.currentRound?.roundNumber ?? 0,
        expiresAt: new Date(room.expiresAt),
      })
      .onConflictDoUpdate({
        target: rooms.code,
        set: {
          hostUserId: host.id,
          status: room.phase,
          settingsJson: room.settings,
          currentRound: room.currentRound?.roundNumber ?? 0,
          expiresAt: new Date(room.expiresAt),
        },
      });
  } catch {
    // Non-blocking: keep authoritative WebSocket game state running smoothly even if DB blips
  }
}

export async function purgeExpiredRoomsInDb(): Promise<void> {
  const db = getDb();
  if (!db) return;
  try {
    await db.delete(rooms).where(lt(rooms.expiresAt, new Date()));
  } catch {
    // Ignore transient DB errors during periodic TTL cleanup
  }
}

export async function checkDbHealth(): Promise<"connected" | "memory-only" | "error"> {
  const db = getDb();
  if (!db) return "memory-only";
  try {
    await db.execute(sql`SELECT 1`);
    return "connected";
  } catch {
    return "error";
  }
}
