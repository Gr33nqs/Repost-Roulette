import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LogoRR } from "@/components/logos/LogoRR";

export default function ConfidentialitePage() {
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
        <div className="inline-flex items-center gap-2 rounded-full bg-[#FFE0EA] px-3 py-1 text-xs font-extrabold text-[#E61938]">
          <ShieldCheck className="h-4 w-4" />
          Données éphémères &amp; RGPD
        </div>
        <h1 className="font-display text-2xl font-extrabold text-[#1F0A10]">
          Politique de Confidentialité
        </h1>
        <p>
          <strong>1. Données collectées :</strong> Votre pseudo choisi pour la
          partie, l&apos;avatar sélectionné, et uniquement les liens/métadonnées des
          republications Instagram ou TikTok que vous choisissez d&apos;importer
          pour jouer.
        </p>
        <p>
          <strong>2. Parsing local des archives JSON :</strong> Lorsque vous
          importez votre export officiel Instagram ou TikTok (`.json`), le
          fichier complet est lu <strong>exclusivement dans votre navigateur</strong>.
          Seules les URLs de republications sélectionnées sont transmises au
          salon.
        </p>
        <p>
          <strong>3. Durée de conservation (TTL 2 heures) :</strong> Toutes les
          données d&apos;un salon (joueurs, republications importées, votes et
          scores) sont automatiquement purgées après 2 heures d&apos;inactivité,
          ou immédiatement via le bouton &laquo;&nbsp;Déconnecter mes comptes &amp;
          effacer mes données&nbsp;&raquo;.
        </p>
      </article>
    </main>
  );
}
