import type { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const upperCode = (code || "").toUpperCase();

  return {
    title: `Salon ${upperCode} — Repost Roulette`,
    description: `Rejoins le salon ${upperCode} sur Repost Roulette et devine qui a republié quoi sur Instagram & TikTok.`,
    openGraph: {
      title: `Salon ${upperCode} — Repost Roulette`,
      description: `Rejoins la partie avec le code ${upperCode}.`,
      type: "website",
    },
    twitter: {
      card: "summary",
      title: `Salon ${upperCode} — Repost Roulette`,
      description: `Rejoins la partie avec le code ${upperCode}.`,
    },
  };
}

export default function RoomLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
