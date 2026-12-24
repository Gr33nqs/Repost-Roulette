import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveSocialMediaItem } from "@/lib/mediaResolver";
import type { RepostItem } from "@/lib/types";

const ResolveBodySchema = z.object({
  urls: z.array(z.string().trim().min(1).max(600)).min(1).max(30),
});

const CONCURRENCY = 5;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ResolveBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Fournis entre 1 et 30 liens Instagram ou TikTok valides." },
        { status: 400 }
      );
    }

    const uniqueUrls = Array.from(new Set(parsed.data.urls));
    const items: RepostItem[] = [];
    const failed: { url: string; reason: string }[] = [];

    for (let i = 0; i < uniqueUrls.length; i += CONCURRENCY) {
      const batch = uniqueUrls.slice(i, i + CONCURRENCY);
      const results = await Promise.allSettled(
        batch.map((url) => resolveSocialMediaItem(url))
      );

      results.forEach((result, idx) => {
        if (result.status === "fulfilled") {
          items.push(result.value);
        } else {
          failed.push({
            url: batch[idx],
            reason:
              result.reason instanceof Error
                ? result.reason.message
                : "Lien impossible à résoudre.",
          });
        }
      });
    }

    return NextResponse.json({ items, failed });
  } catch {
    return NextResponse.json(
      { error: "Erreur lors de la résolution des liens." },
      { status: 500 }
    );
  }
}
