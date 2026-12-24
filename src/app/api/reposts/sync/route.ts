import { NextResponse } from "next/server";
import { z } from "zod";
import { syncSocialReposts } from "@/lib/socialIngestion";
import { RepostItemSchema } from "@/lib/types";

const SyncBodySchema = z.object({
  platform: z.enum(["instagram", "tiktok"]),
  handle: z.string().trim().min(1).max(60),
  syncMode: z.enum(["oauth_api", "json_export", "manual_links", "demo"]),
  items: z.array(RepostItemSchema).max(40).optional(),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = SyncBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Données de synchronisation invalides." },
        { status: 400 }
      );
    }

    const result = await syncSocialReposts(parsed.data);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la synchronisation des republications." },
      { status: 500 }
    );
  }
}
