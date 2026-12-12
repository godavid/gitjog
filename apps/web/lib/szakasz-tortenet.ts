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
