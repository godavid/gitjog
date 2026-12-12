// `szakasz-tortenet`: egy § minden változása időállapotról időállapotra, egy
// hívásban — a teljes törvény diffjeinek végigkattintása helyett. A párosítás
// kulcsa a horgony, a lépés szókészlete és a blokkok számítása a `szakaszDiff`-é.

import { unstable_cache } from "next/cache";
import {
  paragrafusKivag,
  szakaszKeres,
  szakaszokraBont,
  valtozasSzamitas,
  type Blokk,
  type SzakaszValtozasTipus,
} from "@gitjog/szoveg";
import { CACHE_VERZIO, getAllapotokSlug, getSzovegAt } from "@/lib/adat";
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
  /** Címsor nélküli § esetén ezzel lapozz tovább a befoglaló horgony helyett. */
  paragrafus?: string;
  szakasz_cim: string;
  /** legfrissebb elöl */
  lepesek: SzakaszTortenetLepes[];
  /** a régebbi változásokhoz ezt add `elott`-ként; `null`, ha nincs régebbi időállapot */
  kovetkezo_elott: string | null;
  megjegyzes: string;
}

interface Kivagas {
  horgony: string;
  paragrafus?: string;
  cim: string;
  szoveg: string;
}

/** ennyi forrásszöveg jön egyszerre a raw GitHubról (429 ellen) */
const PARHUZAM = 4;

// Egyetlen címsor alatt akár a teljes melléklet is állhat. A nagy kivágást
// a gyorsítótár megkerülésével, csonkítás nélkül adjuk vissza.
class NagyKivagas extends Error {
  constructor(readonly kivagas: Kivagas) {
    super("A szakasz túl nagy a gyorsítótárhoz");
  }
}

const szakaszKivag = unstable_cache(
  async (sha: string, slug: string, horgony?: string, paragrafus?: string): Promise<Kivagas | null> => {
    const md = await getSzovegAt(sha, slug);
    if (md === null) throw new ApiHiba(404, `Hiányzó szöveg: ${slug} @ ${sha}`);
    const szakaszok = szakaszokraBont(md, "\n");
    const sz = horgony
      ? szakaszok.find((s) => s.horgony === horgony)
      : szakaszKeres(szakaszok, paragrafus!);
    // Ha több § tartozik egy alcímhez, csak a kért § szövegét hasonlítjuk össze.
    const kivagas = sz
      ? { horgony: sz.horgony, cim: sz.cim, szoveg: sz.szoveg }
      : !horgony && paragrafus ? paragrafusKivag(md, paragrafus) : null;
    if (!kivagas) return null;
    if (Buffer.byteLength(JSON.stringify(kivagas)) > 512 * 1024) throw new NagyKivagas(kivagas);
    return kivagas;
  },
  ["szakasz-tortenet", CACHE_VERZIO],
  { revalidate: false },
);

export async function szakaszTortenetApi(p: SzakaszTortenetParam): Promise<SzakaszTortenetValasz> {
  if (!p.horgony && !p.paragrafus)
    throw new ApiHiba(400, "Add meg a `horgony` vagy a `paragrafus` paramétert", "horgony");
  const szam = p.paragrafus?.trim().match(/^(\d{1,5}(?::\d{1,5})?(?:\/[a-z])?)\.?\s*§?$/i)?.[1];
  if (!p.horgony && !szam) throw new ApiHiba(400, "Érvénytelen §-szám", "paragrafus");
  const paragrafus = !p.horgony && szam ? `${szam.toUpperCase()}. §` : undefined;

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

  const kivag = async ({ sha }: { sha: string }) => {
    try {
      return await szakaszKivag(sha, p.slug, p.horgony, paragrafus);
    } catch (e) {
      if (e instanceof NagyKivagas) return e.kivagas;
      throw e;
    }
  };
  const kivagasok = await korlatozottParhuzam(sor, PARHUZAM, kivag);
  // A § eltűnhet, majd azonos horgonyon visszatérhet. Ilyenkor a köztes
  // üres ablakon is tovább lehet lapozni, ha a legutolsó szövegből ismerjük.
  const cel = kivagasok.findLast((k) => k !== null) ??
    (p.elott ? await kivag(allapotok.at(-1)!) : null);
  if (!cel) {
    throw new ApiHiba(
      404,
      `Nincs ${p.horgony ? `horgony „${p.horgony}”` : p.paragrafus} a(z) ${tetel.megjeloles} ` +
        `${sor[0]!.datum} és ${sor.at(-1)!.datum} közötti időállapotaiban`,
      p.horgony ? "horgony" : "paragrafus",
    );
  }

  const allapotTerkep = new Map(sor.map((a) => [a.datum, a]));
  const lepesek = lepesekOsszeallit(
    sor.map((a, i) => {
      const k = kivagasok[i];
      const azonos = cel.paragrafus ? k?.paragrafus === cel.paragrafus : k?.horgony === cel.horgony;
      return { datum: a.datum, szoveg: k && azonos ? k.szoveg : null };
    }),
    alap !== null,
  ).map((l): SzakaszTortenetLepes => {
    const a = allapotTerkep.get(l.datum)!;
    const modositok = a.modositok;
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
    url: jogszabalyUrl(p.slug, cel.horgony),
    horgony: cel.horgony,
    ...(cel.paragrafus ? { paragrafus: cel.paragrafus } : {}),
    szakasz_cim: cel.paragrafus ?? cel.cim,
    lepesek,
    kovetkezo_elott: kovetkezoElott,
    megjegyzes: MEGJEGYZES,
  };
}
