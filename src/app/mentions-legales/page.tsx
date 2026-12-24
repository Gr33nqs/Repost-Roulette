import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoRR } from "@/components/logos/LogoRR";

export default function MentionsLegalesPage() {
  return (
    <main className="mx-auto min-h-dvh max-w-xl bg-[#FFF7F9] px-5 py-8 text-[#1F0A10]">
      <div className="mb-6 flex items-center justify-between">
        <LogoRR size="sm" withWordmark />
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#FFE0EA] bg-white px-3 text-xs font-bold text-[#E61938]"
        >
          <ArrowLeft className="h-4 w-4" />
          Accueil
        </Link>
      </div>

      <article className="space-y-4 rounded-[28px] border-2 border-[#FFE0EA] bg-white p-6 text-sm leading-relaxed text-[#7A5260]">
        <h1 className="font-display text-2xl font-extrabold text-[#1F0A10]">
          Mentions Légales
        </h1>
        <p>
          <strong>Éditeur du service :</strong> Repost Roulette (application web
          ludique en salon).{" "}
          <span className="text-[#E61938]">
            [À COMPLÉTER PAR L&apos;ÉDITEUR : Nom / Raison sociale, adresse, email de contact]
          </span>
        </p>
        <p>
          <strong>Hébergement :</strong> Application web et base de données
          évolutives déployables sur infrastructure cloud conforme (ex. Vercel /
          Neon Serverless Postgres).
        </p>
        <p>
          <strong>Indépendance vis-à-vis des plateformes :</strong> Repost
          Roulette n&apos;est ni affilié, ni sponsorisé, ni approuvé par Meta
          Platforms, Inc. (Instagram) ou ByteDance Ltd. (TikTok).
        </p>
      </article>
    </main>
  );
}
