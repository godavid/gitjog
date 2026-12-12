// `szakasz-tortenet`: egy § minden változása időállapotról időállapotra, egy
// hívásban — a teljes törvény diffjeinek végigkattintása helyett. A párosítás
// kulcsa a horgony, a lépés szókészlete és a blokkok számítása a `szakaszDiff`-é.

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";
import {
  paragrafusFutamok,
  paragrafusHorgony,
  paragrafusKivag,
  szakaszKeres,
  szakaszokraBont,
  valtozasSzamitas,
  type Blokk,
  type SzakaszValtozasTipus,
} from "@gitjog/szoveg";
import { CACHE_VERZIO, getAllapotokSlug, getSzovegAt } from "@/lib/adat";
import {
  ablakValaszt,
  jegyzekKeres,
  kivonatSor,
  lepesekOsszeallit,
  szovegForrasok,
  type AllapotJegyzek,
  type SzakaszCel,
  type SzakaszKerdes,
} from "@/lib/szakasz-tortenet";
import {
  ApiHiba,
  darabszam,
  diffUrl,
  jogszabalyMeta,
  jogszabalyUrl,
  jogszabalyVagy404,
  KORLAT,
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
/** a Next adat-cache 2 MB-os korlátja alatt bőven: ennél nagyobb érték nem kerül bele */
const MAX_BEJEGYZES = 512 * 1024;

// Egyetlen címsor alatt akár a teljes melléklet is állhat. A túl nagy értéket
// a gyorsítótár megkerülésével, csonkítás nélkül adjuk vissza.
class TulNagy extends Error {
  constructor(readonly ertek: unknown) {
    super("Az érték túl nagy a gyorsítótárhoz");
  }
}

function meretOr<T>(ertek: T): T {
  if (Buffer.byteLength(JSON.stringify(ertek)) > MAX_BEJEGYZES) throw new TulNagy(ertek);
  return ertek;
}

async function nagyotIs<T>(keres: () => Promise<T>): Promise<T> {
  try {
    return await keres();
  } catch (e) {
    if (e instanceof TulNagy) return e.ertek as T;
    throw e;
  }
}

async function szovegVagy404(sha: string, slug: string): Promise<string> {
  const md = await getSzovegAt(sha, slug);
  if (md === null) throw new ApiHiba(404, `Hiányzó szöveg: ${slug} @ ${sha}`);
  return md;
}

/** 60 bites kivonat: csak ugyanannak a §-nak a szomszédos időállapotait veti össze */
function kivonat(szoveg: string): string {
  return createHash("sha256").update(szoveg).digest("base64url").slice(0, 10);
}

// Időállapotonként EGY bejegyzés, a kért §-tól függetlenül: a nem létező horgony
// ebből derül ki, így ismeretlen horgonyra sem szöveg nem töltődik le, sem új
// cache-bejegyzés nem keletkezik.
const allapotJegyzek = unstable_cache(
  async (sha: string, slug: string): Promise<AllapotJegyzek> => {
    const md = await szovegVagy404(sha, slug);
    return meretOr({
      cimsoros: szakaszokraBont(md, "\n")
        .filter((s) => s.horgony !== "")
        .map((s): [string, string] => [s.horgony, kivonat(s.szoveg)]),
      cimsorNelkuli: [...paragrafusFutamok(md)].map((f): [string, string] => [f.paragrafus, kivonat(f.szoveg)]),
    });
  },
  ["szakasz-tortenet-jegyzek", CACHE_VERZIO],
  { revalidate: false },
);

// Csak olyan (sha, §) párra hívjuk, amelyet az időállapot jegyzéke tartalmaz:
// a kulcsok száma a valódi §-okéval korlátos.
const szakaszKivag = unstable_cache(
  async (sha: string, slug: string, horgony?: string, paragrafus?: string): Promise<Kivagas | null> => {
    const md = await szovegVagy404(sha, slug);
    const szakaszok = szakaszokraBont(md, "\n");
    const sz = horgony
      ? szakaszok.find((s) => s.horgony === horgony)
      : szakaszKeres(szakaszok, paragrafus!);
    // Ha több § tartozik egy alcímhez, csak a kért § szövegét hasonlítjuk össze.
    const kivagas = sz
      ? { horgony: sz.horgony, cim: sz.cim, szoveg: sz.szoveg }
      : !horgony && paragrafus ? paragrafusKivag(md, paragrafus) : null;
    return kivagas ? meretOr(kivagas) : null;
  },
  ["szakasz-tortenet", CACHE_VERZIO],
  { revalidate: false },
);

export async function szakaszTortenetApi(p: SzakaszTortenetParam): Promise<SzakaszTortenetValasz> {
  let kerdes: SzakaszKerdes;
  if (p.horgony) {
    kerdes = { horgony: p.horgony };
  } else {
    if (!p.paragrafus)
      throw new ApiHiba(400, "Add meg a `horgony` vagy a `paragrafus` paramétert", "horgony");
    const szam = p.paragrafus.trim().match(/^(\d{1,5}(?::\d{1,5})?(?:\/[a-z])?)\.?\s*§?$/i)?.[1];
    if (!szam) throw new ApiHiba(400, "Érvénytelen §-szám", "paragrafus");
    const paragrafus = `${szam.toUpperCase()}. §`;
    kerdes = { paragrafus, elotag: paragrafusHorgony(paragrafus) };
  }

  const tetel = await jogszabalyVagy404(p.slug);
  const allapotok = await getAllapotokSlug(p.slug);
  const { vizsgalt, alap, kovetkezoElott } = ablakValaszt(
    allapotok,
    darabszam(p.limit, KORLAT.tortenetAlap, KORLAT.tortenetMax),
    p.elott,
  );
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

  const jegyzek = (sha: string) => nagyotIs(() => allapotJegyzek(sha, p.slug));
  const kivag = (sha: string, c: SzakaszCel) =>
    nagyotIs(() => szakaszKivag(sha, p.slug, c.horgony, c.horgony ? undefined : c.paragrafus));

  const talalatok = (await korlatozottParhuzam(sor, PARHUZAM, ({ sha }) => jegyzek(sha))).map((j) =>
    jegyzekKeres(j, kerdes),
  );
  const celIndex = talalatok.findLastIndex((t) => t !== null);
  const celTalalat = talalatok[celIndex] ?? null;
  // Teljes szöveg csak tartalomváltozatonként egyszer kell: a változatlan
  // időállapotok a jegyzék kivonatából derülnek ki.
  // Célpont nélkül minden találat `null`, így a kivonatsor is csupa `null`.
  const forrasok = szovegForrasok(kivonatSor(talalatok, celTalalat ?? {}));
  const egyedi = [...new Set(forrasok.flatMap((i) => (i === null ? [] : [i])))];
  const kivagasok = new Map<number, Kivagas | null>();
  (await korlatozottParhuzam(egyedi, PARHUZAM, (i) => kivag(sor[i]!.sha, celTalalat!))).forEach((k, n) =>
    kivagasok.set(egyedi[n]!, k),
  );

  let cel = kivagasok.get(celIndex) ?? null;
  // A § eltűnhet, majd azonos horgonyon visszatérhet. Ilyenkor a köztes
  // üres ablakon is tovább lehet lapozni, ha a legutolsó szövegből ismerjük.
  if (!celTalalat && p.elott) {
    const { sha } = allapotok.at(-1)!;
    const utolso = jegyzekKeres(await jegyzek(sha), kerdes);
    if (utolso) cel = await kivag(sha, utolso);
  }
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
      const forras = forrasok[i] ?? null;
      return { datum: a.datum, szoveg: forras === null ? null : kivagasok.get(forras)?.szoveg ?? null };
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
