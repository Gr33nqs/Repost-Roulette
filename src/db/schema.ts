import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const socialConnections = pgTable("social_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  platform: text("platform").notNull(), // 'instagram' | 'tiktok'
  handle: text("handle").notNull(),
  encryptedAccessToken: text("encrypted_access_token"),
  syncMode: text("sync_mode").notNull(), // 'oauth_api' | 'json_export' | 'manual_links' | 'demo'
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }).defaultNow().notNull(),
});

export const repostItems = pgTable(
  "repost_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    platform: text("platform").notNull(), // 'instagram' | 'tiktok'
    sourceUrl: text("source_url").notNull(),
    embedOrMediaUrl: text("embed_or_media_url").notNull(),
    thumbnailUrl: text("thumbnail_url").notNull(),
    captionClean: text("caption_clean").notNull(),
    durationSec: integer("duration_sec").default(15).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("repost_items_expires_idx").on(table.expiresAt)]
);

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    hostUserId: uuid("host_user_id").notNull(),
    status: text("status").default("LOBBY").notNull(),
    settingsJson: jsonb("settings_json").notNull(),
    currentRound: integer("current_round").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("rooms_code_idx").on(table.code)]
);

export const roomPlayers = pgTable("room_players", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id")
    .references(() => rooms.id, { onDelete: "cascade" })
    .notNull(),
  userId: uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull(),
  score: integer("score").default(0).notNull(),
  isReady: boolean("is_ready").default(false).notNull(),
  isConnected: boolean("is_connected").default(true).notNull(),
});

export const rounds = pgTable("rounds", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id")
    .references(() => rooms.id, { onDelete: "cascade" })
    .notNull(),
  roundNumber: integer("round_number").notNull(),
  repostItemId: uuid("repost_item_id")
    .references(() => repostItems.id, { onDelete: "cascade" })
    .notNull(),
  ownerUserId: uuid("owner_user_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).defaultNow().notNull(),
  votingStartedAt: timestamp("voting_started_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const votes = pgTable("votes", {
  id: uuid("id").defaultRandom().primaryKey(),
  roundId: uuid("round_id")
    .references(() => rounds.id, { onDelete: "cascade" })
    .notNull(),
  voterUserId: uuid("voter_user_id").notNull(),
  guessedUserId: uuid("guessed_user_id").notNull(),
  responseTimeMs: integer("response_time_ms").notNull(),
});
