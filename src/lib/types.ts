import { z } from "zod";

export type SocialPlatform = "instagram" | "tiktok";
export type SyncMode = "oauth_api" | "json_export" | "manual_links" | "demo";
export type RoomPhase =
  | "LOBBY"
  | "SPINNING"
  | "WATCHING"
  | "VOTING"
  | "REVEAL"
  | "PODIUM";

export type PlatformFilter = "mixed" | "instagram" | "tiktok";

export interface SocialConnection {
  platform: SocialPlatform;
  handle: string;
  syncMode: SyncMode;
  repostCount: number;
  lastSyncedAt: string;
}

export interface RepostItem {
  id: string;
  platform: SocialPlatform;
  sourceUrl: string;
  embedOrMediaUrl: string;
  directVideoUrl?: string;
  thumbnailUrl: string;
  creatorHandle: string;
  captionClean: string;
  audioTitle: string;
  durationSec: number;
  accentColor?: string;
  visualEmoji?: string;
  isDemo?: boolean;
}

export interface RoomSettings {
  totalRounds: 5 | 10 | 15;
  voteDurationSec: 10 | 15 | 20 | 30;
  platformFilter: PlatformFilter;
  maxWatchSec: number;
}

export interface PlayerPublicState {
  id: string;
  displayName: string;
  avatarId: string;
  isHost: boolean;
  isReady: boolean;
  isConnected: boolean;
  isBot: boolean;
  isSpectator: boolean;
  score: number;
  connectedPlatforms: SocialPlatform[];
  socialConnections: SocialConnection[];
  repostCount: number;
}

export const REACTION_EMOJIS = ["💀", "😭", "🔥", "🧢", "👀"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface LiveReactionEvent {
  id: string;
  playerId: string;
  playerName: string;
  emoji: ReactionEmoji;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  avatarId: string;
  text: string;
  createdAt: number;
}

export interface VoteRecordPublic {
  voterId: string;
  guessedPlayerId: string;
  responseTimeMs: number;
  pointsAwarded: number;
  isCorrect: boolean;
}

export interface RoundPublicState {
  roundNumber: number;
  totalRounds: number;
  repost: RepostItem;
  startedAt: number;
  watchStartedAt: number | null;
  watchDeadlineAt: number | null;
  votingStartedAt: number | null;
  votingDeadlineAt: number | null;
  revealDeadlineAt: number | null;
  votedPlayerIds: string[];
  /**
   * STRICT ANTI-CHEAT:
   * ownerPlayerId & votes are null until phase === "REVEAL" or "PODIUM".
   */
  ownerPlayerId: string | null;
  votes: VoteRecordPublic[] | null;
  chameleonBonusPlayerId: string | null;
}

export interface PodiumAward {
  title: string;
  subtitle: string;
  playerId: string;
  playerName: string;
  metric: string;
}

export interface RoomClientState {
  code: string;
  phase: RoomPhase;
  settings: RoomSettings;
  players: PlayerPublicState[];
  currentRound: RoundPublicState | null;
  awards: PodiumAward[];
  expiresAt: number;
  serverTime: number;
}

export const AVATAR_OPTIONS = [
  { id: "flame", label: "Rouge", bg: "#E61938", fg: "#FFFFFF" },
  { id: "cherry", label: "Rose vif", bg: "#FF4D88", fg: "#FFFFFF" },
  { id: "dice", label: "Carmin", bg: "#A80E27", fg: "#FFFFFF" },
  { id: "disco", label: "Rose clair", bg: "#FFE0EA", fg: "#E61938" },
  { id: "popcorn", label: "Framboise", bg: "#C2185B", fg: "#FFFFFF" },
  { id: "bolt", label: "Corail", bg: "#F43F5E", fg: "#FFFFFF" },
  { id: "crown", label: "Bordeaux", bg: "#6E0F24", fg: "#FFFFFF" },
  { id: "ghost", label: "Encre", bg: "#1F0A10", fg: "#FFFFFF" },
] as const;

export const RepostItemSchema = z.object({
  id: z.string().min(1).max(160),
  platform: z.enum(["instagram", "tiktok"]),
  sourceUrl: z.string().url().max(2048),
  embedOrMediaUrl: z.string().max(2048),
  directVideoUrl: z.string().max(2048).optional(),
  thumbnailUrl: z.string().max(4096),
  creatorHandle: z.string().min(1).max(120),
  captionClean: z.string().max(500),
  audioTitle: z.string().max(200),
  durationSec: z.number().min(1).max(120),
  accentColor: z.string().max(20).optional(),
  visualEmoji: z.string().max(16).optional(),
  isDemo: z.boolean().optional(),
});

export const RoomSettingsSchema = z.object({
  totalRounds: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  voteDurationSec: z.union([
    z.literal(10),
    z.literal(15),
    z.literal(20),
    z.literal(30),
  ]),
  platformFilter: z.enum(["mixed", "instagram", "tiktok"]),
  maxWatchSec: z.number().int().min(10).max(45).default(30),
});

export const CreateRoomBodySchema = z.object({
  displayName: z.string().trim().min(2).max(24),
  avatarId: z.string().min(1).max(24).default("flame"),
});

export const JoinRoomBodySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z2-9]{6}$/, "Code salon invalide (6 caractères requis)"),
});
