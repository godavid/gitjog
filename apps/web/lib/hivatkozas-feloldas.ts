// Hivatkozás → jogszabály (és §-horgony) feloldása az index ellen. Két hívója
// van: a `kereses` API (lib/api/kereses.ts) és a jogszabályszöveg hivatkozás-
// linkjei (lib/md.ts `feloldo` opciója).
//
// Futásidejű import NINCS (csak típus): így `node --test` alatt közvetlenül
// tesztelhető. Ezért él itt a `paragrafusElotag()` is a @gitjog/szoveg
// `paragrafusHorgony()`-ja helyett; a kettő egyezését a két tesztfájl azonos
// várt értékei őrzik (hivatkozas-feloldas.test.ts, packages/szoveg/test/hivatkozas.test.ts).

import type { Hivatkozas } from "@gitjog/szoveg";

/** a feloldáshoz szükséges mezők; a `JogszabalyTetel` (lib/adat.ts) megfelel neki */
export interface FeloldhatoTetel {
  slug: string;
  documentId: string;
  rovidites: string | null;
}

export interface FeloldoKornyezet {
  /** a megjelenített jogszabály slugja */
  slug: string;
  /** a megjelenített szöveg heading-horgonyai (az `mdRender` jegyzékének id-i) */
  horgonyok: Iterable<string>;
}

/**
 * `horgony`: ugyanazon jogszabály §-a; `slug`: másik jogszabály (fragment nélkül).
 * Ikerpárja a lib/md.ts `HivatkozasCel`-je (az csak a @gitjog/szoveg-ből importálhat):
 * a kettőt együtt módosítsd.
 */
export interface HivatkozasCel {
  slug?: string;
  horgony?: string;
}

/** kisbetű, ékezet nélkül, záró pont nélkül — rövidítés- és címillesztéshez */
export function normalizal(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\.+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Az index csak ~36 törvénynél hordoz rövidítést; a gyakorlatban használt
 * rövidítések egy része hiányzik vagy más alakban áll („Földforgalmi tv." vs.
 * „Fftv."). Kis, kézzel ellenőrzött kiegészítés — normalizált kulcs → documentId.
 */
const ROVIDITES_ALIAS: Record<string, string> = {
  fftv: "2013-122-00-00", // a mező- és erdőgazdasági földek forgalmáról
  foldforgalmi: "2013-122-00-00",
  fetv: "2013-212-00-00", // a Fftv.-vel összefüggő egyes rendelkezésekről és átmeneti szabályokról
  tft: "1994-55-00-00", // a termőföldről
  nfatv: "2001-116-00-00", // a Nemzeti Földalapról
  szjt: "1999-76-00-00", // a szerzői jogról
  kp: "2017-1-00-00", // a közigazgatási perrendtartásról
};

// csak a KÜLÖN SZÓ „tv."/„törvény" utótag esik le („Földforgalmi tv" → „foldforgalmi");
// a „Fftv" végén a „tv" a rövidítés része
function tomorit(r: string): string {
  return r.replace(/ (tv|torveny)$/, "").replace(/[^a-z0-9]/g, "");
}

/**
 * Egyszer építi fel az indexeket (documentId, pontos és tömörített rövidítés);
 * azonos kulcsnál a lista első tétele nyer. Sorrend: documentId, pontos
 * rövidítés, tömörített rövidítés, végül a kézi alias-tábla.
 */
function jogszabalyKereso<T extends FeloldhatoTetel>(
  jogszabalyok: Iterable<T>,
): (h: Pick<Hivatkozas, "documentId" | "rovidites">) => T | undefined {
  const azonosito = new Map<string, T>();
  const pontos = new Map<string, T>();
  const tomor = new Map<string, T>();
  for (const t of jogszabalyok) {
    if (!azonosito.has(t.documentId)) azonosito.set(t.documentId, t);
    if (!t.rovidites) continue;
    const n = normalizal(t.rovidites);
    if (!pontos.has(n)) pontos.set(n, t);
    const r = tomorit(n);
    if (!tomor.has(r)) tomor.set(r, t);
  }
  return (h) => {
    if (h.documentId) return azonosito.get(h.documentId);
    if (h.rovidites) {
      const cel = normalizal(h.rovidites);
      const rovid = tomorit(cel);
      const alias = Object.hasOwn(ROVIDITES_ALIAS, rovid) ? ROVIDITES_ALIAS[rovid] : undefined;
      return pontos.get(cel) ?? tomor.get(rovid) ?? (alias ? azonosito.get(alias) : undefined);
    }
    return undefined;
  };
}

export function jogszabalyFeloldas<T extends FeloldhatoTetel>(
  terkep: Map<string, T>,
  h: Pick<Hivatkozas, "documentId" | "rovidites">,
): T | undefined {
  return jogszabalyKereso(terkep.values())(h);
}

/** a § kanonikus alakjából a heading-horgony előtagja: „6:272. §" → „6-272-sz", „18/A. §" → „18-a-sz" */
function paragrafusElotag(paragrafus: string): string {
  return paragrafus
    .toLowerCase()
    .replace(/§/g, "sz")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Hivatkozás-feloldó egy megjelenített jogszabályhoz. Az indexeket egyszer
 * építi fel; a visszaadott függvény:
 * - csupasz §-ra a saját szöveg horgonyát adja, de csak ha létezik a §
 *   előtagjával egyező vagy azzal és „-"-lel kezdődő horgony;
 * - megjelölésre és rövidítésre a hivatkozott jogszabály slugját (fragment nélkül);
 * - a megjelenített jogszabályra mutató hivatkozást csupasz §-ként kezeli;
 * - feloldatlan megjelölésre és rövidítésre `null`-t ad — SOHA nem esik vissza
 *   a saját szövegre (a hamis link rosszabb a hiányzónál).
 */
export function hivatkozasFeloldo<T extends FeloldhatoTetel>(
  jogszabalyok: Iterable<T>,
  { slug, horgonyok }: FeloldoKornyezet,
): (h: Hivatkozas) => HivatkozasCel | null {
  const keres = jogszabalyKereso(jogszabalyok);
  const pontosak = new Set<string>(); // a §-előtaggal pontosan egyező horgony nyer
  const elotagok = new Map<string, string>(); // §-előtag → az első ilyen horgony
  for (const horgony of horgonyok) {
    pontosak.add(horgony);
    const elotag = /^\d+(?:-\d+)?(?:-[a-z])?-sz(?=-|$)/.exec(horgony)?.[0];
    if (elotag && !elotagok.has(elotag)) elotagok.set(elotag, horgony);
  }
  const sajat = (paragrafus: string | undefined): HivatkozasCel | null => {
    if (!paragrafus) return null;
    const elotag = paragrafusElotag(paragrafus);
    const horgony = pontosak.has(elotag) ? elotag : elotagok.get(elotag);
    return horgony ? { horgony } : null;
  };
  return (h) => {
    if (!h.documentId && !h.rovidites) return sajat(h.paragrafus);
    const tetel = keres(h);
    if (!tetel) return null;
    return tetel.slug === slug ? sajat(h.paragrafus) : { slug: tetel.slug };
  };
}
