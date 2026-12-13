// Az IndexNow-bejelentés URL-jei a felvételi naplóból (index/felvetel/ÉÉÉÉ-HH.jsonl).
// A naplósor `felveve` ideje azt mondja meg, MIKOR került be az időállapot a
// repóba; a `datum` (hatálybalépés) egy késve felvett állapotnál régi is lehet,
// ezért a „friss" szűrés nem a `datum`-ra épülhet.

export interface FelvettAllapot {
  slug: string;
  /** a hatálybalépés napja (YYYY-MM-DD) */
  datum: string;
}

/**
 * @param oldalUrl az oldal gyökér-URL-je, záró perjel nélkül
 * @param felvettek a naplóból a bejelentési ablakba eső sorok
 * @param elozoDatum egy jogszabály adott időállapotát megelőző állapot dátuma, vagy
 *   `null`, ha ez a jogszabály hatálybalépése (vagy nem található)
 * @param kovetkezoDatum az adott időállapotot követő állapot dátuma, vagy `null`: egy
 *   késve felvett köztes állapotnál ennek a diff-oldala is új
 */
export function indexNowUrlok(
  oldalUrl: string,
  felvettek: FelvettAllapot[],
  elozoDatum: (slug: string, datum: string) => string | null,
  kovetkezoDatum: (slug: string, datum: string) => string | null = () => null,
): string[] {
  const urlok: string[] = [];
  for (const { slug, datum } of felvettek) {
    urlok.push(`${oldalUrl}/jogszabaly/${slug}`);
    const elozo = elozoDatum(slug, datum);
    if (elozo) urlok.push(`${oldalUrl}/jogszabaly/${slug}/diff/${elozo}/${datum}`);
    const kovetkezo = kovetkezoDatum(slug, datum);
    if (kovetkezo) urlok.push(`${oldalUrl}/jogszabaly/${slug}/diff/${datum}/${kovetkezo}`);
  }
  if (felvettek.length === 0) return urlok;
  // a változás-lista és a feed is frissül minden ilyen napon
  urlok.push(`${oldalUrl}/valtozasok`, oldalUrl);
  // az érintett havi oldalak is (a hatálybalépés hónapja, ami lehet régi)
  for (const honap of new Set(felvettek.map((f) => f.datum.slice(0, 7)))) {
    urlok.push(`${oldalUrl}/valtozasok/${honap}`);
  }
  return urlok;
}

/** A naplósorok közül az `ig`-nél nem régebben felvettek (ISO-8601 UTC, másodpercre kerekítve). */
export function ablakbaEso<T extends { felveve: string }>(sorok: T[], ig: string): T[] {
  return sorok.filter((s) => s.felveve >= ig);
}

/** Az `ig` időpont és a mostani hónap („YYYY-MM"), hónapfordulón mindkét hónappal. */
export function naploHonapok(most: Date, napok: number): string[] {
  const kezdet = new Date(most.getTime() - napok * 86_400_000);
  return [...new Set([kezdet.toISOString().slice(0, 7), most.toISOString().slice(0, 7)])];
}
