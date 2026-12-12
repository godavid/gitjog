// §-jegyzék: a jogszabály hatályos szövegének horgonyos szakaszai, mindegyik a
// saját történetére mutat. Ahol a § nem heading, ott nincs §-szintű horgony:
// az ilyen jogszabálynak nincs jegyzéke (404).

import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { szakaszokraBont, type Szakasz } from "@gitjog/szoveg";
import { getJogszabalyok, getSzoveg, type JogszabalyTetel } from "@/lib/adat";
import stilus from "./szakasz.module.css";

export const revalidate = 21600;

interface Props {
  params: Promise<{ slug: string }>;
}

interface Jegyzek {
  tetel: JogszabalyTetel;
  szakaszok: Szakasz[];
}

const jegyzekBetolt = cache(async (slug: string): Promise<Jegyzek> => {
  const [jogszabalyok, md] = await Promise.all([getJogszabalyok(), getSzoveg(slug)]);
  const tetel = jogszabalyok.find((j) => j.slug === slug);
  const szakaszok = szakaszokraBont(md ?? "").filter((s) => s.horgony !== "");
  if (!tetel || szakaszok.length === 0) notFound();
  return { tetel, szakaszok };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { tetel, szakaszok } = await jegyzekBetolt(slug);
  const nev = tetel.rovidites ?? tetel.megjeloles;
  return {
    title: `${nev} — §-ok története (${szakaszok.length} szakasz)`,
    description: `${nev}: a hatályos szöveg ${szakaszok.length} szakasza; mindegyiknél megnézhető, mi változott benne időállapotról időállapotra.`,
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
        {tetel.megjeloles} {tetel.cim} · a hatályos szöveg {szakaszok.length} szakasza. Válassz
        egyet: mi változott benne, időállapotról időállapotra.
      </p>
      <nav className="eszkozsor" aria-label="A jogszabály nézetei">
        <Link href={`/jogszabaly/${slug}`}>Hatályos szöveg</Link>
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
