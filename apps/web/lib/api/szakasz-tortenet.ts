// `szakasz-tortenet`: egy § minden változása időállapotról időállapotra, egy
// hívásban — a teljes törvény diffjeinek végigkattintása helyett. A párosítás
// kulcsa a horgony, a lépés szókészlete és a blokkok számítása a `szakaszDiff`-é.

import { unstable_cache } from "next/cache";
import {
  szakaszKeres,
  szakaszokraBont,
  valtozasSzamitas,
  type Blokk,
  type Szakasz,
  type SzakaszValtozasTipus,
} from "@gitjog/szoveg";
import { CACHE_VERZIO, getAllapotokSlug, getSzovegAt, type Allapot } from "@/lib/adat";
import { ablakValaszt, lepesekOsszeallit, tortenetLimit } from "@/lib/szakasz-tortenet";
import {
  ApiHiba,
  diffUrl,
  jogszabalyMeta,
  jogszabalyUrl,
  jogszabalyVagy404,
  korlatozottParhuzam,
  MEGJEGYZES,
  type JogszabalyMeta,
} from "./kozos";

export interface SzakaszTortenetParam {
  slug: string;
  horgony?: string;
  paragrafus?: string;
  /** csak az ennél a napnál korábbi időállapotok (lapozás visszafelé) */
  elott?: string;
  limit?: number;
}

export interface SzakaszTortenetLepes {
  /** az időállapot napja, amelyben a változás megjelent */
  datum: string;
  elozo_datum: string | null;
  sha: string;
  tipus: SzakaszValtozasTipus;
  regi: string | null;
  uj: string | null;
  /** csak `modosult`-nál: sorszintű blokkok */
  blokkok?: Blokk[];
  /** a teljes jogszabály diffje a két időállapot között; `null` az első időállapotnál */
  diff_url: string | null;
  /** a módosító jogszabályok, ha az időállapot-bejegyzés tartalmazza */
  modositok?: string[];
}

export interface SzakaszTortenetValasz extends JogszabalyMeta {
  horgony: string;
  szakasz_cim: string;
  /** legfrissebb elöl */
  lepesek: SzakaszTortenetLepes[];
  /** a régebbi változásokhoz ezt add `elott`-ként; `null`, ha nincs régebbi időállapot */
  kovetkezo_elott: string | null;
  megjegyzes: string;
}

interface Kivagas {
  cim: string;
  szoveg: string;
}

/** ennyi forrásszöveg jön egyszerre a raw GitHubról (429 ellen) */
const PARHUZAM = 4;

async function szakaszokAt(sha: string, slug: string): Promise<Szakasz[]> {
  const md = await getSzovegAt(sha, slug);
  if (md === null) throw new ApiHiba(404, `Hiányzó szöveg: ${slug} @ ${sha}`);
  return szakaszokraBont(md);
}

// A forrásszöveg akár 2,3 MB, ami nem fér a Next adat-cache-ébe; a kivágott §
// viszont pár KB, és a SHA miatt soha nem változik — ezt tartjuk el örökre.
const szakaszKivag = unstable_cache(
  async (sha: string, slug: string, horgony: string): Promise<Kivagas | null> => {
    const sz = (await szakaszokAt(sha, slug)).find((s) => s.horgony === horgony);
    return sz ? { cim: sz.cim, szoveg: sz.szoveg } : null;
  },
  ["szakasz-tortenet", CACHE_VERZIO],
  { revalidate: false },
);

const horgonyFelold = unstable_cache(
  async (sha: string, slug: string, paragrafus: string): Promise<string | null> =>
    szakaszKeres(await szakaszokAt(sha, slug), paragrafus)?.horgony || null,
  ["szakasz-tortenet-horgony", CACHE_VERZIO],
  { revalidate: false },
);

export async function szakaszTortenetApi(p: SzakaszTortenetParam): Promise<SzakaszTortenetValasz> {
  if (!p.horgony && !p.paragrafus)
    throw new ApiHiba(400, "Add meg a `horgony` vagy a `paragrafus` paramétert", "horgony");

  const tetel = await jogszabalyVagy404(p.slug);
  const allapotok = await getAllapotokSlug(p.slug);
  const { vizsgalt, alap, kovetkezoElott } = ablakValaszt(allapotok, tortenetLimit(p.limit), p.elott);
  if (vizsgalt.length === 0) {
    throw new ApiHiba(
      404,
      p.elott && allapotok.length > 0
        ? `${p.elott} előtt nincs időállapot (az első: ${allapotok[0]!.datum})`
        : "A jogszabálynak nincs időállapota",
      p.elott ? "elott" : "slug",
    );
  }
  const sor = alap ? [alap, ...vizsgalt] : vizsgalt; // legrégebbi elöl

  // § száma → horgony: a legfrissebb olyan vizsgált időállapotból, amelyben megvan
  let horgony = p.horgony;
  for (let i = sor.length - 1; !horgony && i >= 0; i--) {
    horgony = (await horgonyFelold(sor[i]!.sha, p.slug, p.paragrafus!)) ?? undefined;
  }
  const nincs = () =>
    new ApiHiba(
      404,
      `Nincs ${p.horgony ? `horgony „${p.horgony}”` : p.paragrafus} a(z) ${tetel.megjeloles} ` +
        `${sor[0]!.datum} és ${sor.at(-1)!.datum} közötti időállapotaiban`,
      p.horgony ? "horgony" : "paragrafus",
    );
  if (!horgony) throw nincs();
  const h = horgony;

  const kivagasok = await korlatozottParhuzam(sor, PARHUZAM, (a) => szakaszKivag(a.sha, p.slug, h));
  const cim = kivagasok.findLast((k) => k !== null)?.cim;
  if (cim === undefined) throw nincs();

  const allapotTerkep = new Map(sor.map((a) => [a.datum, a]));
  const lepesek = lepesekOsszeallit(
    sor.map((a, i) => ({ datum: a.datum, szoveg: kivagasok[i]?.szoveg ?? null })),
    alap !== null,
  ).map((l): SzakaszTortenetLepes => {
    const a = allapotTerkep.get(l.datum)!;
    // a `modositok` mezőt egy párhuzamos fejlesztés adja az időállapot-bejegyzéshez
    const modositok = (a as Allapot & { modositok?: string[] }).modositok;
    return {
      ...l,
      sha: a.sha,
      ...(l.tipus === "modosult" ? { blokkok: valtozasSzamitas(l.regi!, l.uj!).blokkok } : {}),
      diff_url: l.elozo_datum ? diffUrl(p.slug, l.elozo_datum, l.datum) : null,
      ...(modositok ? { modositok } : {}),
    };
  });

  return {
    ...jogszabalyMeta(tetel),
    url: jogszabalyUrl(p.slug, h),
    horgony: h,
    szakasz_cim: cim,
    lepesek,
    kovetkezo_elott: kovetkezoElott,
    megjegyzes: MEGJEGYZES,
  };
}
