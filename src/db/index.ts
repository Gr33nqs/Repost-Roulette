import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;

/**
 * Returns a Drizzle instance backed by Neon Serverless Postgres when DATABASE_URL is configured.
 * Returns null in local memory-only mode so the app runs out-of-the-box without external DB setup.
 */
export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) return null;

  if (!cachedDb) {
    const pool = new Pool({
      connectionString: url,
      ssl: url.includes("neon.tech") ? { rejectUnauthorized: true } : undefined,
      max: 10,
    });
    cachedDb = drizzle(pool, { schema });
  }

  return cachedDb;
}
