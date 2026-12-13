// §-jegyzék: a jogszabály utolsó ismert szövegének horgonyos szakaszai, mindegyik a
// saját történetére mutat. Ahol a § nem heading, ott nincs §-szintű horgony:
// az ilyen jogszabálynak nincs jegyzéke (404).

import { cache } from "react";
import type { Metadata } from "next";
import { unstable_cache } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { szakaszokraBont, type Szakasz } from "@gitjog/szoveg";
import { ADAT_TAG, CACHE_VERZIO, getJogszabalyok, getSzoveg, type JogszabalyTetel } from "@/lib/adat";
import stilus from "./szakasz.module.css";

export const revalidate = 21600;

interface Props {
  params: Promise<{ slug: string }>;
}

interface Jegyzek {
  tetel: JogszabalyTetel;
  szakaszok: Pick<Szakasz, "horgony" | "cim">[];
}

// Csak a jegyzék kerüljön a gyorsítótárba, a teljes szöveg több MB is lehet.
const szakaszJegyzek = unstable_cache(
  async (slug: string) => szakaszokraBont((await getSzoveg(slug)) ?? "")
    .filter((s) => s.horgony !== "")
    .map(({ horgony, cim }) => ({ horgony, cim })),
  ["szakasz-jegyzek", CACHE_VERZIO],
  { revalidate, tags: [ADAT_TAG] },
);

const jegyzekBetolt = cache(async (slug: string): Promise<Jegyzek> => {
  const jogszabalyok = await getJogszabalyok();
  const tetel = jogszabalyok.find((j) => j.slug === slug);
  if (!tetel) notFound();
  const szakaszok = await szakaszJegyzek(slug);
  if (szakaszok.length === 0) notFound();
  return { tetel, szakaszok };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { tetel, szakaszok } = await jegyzekBetolt(slug);
  const nev = tetel.rovidites ?? tetel.megjeloles;
  return {
    title: `${nev} — §-ok története (${szakaszok.length} szakasz)`,
    description: `${nev}: az utolsó ismert szöveg ${szakaszok.length} szakasza. Mindegyiknél megnézhető, mi változott benne időállapotról időállapotra.`,
    alternates: { canonical: `/jogszabaly/${slug}/szakasz` },
  };
}

export default async function SzakaszJegyzekOldal({ params }: Props) {
  const { slug } = await params;
  const { tetel, szakaszok } = await jegyzekBetolt(slug);

  return (
    <main className="lap lap-szukebb">
      <h1>{tetel.rovidites ?? tetel.megjeloles} — §-ok története</h1>
      <p className="alcim-sor">
        {tetel.megjeloles} {tetel.cim} · az utolsó ismert szöveg {szakaszok.length} szakasza. Válassz
        egyet: mi változott benne, időállapotról időállapotra.
      </p>
      <nav className="eszkozsor" aria-label="A jogszabály nézetei">
        <Link href={`/jogszabaly/${slug}`}>{tetel.reteg === "lezart" ? "Utolsó ismert szöveg" : "Hatályos szöveg"}</Link>
        <Link href={`/jogszabaly/${slug}/idovonal`}>Összes időállapot</Link>
      </nav>
      <ul className={stilus.jegyzek}>
        {szakaszok.map((s) => (
          <li key={s.horgony}>
            {/* nagy törvényben több ezer sor: előtöltés nélkül */}
            <Link href={`/jogszabaly/${slug}/szakasz/${s.horgony}`} prefetch={false}>
              {s.cim}
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
