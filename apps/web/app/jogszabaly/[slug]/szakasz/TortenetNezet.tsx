// Egy § történetének közös betöltése és megjelenítése a legfrissebb ablak
// ([horgony]/page.tsx) és a régebbi ablakok ([horgony]/elott/[datum]/page.tsx)
// oldalához. Szerver-komponens: a diff-szöveg benne van a kiszolgált HTML-ben.

import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import DiffNezet from "@/components/DiffNezet";
import { ApiHiba } from "@/lib/api/kozos";
import { REST } from "@/lib/api/semak";
import {
  szakaszTortenetApi,
  type SzakaszTortenetLepes,
  type SzakaszTortenetValasz,
} from "@/lib/api/szakasz-tortenet";
import { datumSzoveg } from "@/lib/datum";
import type { Blokk } from "@/lib/valtozas";
import stilus from "./szakasz.module.css";

interface Props {
  slug: string;
  horgony: string;
  /** régebbi ablak: csak az ennél a napnál korábbi időállapotok */
  elott?: string;
}

// az útvonal-paraméterekre ugyanaz a szabály, mint a REST-végpont paramétereire
const UTVONAL_SEMA = REST.szakasz_tortenet.pick({ horgony: true, elott: true });

/** érvénytelen horgony vagy dátum, ismeretlen jogszabály vagy § → 404; a metaadat és az oldal egyszer tölti be */
export const tortenetBetolt = cache(
  async (slug: string, horgony: string, elott?: string): Promise<SzakaszTortenetValasz> => {
    if (!UTVONAL_SEMA.safeParse({ horgony, elott }).success) notFound();
    try {
      return await szakaszTortenetApi({ slug, horgony, elott });
    } catch (e) {
      // csak a végleges hiány 404; az átmeneti forráshiba 500 marad, hogy a kereső visszajöjjön
      if (e instanceof ApiHiba && e.status === 404) notFound();
      throw e;
    }
  },
);

function utvonal({ slug, horgony, elott }: Props): string {
  return `/jogszabaly/${slug}/szakasz/${horgony}${elott ? `/elott/${elott}` : ""}`;
}

export async function tortenetMetadata(p: Props): Promise<Metadata> {
  const t = await tortenetBetolt(p.slug, p.horgony, p.elott);
  const nev = t.rovidites ?? t.megjeloles;
  const idoszak = p.elott ? ` ${datumSzoveg(p.elott)} előtt` : "";
  return {
    title: `${nev} ${t.szakasz_cim} — mi változott?${idoszak}`,
    description:
      `${nev} ${t.szakasz_cim}: a § minden változása${idoszak}, időállapotról időállapotra, ` +
      "a módosítás pontos szövegével.",
    alternates: { canonical: utvonal(p) },
  };
}

function lepesCimke(l: SzakaszTortenetLepes): string {
  if (l.tipus === "modosult") return "módosult";
  if (l.tipus === "torolt") return "kikerült a szövegből";
  return l.elozo_datum ? "új §" : "hatálybalépés";
}

function lepesBlokkok(l: SzakaszTortenetLepes): Blokk[] {
  if (l.blokkok) return l.blokkok;
  return l.tipus === "uj"
    ? [{ tipus: "uj", sorok: l.uj!.split("\n") }]
    : [{ tipus: "torolt", sorok: l.regi!.split("\n") }];
}

export default async function TortenetNezet(p: Props) {
  const { slug, horgony, elott } = p;
  const t = await tortenetBetolt(slug, horgony, elott);
  const nev = t.rovidites ?? t.megjeloles;
  // A közben beiktatott, majd törölt § horgonyát sem a régebbi ablak
  // határán, sem a legutolsó szövegben nem biztos, hogy meg lehet találni.
  const kozbenTorolt = !elott && t.lepesek[0]?.tipus === "torolt" && t.lepesek.at(-1)?.tipus === "uj";

  return (
    <main className="lap lap-szukebb">
      <h1>
        {nev} {t.szakasz_cim} — mi változott?
      </h1>
      <p className="alcim-sor">
        {t.megjeloles} {t.cim} · a § változásai időállapotról időállapotra
        {elott ? `, ${datumSzoveg(elott)} előtt` : ""}, a legfrissebb elöl. A történet a horgonyt
        követi. Ha a § számozása vagy címe változott, a korábbi szövegét az{" "}
        <Link href={`/jogszabaly/${slug}/idovonal`}>idővonalon</Link> keresd.
      </p>
      <nav className="eszkozsor" aria-label="A § és a jogszabály nézetei">
        {elott ? <Link href={utvonal({ slug, horgony })}>← Legfrissebb változások</Link> : null}
        <a href={`/jogszabaly/${slug}#${horgony}`}>{t.hatalyos ? "Hatályos szöveg" : "Utolsó ismert szöveg"}</a>
        <Link href={`/jogszabaly/${slug}/idovonal`}>Összes időállapot</Link>
        <a
          href={`/api/v1/szakasz-tortenet?slug=${slug}&horgony=${horgony}${elott ? `&elott=${elott}` : ""}`}
        >
          API (JSON)
        </a>
      </nav>
      {t.lepesek.length === 0 ? (
        <p className="halk">
          A vizsgált időállapotokban a § szövege nem változott, vagy a § nem szerepelt bennük.
        </p>
      ) : (
        <ol className="idovonal">
          {t.lepesek.map((l) => (
            <li key={l.datum}>
              <span className="datum">{datumSzoveg(l.datum)}</span>
              <span className={stilus.tipus}>{lepesCimke(l)}</span>
              <span className="muvelet">
                {l.elozo_datum ? (
                  <Link href={`/jogszabaly/${slug}/diff/${l.elozo_datum}/${l.datum}`}>
                    a teljes jogszabály: mi változott?
                  </Link>
                ) : null}
                {l.modositok?.length ? <span>a törvényt ezen a napon módosította: {l.modositok.join(", ")}</span> : null}
              </span>
              <DiffNezet blokkok={lepesBlokkok(l)} />
            </li>
          ))}
        </ol>
      )}
      {t.kovetkezo_elott && !kozbenTorolt ? (
        <p className={stilus.lapozo}>
          <Link href={utvonal({ slug, horgony, elott: t.kovetkezo_elott })}>
            Korábbi változások ({datumSzoveg(t.kovetkezo_elott)} előtt) →
          </Link>
        </p>
      ) : null}
    </main>
  );
}
