// Egy § története: melyik időállapotokat vizsgáljuk egy kérésben, és a §
// állapotonkénti szövegéből hogyan lesz lépéssor. Tiszta modul futásidejű
// import nélkül, hogy node:test-tel közvetlenül tesztelhető legyen; a forrás
// lekérése és a sorszintű blokkok a lib/api/szakasz-tortenet.ts dolga.

import type { SzakaszValtozasTipus } from "@gitjog/szoveg";

export interface DatumosAllapot {
  datum: string;
}

export interface Ablak<T> {
  /** a kérésben vizsgált időállapotok, legrégebbi elöl */
  vizsgalt: T[];
  /** a legrégebbi vizsgált előtti időállapot: csak összevetési alap, lépést nem ad */
  alap: T | null;
  /** a következő, régebbi ablak `elott` értéke; `null`, ha az ablak elérte az első időállapotot */
  kovetkezoElott: string | null;
}

export interface SzakaszSor {
  datum: string;
  /** a § szövege ebben az időállapotban; `null`, ha a horgony nincs benne */
  szoveg: string | null;
}

export interface TortenetLepes {
  datum: string;
  /** a közvetlenül megelőző időállapot napja; `null` a jogszabály első időállapotánál */
  elozo_datum: string | null;
  tipus: SzakaszValtozasTipus;
  regi: string | null;
  uj: string | null;
}

/**
 * Egy időállapot kompakt §-jegyzéke: horgony vagy §-szám → a szöveg rövid kivonata.
 * Egyszer épül a teljes szövegből, utána minden § története ebből dönti el, hogy
 * az időállapotban szerepel-e a §, és változott-e a szomszédos időállapothoz képest.
 */
export interface AllapotJegyzek {
  /** a címsoros szakaszok a szöveg sorrendjében: [horgony, kivonat] */
  cimsoros: [string, string][];
  /** a címsor nélküli §-ok: [„18. §”, kivonat] */
  cimsorNelkuli: [string, string][];
}

/** Amit a kérés keres: horgony, vagy §-szám a heading-horgony előtagjával. */
export interface SzakaszKerdes {
  horgony?: string;
  /** kanonikus alak: „18. §” */
  paragrafus?: string;
  /** a § heading-horgonyának előtagja: „18-sz” */
  elotag?: string;
}

/** A § azonosítója egy időállapotban: címsoros szakasznál a horgony, különben a §-szám. */
export interface SzakaszCel {
  horgony?: string;
  paragrafus?: string;
}

export interface JegyzekTalalat extends SzakaszCel {
  kivonat: string;
}

export interface ParagrafusFutam {
  /** ahogy a szövegben áll: „18. §” */
  paragrafus: string;
  szoveg: string;
}

/** Egy kérés ennyi időállapotot vizsgál: a 2 MB-os forrásszövegek miatt kemény korlát. */
export const TORTENET_ALAP = 12;
export const TORTENET_MAX = 24;

export function tortenetLimit(limit?: number): number {
  return Math.min(Math.max(limit ?? TORTENET_ALAP, 1), TORTENET_MAX);
}

/**
 * Az `elott` napnál szigorúan korábbi (nélküle az összes) időállapot közül az
 * utolsó `limit` darab, plusz egy régebbi összevetési alap.
 * Az `allapotok` dátum szerint növekvő.
 */
export function ablakValaszt<T extends DatumosAllapot>(
  allapotok: T[],
  limit: number,
  elott?: string,
): Ablak<T> {
  const veg = elott ? allapotok.filter((a) => a.datum < elott).length : allapotok.length;
  const kezdet = Math.max(veg - limit, 0);
  const vizsgalt = allapotok.slice(kezdet, veg);
  const alap = kezdet > 0 && vizsgalt.length > 0 ? allapotok[kezdet - 1]! : null;
  return { vizsgalt, alap, kovetkezoElott: alap ? vizsgalt[0]!.datum : null };
}

/**
 * A § állapotonkénti szövegéből (legrégebbi elöl) lépéssor, legfrissebb elöl.
 * Ugyanaz a szókészlet és feltétel, mint a `szakaszDiff`-ben: megjelenik → `uj`,
 * más a szöveg → `modosult`, eltűnik → `torolt`; változatlan állapot nem ad lépést.
 * `vanAlap` esetén az első sor csak összevetési alap.
 */
export function lepesekOsszeallit(sorok: SzakaszSor[], vanAlap: boolean): TortenetLepes[] {
  const lepesek: TortenetLepes[] = [];
  for (let i = vanAlap ? 1 : 0; i < sorok.length; i++) {
    const { datum, szoveg: uj } = sorok[i]!;
    const elozo = sorok[i - 1];
    const regi = elozo?.szoveg ?? null;
    if (regi === uj) continue;
    const tipus: SzakaszValtozasTipus = regi === null ? "uj" : uj === null ? "torolt" : "modosult";
    lepesek.push({ datum, elozo_datum: elozo?.datum ?? null, tipus, regi, uj });
  }
  return lepesek.reverse();
}

const PARAGRAFUS_SOR = /^(\d+(?::\d+)?(?:\/[A-Z])?)\. §(?=\s|$)/;
const HEADING = /^#{2,4} /;

/**
 * A szöveg minden címsor nélküli §-futama egy menetben, a `@gitjog/szoveg`
 * `paragrafusKivag()` szabályaival: a § a sor elején áll, a következő „N. §”
 * sorig vagy headingig tart, és azonos számnál az első előfordulás nyer.
 */
export function paragrafusFutamok(md: string): ParagrafusFutam[] {
  const futamok: ParagrafusFutam[] = [];
  const latott = new Set<string>();
  let paragrafus = "";
  let gyujt: string[] | null = null;
  const lezar = () => {
    if (gyujt) futamok.push({ paragrafus, szoveg: gyujt.join("\n").trim() });
    gyujt = null;
  };
  for (const sor of md.split("\n")) {
    if (HEADING.test(sor)) {
      lezar();
      continue;
    }
    const p = sor.match(PARAGRAFUS_SOR);
    if (p) {
      lezar();
      if (!latott.has(p[1]!)) {
        latott.add(p[1]!);
        paragrafus = `${p[1]}. §`;
        gyujt = [sor];
      }
      continue;
    }
    if (gyujt && sor.trim() !== "" && !sor.startsWith("# ")) gyujt.push(sor);
  }
  lezar();
  return futamok;
}

/**
 * A keresett § egy időállapot jegyzékében. Horgonyra pontos egyezés; §-számra
 * előbb a címsoros szakasz (a `szakaszKeres` szabálya: a horgony az előtag, vagy
 * azzal és kötőjellel kezdődik, az első találat nyer), utána a címsor nélküli §.
 */
export function jegyzekKeres(jegyzek: AllapotJegyzek, k: SzakaszKerdes): JegyzekTalalat | null {
  const cimsoros = jegyzek.cimsoros.find(([h]) =>
    k.horgony ? h === k.horgony : h === k.elotag || h.startsWith(`${k.elotag}-`),
  );
  if (cimsoros) return { horgony: cimsoros[0], kivonat: cimsoros[1] };
  if (k.horgony) return null;
  const sima = jegyzek.cimsorNelkuli.find(([p]) => p === k.paragrafus);
  return sima ? { paragrafus: sima[0], kivonat: sima[1] } : null;
}

/**
 * Állapotonként a cél § kivonata; `null`, ahol a § hiányzik, vagy más azonosítón
 * áll (a történet a horgonyt, címsor nélküli §-nál a §-számot követi).
 */
export function kivonatSor(talalatok: (JegyzekTalalat | null)[], cel: SzakaszCel): (string | null)[] {
  return talalatok.map((t) =>
    t && (cel.horgony ? t.horgony === cel.horgony : t.paragrafus === cel.paragrafus) ? t.kivonat : null,
  );
}

/**
 * Állapotonként annak az állapotnak az indexe, amelyből a § szövegét olvassuk:
 * az azonos kivonatú állapotok közül az utolsó. Így a teljes szöveg csak
 * tartalomváltozatonként egyszer kell, nem időállapotonként.
 */
export function szovegForrasok(kivonatok: (string | null)[]): (number | null)[] {
  const utolso = new Map<string, number>();
  kivonatok.forEach((k, i) => {
    if (k !== null) utolso.set(k, i);
  });
  return kivonatok.map((k) => (k === null ? null : utolso.get(k)!));
}
