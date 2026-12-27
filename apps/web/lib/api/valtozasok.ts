// `valtozasok`: „mi új azóta, hogy utoljára néztem?” Egy hívás, a válasz
// önmagában elég egy értesítéshez (érintett §-ok régi/új szövege korlátos
// méretben). Két ág:
//  - `felveve_utan` (a megbízható cursor): mindig a felvételi naplóból (legkorábban
//    2026-09-től) — akkor is lát egy késve felvett, régi dátumú állapotot, és a
//    cursor soha nem lesz `null`;
//  - `since`/`slugs` cursor nélkül: a hatálybalépés dátuma szerint, a havi
//    bontásból (ugyanaz, amit a /valtozasok oldal használ).

import { szakaszDiff, type SzakaszValtozas } from "@gitjog/szoveg";
import {
  getAllapotokSlug,
  getFelvetelNaplo,
  getHaviBontas,
  getSzovegAt,
  type FelvetelSor,
  type JogszabalyTetel,
} from "@/lib/adat";
import { normalizal } from "@/lib/hivatkozas-feloldas";
import {
  ApiHiba,
  csonkol,
  darabszam,
  diffUrl,
  jogszabalyTerkep,
  jogszabalyUrl,
  KORLAT,
  korlatozottParhuzam,
  MEGJEGYZES,
} from "./kozos";
import { ervenyesDatum } from "./datum";
import { honapok, kurzorParse, lapoz, type Kurzor } from "./kurzor";

export interface ValtozasokParam {
  felveve_utan?: string;
  since?: string;
  until?: string;
  slugs?: string[];
  q?: string;
  limit?: number;
}

export interface ErintettSzakasz {
  horgony: string;
  cim: string;
  tipus: SzakaszValtozas["tipus"];
  regi: string | null;
  uj: string | null;
  csonkolt: boolean;
}

export interface ValtozasTetel {
  slug: string;
  megjeloles: string;
  rovidites: string | null;
  cim: string;
  /** a hatálybalépés napja */
  datum: string;
  /** az előző időállapot; `null`, ha ez a jogszabály első (hatálybalépő) szövege */
  elozo_datum: string | null;
  /** a változást okozó jogszabályok megjelölései; `null`, ha az adat nem nevezi meg őket */
  modositok: string[] | null;
  /** mikor került a repóba (csak a napló-ágon ismert) */
  felveve: string | null;
  erintett_szakaszok: ErintettSzakasz[];
  tovabbi_szakaszok: number;
  diff_url: string | null;
  url: string;
}

export interface ValtozasokValasz {
  mod: "naplo" | "hatalybalepes";
  tetelek: ValtozasTetel[];
  /**
   * ezt tárold el cursorként a következő híváshoz (napló-ágon): átlátszatlan
   * szöveg, `<felveve>_<slug>_<datum>` alakú; üres lapon a bemeneti cursor
   */
  kovetkezo_felveve_utan: string | null;
  megjegyzes: string;
}

interface Nyers {
  slug: string;
  datum: string;
  felveve: string | null;
  /** a naplósor commitja; a hatálybalépés-ágon nincs */
  sha?: string;
}

/**
 * Ennél fiatalabb naplósor, amelynek a tételét nem lehet összeállítani, még
 * terjedőben lehet (a raw GitHub CDN-je percekig a régit adja): 503, a cursor
 * marad. Régebbinél az állapot már nincs az adatban, a sor kimarad.
 */
const TERJEDES_MS = 24 * 60 * 60_000;

/** `ismeretlen`: megmaradjon-e a sor, amelynek a jogszabálya nincs a listában (a `q` rá nem dönthető el) */
function szurok(
  p: ValtozasokParam,
  terkep: Map<string, JogszabalyTetel>,
  ismeretlen: (n: Nyers) => boolean = () => false,
): (n: Nyers) => boolean {
  const slugok = p.slugs && p.slugs.length > 0 ? new Set(p.slugs) : null;
  // Szóeleji illesztés, „|”-vel elválasztott alternatívákkal: a „föld" a
  // „földek"-re és a „Földalap"-ra illik, a „külföldre"-re nem; az összetett
  // szavakhoz („termőföld") a hívó ad külön tagot: q=föld|termőföld.
  const tagok = p.q
    ? p.q.split("|").map((t) => normalizal(t)).filter(Boolean)
    : [];
  const illik = (mezo: string) =>
    tagok.some((tag) => mezo === tag || mezo.startsWith(`${tag}`) || mezo.includes(` ${tag}`) || mezo.includes(`-${tag}`));
  return (n) => {
    if (slugok && !slugok.has(n.slug)) return false;
    if (p.since && n.datum < p.since) return false;
    if (p.until && n.datum > p.until) return false;
    const t = terkep.get(n.slug);
    if (!t) return ismeretlen(n);
    if (tagok.length > 0) {
      const mezok = [t.cim, t.rovidites ?? "", t.megjeloles].map(normalizal);
      if (!mezok.some(illik)) return false;
    }
    return true;
  };
}

/**
 * A cursor hónapjától (legkorábban a napló kezdetétől) máig minden naplósor; a
 * cursor utáni szűrést a `lapoz` végzi. A még nem létező havi fájl (`null`)
 * üres hónap, nem a napló hiánya.
 *
 * A legutolsó kivételével minden hónap frissen jön: egy elavult cache-bejegyzés
 * végéről hiányzó sorokon a cursor a következő hónap soraival átugrana. A
 * legutolsó hónapnál az elavulás csak késés.
 */
async function naploAg(kurzor: Kurzor): Promise<FelvetelSor[]> {
  const lista = honapok(kurzor.felveve);
  const fajlok = await Promise.all(
    lista.map((h, i) => getFelvetelNaplo(h, i < lista.length - 1 ? "friss" : "napi")),
  );
  return fajlok.flatMap((f) => f ?? []).filter((s) => s.felveve >= kurzor.felveve);
}

async function hatalybalepesAg(p: ValtozasokParam): Promise<Nyers[]> {
  const { slugok, honapok: havi } = await getHaviBontas();
  const kezdo = (p.since ?? "0000-01").slice(0, 7);
  const zaro = (p.until ?? "9999-12").slice(0, 7);
  const sorok: Nyers[] = [];
  for (const [kulcs, tetelek] of Object.entries(havi)) {
    if (kulcs < kezdo || kulcs > zaro) continue;
    for (const [i, datum] of tetelek) sorok.push({ slug: slugok[i]!, datum, felveve: null });
  }
  return sorok;
}

/**
 * A sor időállapota a jogszabály listájában. A lista a naplótól külön cache-elt:
 * ha a sor (naplósornál a commitja is) nincs benne, frissen kérjük le újra.
 */
async function allapotKeres(n: Nyers) {
  let allapotok = await getAllapotokSlug(n.slug);
  let i = allapotok.findIndex((a) => a.datum === n.datum && (n.sha === undefined || a.sha === n.sha));
  if (i < 0) {
    allapotok = await getAllapotokSlug(n.slug, "friss");
    // a sha nem feltétel: a HEAD-helyreállítás utólag átírhatja a listában
    i = allapotok.findIndex((a) => a.datum === n.datum);
  }
  return { allapotok, i };
}

/** `null`: az állapot vagy a szövege nem olvasható, a tétel hiányos lenne (#136) */
async function tetelKifejt(n: Nyers, t: JogszabalyTetel): Promise<ValtozasTetel | null> {
  const { allapotok, i } = await allapotKeres(n);
  if (i < 0) return null;
  const akt = allapotok[i]!;
  const elozo = i > 0 ? allapotok[i - 1]! : null;

  let erintett: ErintettSzakasz[] = [];
  let tovabbi = 0;
  if (elozo) {
    const [regi, uj] = await Promise.all([
      getSzovegAt(elozo.sha, n.slug),
      getSzovegAt(n.sha ?? akt.sha, n.slug),
    ]);
    if (regi === null || uj === null) return null;
    const mind = szakaszDiff(regi, uj);
    tovabbi = Math.max(0, mind.length - KORLAT.valtozasSzakasz);
    erintett = mind.slice(0, KORLAT.valtozasSzakasz).map((v) => {
      const r = v.regi === null ? null : csonkol(v.regi, KORLAT.valtozasSzoveg);
      const u = v.uj === null ? null : csonkol(v.uj, KORLAT.valtozasSzoveg);
      return {
        horgony: v.horgony,
        cim: v.cim,
        tipus: v.tipus,
        regi: r?.szoveg ?? null,
        uj: u?.szoveg ?? null,
        csonkolt: Boolean(r?.csonkolt || u?.csonkolt),
      };
    });
  }
  return {
    slug: n.slug,
    megjeloles: t.megjeloles,
    rovidites: t.rovidites,
    cim: t.cim,
    datum: n.datum,
    elozo_datum: elozo?.datum ?? null,
    modositok: akt.modositok?.length ? akt.modositok : null,
    felveve: n.felveve,
    erintett_szakaszok: erintett,
    tovabbi_szakaszok: tovabbi,
    diff_url: elozo ? diffUrl(n.slug, elozo.datum, n.datum) : null,
    url: jogszabalyUrl(n.slug),
  };
}

export async function valtozasokApi(p: ValtozasokParam): Promise<ValtozasokValasz> {
  if (!p.felveve_utan && !p.since && !(p.slugs && p.slugs.length > 0)) {
    throw new ApiHiba(400, "Adj meg legalább egy szűrőt: `felveve_utan`, `since` vagy `slugs`");
  }
  for (const [mezo, ertek] of [
    ["since", p.since],
    ["until", p.until],
  ] as const) {
    if (ertek && !ervenyesDatum(ertek))
      throw new ApiHiba(400, `A \`${mezo}\` alakja YYYY-MM-DD (valódi naptári dátum)`, mezo);
  }
  const kurzor = p.felveve_utan ? kurzorParse(p.felveve_utan) : null;
  if (p.felveve_utan && !kurzor) {
    throw new ApiHiba(
      400,
      "A `felveve_utan` ISO-8601 időbélyeg (pl. 2026-09-15T00:00:00Z) vagy a válasz `kovetkezo_felveve_utan` értéke változtatás nélkül",
      "felveve_utan",
    );
  }
  const darab = darabszam(p.limit, KORLAT.valtozasokAlap, KORLAT.valtozasokMax);
  let terkep = await jogszabalyTerkep();

  if (kurzor) {
    // Cursorral MINDIG a napló-ág (#37): a hiányzó havi fájl (pl. a hó első
    // napján, a napi delta előtt) nem jelent hatálybalépés-ágat, különben a
    // kliens `null` cursort kapna és elveszítené a helyét. Veszteségmentes
    // keyset-lapozás (#26): a szűrt sorok közül a cursor utáni legrégebbi
    // `darab` sor, a cursor a lap utolsó sora. Üres lapon a cursor nem változik.
    const sorok = await naploAg(kurzor);
    // A napló frissebb lehet a cache-elt jogszabálylistánál: egy új törvény sorát
    // a szűrő eldobná, a cursor pedig túllépne rajta.
    if (sorok.some((s) => !terkep.has(s.slug))) terkep = await jogszabalyTerkep("friss");
    const terjedhet = (n: Nyers) => Date.now() - Date.parse(n.felveve!) < TERJEDES_MS;
    // A frissen kért lista is lehet még a régi: a fiatal, ismeretlen sor a lapon marad.
    const { lap, kovetkezo } = lapoz(sorok.filter(szurok(p, terkep, terjedhet)), kurzor, darab);
    const kifejtett = await korlatozottParhuzam(lap, 4, async (n) => {
      const t = terkep.get(n.slug);
      return t ? tetelKifejt(n, t) : null;
    });
    if (lap.some((n, i) => !kifejtett[i] && terjedhet(n))) {
      throw new ApiHiba(503, "A friss változás adatai még terjednek; próbáld újra ugyanazzal a cursorral");
    }
    const tetelek = kifejtett.filter((x) => x !== null);
    return { mod: "naplo", tetelek, kovetkezo_felveve_utan: kovetkezo, megjegyzes: MEGJEGYZES };
  }

  // Cursor nélkül: hatálybalépés szerint, legújabb elöl.
  const nyers = await hatalybalepesAg(p);
  const kivalasztott = nyers
    .filter(szurok(p, terkep))
    .sort((a, b) => b.datum.localeCompare(a.datum))
    .slice(0, darab);
  const kifejtett = await korlatozottParhuzam(kivalasztott, 4, (n) => tetelKifejt(n, terkep.get(n.slug)!));
  const tetelek = kifejtett.filter((x) => x !== null);
  return { mod: "hatalybalepes", tetelek, kovetkezo_felveve_utan: null, megjegyzes: MEGJEGYZES };
}
