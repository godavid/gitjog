// A hatálybalépési naptár tiszta logikája: a documentId szerint kulcsolt
// előrejelzésből napokra bontott, rendezett tétellista készül. Nincs import,
// hogy node:test-tel közvetlenül futtatható legyen (lib/hatalybalepes.test.ts).
//
// Az előrejelzés ideiglenes: a kihirdetett, de még nem hatályos időállapot napja
// elmozdulhat vagy eltűnhet. Ezért ezek a tételek soha nem kerülnek a
// `valtozasok` naplójába vagy cursorába — azokban csak hatályba lépett állapot van.

export interface Varhato {
  datum: string; // a várt hatálybalépés napja, YYYY-MM-DD
  verzio: number; // az njt verziószáma
  elsoEszleles: string; // a nap, amikor a delta először látta, YYYY-MM-DD
}

/** documentId → várható időállapotok (az adat-repo `index/frissesseg.json`-jából) */
export type Elorejelzes = Record<string, Varhato[]>;

/** amit a naptár egy indexelt jogszabályról tud */
export interface NaptarJogszabaly {
  slug: string;
  megjeloles: string;
  rovidites: string | null;
  cim: string;
}

export interface NaptarTetel extends Varhato {
  documentId: string;
  /** `null`, ha a jogszabály még nincs az indexben */
  slug: string | null;
  megjeloles: string;
  rovidites: string | null;
  cim: string | null;
}

export interface NaptarSzuro {
  /** a mai nap (YYYY-MM-DD): az ennél korábbi tétel már nem előrejelzés */
  ma: string;
  since?: string;
  until?: string;
  slugs?: string[];
}

export interface NaptarNap {
  datum: string;
  tetelek: NaptarTetel[];
}

/**
 * A forrás (az njt verziólistája a frissesseg.json-on át) egyes időállapotoknál
 * 3000. évi dátumot ad (2026-12-12-én 396 előrejelzett tételből 161, 3000-01-01 és
 * 3000-01-04 között). Ezt a web még meg nem határozott hatálybalépésnek
 * értelmezi; az értelmezés nincs az njt-vel egyeztetve, ezért a nyilvános szöveg a
 * GitJog értelmezéseként mondja ki. A naptárban külön csoportba kerül, dátum nélkül.
 */
export function hatarozatlan(datum: string): boolean {
  return datum >= "3000-01-01";
}

/** a budapesti naptári nap (YYYY-MM-DD) — a pipeline is eszerint számol */
export function budapestiNap(most: Date): string {
  // a svéd területi beállítás dátumalakja ISO (ÉÉÉÉ-HH-NN)
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Budapest" }).format(most);
}

/**
 * A documentId szerint kulcsolt előrejelzés lapos tétellistává. Az indexben még
 * nem szereplő jogszabály slug és cím nélkül marad, a megjelölését a hívó
 * `nevtelen` függvénye adja.
 */
export function lapit(
  elorejelzes: Elorejelzes,
  jogszabalyok: ReadonlyMap<string, NaptarJogszabaly>,
  nevtelen: (documentId: string) => string,
): NaptarTetel[] {
  const tetelek: NaptarTetel[] = [];
  for (const [documentId, varhatok] of Object.entries(elorejelzes)) {
    const j = jogszabalyok.get(documentId);
    for (const v of varhatok) {
      tetelek.push({
        datum: v.datum,
        verzio: v.verzio,
        elsoEszleles: v.elsoEszleles,
        documentId,
        slug: j?.slug ?? null,
        megjeloles: j?.megjeloles ?? nevtelen(documentId),
        rovidites: j?.rovidites ?? null,
        cim: j?.cim ?? null,
      });
    }
  }
  return tetelek;
}

/** Csak a mai vagy későbbi tételek, a `since`/`until` határok közt (zárt), a kért slugokra. */
export function szur(tetelek: NaptarTetel[], szuro: NaptarSzuro): NaptarTetel[] {
  const slugok = szuro.slugs && szuro.slugs.length > 0 ? new Set(szuro.slugs) : null;
  return tetelek.filter((t) => {
    if (t.datum < szuro.ma) return false;
    if (szuro.since && t.datum < szuro.since) return false;
    if (szuro.until && t.datum > szuro.until) return false;
    if (slugok && !(t.slug !== null && slugok.has(t.slug))) return false;
    return true;
  });
}

/** A legközelebbi nap elöl; egy napon belül megjelölés szerint. Új tömböt ad. */
export function rendez(tetelek: NaptarTetel[]): NaptarTetel[] {
  return [...tetelek].sort(
    (a, b) =>
      a.datum.localeCompare(b.datum) ||
      a.megjeloles.localeCompare(b.megjeloles, "hu", { numeric: true }) ||
      a.verzio - b.verzio,
  );
}

/** Rendezett tétellista napokra bontva. */
export function naponkent(tetelek: NaptarTetel[]): NaptarNap[] {
  const napok: NaptarNap[] = [];
  for (const t of tetelek) {
    const utolso = napok.at(-1);
    if (utolso?.datum === t.datum) utolso.tetelek.push(t);
    else napok.push({ datum: t.datum, tetelek: [t] });
  }
  return napok;
}
