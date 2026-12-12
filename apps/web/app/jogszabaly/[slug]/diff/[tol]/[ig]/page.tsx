import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import DiffNezet from "@/components/DiffNezet";
import Modositok from "@/components/Modositok";
import { evOf, getAllapotokSlug, getJogszabalyok, getSzovegAt } from "@/lib/adat";
import { datumSzoveg } from "@/lib/datum";
import { morzsaJsonLd } from "@/lib/jsonld";
import { modositokKozott } from "@/lib/modositok";
import { OLDAL_URL } from "@/lib/sitemap";
import { valtozasSzamitas } from "@/lib/valtozas";

// A két összevetett állapot commit-SHA-ra pinnelt, a kiszámolt diff tehát soha
// nem változik — örökre cache-elhető. Új módosításhoz új diff-oldal keletkezik.
export const revalidate = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; tol: string; ig: string }>;
}): Promise<Metadata> {
  const { slug, tol, ig } = await params;
  const tetel = (await getJogszabalyok()).find((j) => j.slug === slug);
  if (!tetel) return {};
  const nev = tetel.rovidites ?? tetel.megjeloles;
  return {
    title: `${nev} — mi változott? ${datumSzoveg(ig)}`,
    description: `${nev}: mi változott ${datumSzoveg(tol)} és ${datumSzoveg(ig)} között? A módosítás pontos szövege, bekezdésről bekezdésre, kiemelve.`,
    alternates: { canonical: `/jogszabaly/${slug}/diff/${tol}/${ig}` },
  };
}

export default async function DiffOldal({
  params,
}: {
  params: Promise<{ slug: string; tol: string; ig: string }>;
}) {
  const { slug, tol, ig } = await params;
  const [jogszabalyok, sajat] = await Promise.all([getJogszabalyok(), getAllapotokSlug(slug)]);
  const tetel = jogszabalyok.find((j) => j.slug === slug);
  const tolIdx = sajat.findIndex((a) => a.datum === tol);
  const igIdx = sajat.findIndex((a) => a.datum === ig);
  const regi = sajat[tolIdx];
  const uj = sajat[igIdx];
  if (!tetel || !regi || !uj || tolIdx >= igIdx) notFound();

  const [regiSzoveg, ujSzoveg] = await Promise.all([
    getSzovegAt(regi.sha, slug),
    getSzovegAt(uj.sha, slug),
  ]);
  if (regiSzoveg === null || ujSzoveg === null) notFound();

  const { blokkok, hozzaadott, torolt } = valtozasSzamitas(regiSzoveg, ujSzoveg);

  // A módosítások közötti léptetés: közvetlen szomszédos állapotoknál a közvetlen
  // előző és következő lépésre visz, több állapotot átfogó diffnél a környező
  // állapotokhoz navigál.
  const kozvetlenSzomszed = igIdx === tolIdx + 1;
  const lepesSzam = igIdx - tolIdx;

  const elozoPar = tolIdx >= 1 ? [sajat[tolIdx - 1]!, sajat[tolIdx]!] : null;
  const kovetkezoPar = igIdx + 1 < sajat.length ? [sajat[igIdx]!, sajat[igIdx + 1]!] : null;

  const morzsa = morzsaJsonLd([
    { name: "GitJog", item: OLDAL_URL },
    { name: `${evOf(tetel)}. évi törvények`, item: `${OLDAL_URL}/evek/${evOf(tetel)}` },
    { name: tetel.rovidites ?? tetel.megjeloles, item: `${OLDAL_URL}/jogszabaly/${slug}` },
    {
      name: `Mi változott? ${datumSzoveg(uj.datum)}`,
      item: `${OLDAL_URL}/jogszabaly/${slug}/diff/${tol}/${ig}`,
    },
  ]);

  return (
    <main className="lap">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: morzsa }} />
      <h1>
        {tetel.rovidites ?? tetel.megjeloles} — mi változott? {datumSzoveg(uj.datum)}
      </h1>
      <p className="alcim-sor">
        A {datumSzoveg(regi.datum)} és {datumSzoveg(uj.datum)} között hatályba lépett
        módosítások{kozvetlenSzomszed ? "" : ` (${lepesSzam} módosítási lépés összesítve)`}.{" "}
        {hozzaadott > 0 || torolt > 0 ? (
          <>
            {hozzaadott} sor került be, {torolt} sor került ki.
          </>
        ) : null}
        <Modositok lista={modositokKozott(sajat, regi.datum, uj.datum)} jogszabalyok={jogszabalyok} />
      </p>
      <nav className="eszkozsor" aria-label="Léptetés a módosítások között">
        {elozoPar ? (
          <Link href={`/jogszabaly/${slug}/diff/${elozoPar[0].datum}/${elozoPar[1].datum}`}>
            ← {kozvetlenSzomszed ? "Előző" : "Korábbi"} módosítás ({datumSzoveg(elozoPar[1].datum)})
          </Link>
        ) : null}
        {kovetkezoPar ? (
          <Link href={`/jogszabaly/${slug}/diff/${kovetkezoPar[0].datum}/${kovetkezoPar[1].datum}`}>
            {kozvetlenSzomszed ? "Következő" : "Későbbi"} módosítás ({datumSzoveg(kovetkezoPar[1].datum)}) →
          </Link>
        ) : null}
        <Link href={`/jogszabaly/${slug}/idovonal`}>Időállapotok</Link>
        <Link href={`/jogszabaly/${slug}`}>Hatályos szöveg</Link>
      </nav>
      <DiffNezet blokkok={blokkok} />
    </main>
  );
}
