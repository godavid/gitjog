// `hatalybalepes`: a kihirdetett, de még nem hatályos időállapotok naptára a
// napi delta előrejelzéséből. Az oldal (/hatalybalepes), az RSS
// (/hatalybalepes.xml) és a REST-végpont ugyanebből a betöltőből dolgozik.
//
// Az előrejelzés ideiglenes, ezért SOHA nem megy át a `valtozasok` naplóján
// vagy cursorán: ott csak hatályba lépett, commitolt időállapot szerepel.

import { arabbolRomai } from "@gitjog/szoveg";
import { getJogszabalyok } from "@/lib/adat";
import { getElorejelzes } from "@/lib/frissesseg";
import {
  budapestiNap,
  lapit,
  rendez,
  szur,
  type NaptarJogszabaly,
  type NaptarTetel,
} from "@/lib/hatalybalepes";
import { ervenyesDatum } from "./datum";
import { ApiHiba, jogszabalyUrl, MEGJEGYZES } from "./kozos";

export interface HatalybalepesParam {
  since?: string;
  until?: string;
  slugs?: string[];
  limit?: number;
}

export interface HatalybalepesTetel {
  /** a várt hatálybalépés napja */
  datum: string;
  verzio: number;
  /** a nap, amikor a napi ellenőrzés először látta ezt az időállapotot */
  elso_eszleles: string;
  document_id: string;
  /** `null`, ha a jogszabály még nincs az indexben */
  slug: string | null;
  megjeloles: string;
  rovidites: string | null;
  cim: string | null;
  url: string | null;
  njt_url: string;
}

export interface HatalybalepesValasz {
  /** a legutóbbi napi ellenőrzés napja; `null`, ha még nincs előrejelzés */
  nap: string | null;
  tetelek: HatalybalepesTetel[];
  megjegyzes: string;
}

export interface Naptar {
  nap: string | null;
  tetelek: NaptarTetel[];
}

export const HATALYBALEPES_KORLAT = { alap: 50, max: 200 } as const;

export const ELOREJELZES_MEGJEGYZES =
  "Előrejelzés: a kihirdetett, de még nem hatályos időállapotok a napi ellenőrzés szerint. " +
  "A dátum ideiglenes — elmozdulhat vagy eltűnhet —, és a lista csak a naponta ellenőrzött " +
  "törvényeket fedi, nem teljes jogalkotási naptár. Az njt egyes időállapotoknál 3000. évi " +
  "dátumot ad meg; ezt a GitJog még meg nem határozott hatálybalépésnek tekinti. Ez a GitJog " +
  "értelmezése, nem az njt közlése; a dátum a válaszban változatlanul szerepel.";

const TORVENY_MINTA = /^(\d{4})-(\d{1,4})-00-00$/;

/** az indexben még nem szereplő törvény megjelölése az njt-azonosítóból */
function megjelolesIdbol(documentId: string): string {
  const m = documentId.match(TORVENY_MINTA);
  const szam = m ? Number(m[2]) : 0;
  if (!m || szam < 1 || szam > 3999) return documentId;
  return `${m[1]}. évi ${arabbolRomai(szam)}. törvény`;
}

export function njtUrl(documentId: string, verzio: number): string {
  return `https://njt.jog.gov.hu/jogszabaly/${documentId}.${verzio}`;
}

/** A mától várható tételek dátum, azon belül megjelölés szerint. Hiányzó fájlnál üres. */
export async function hatalybalepesNaptar(
  szuro: Pick<HatalybalepesParam, "since" | "until" | "slugs"> = {},
): Promise<Naptar> {
  const [allapot, jogszabalyok] = await Promise.all([getElorejelzes(), getJogszabalyok()]);
  if (!allapot) return { nap: null, tetelek: [] };

  const nevek = new Map<string, NaptarJogszabaly>(jogszabalyok.map((j) => [j.documentId, j]));
  const tetelek = lapit(allapot.elorejelzes, nevek, megjelolesIdbol);
  return {
    nap: allapot.nap,
    tetelek: rendez(szur(tetelek, { ma: budapestiNap(new Date()), ...szuro })),
  };
}

export async function hatalybalepesApi(p: HatalybalepesParam): Promise<HatalybalepesValasz> {
  for (const [mezo, ertek] of [
    ["since", p.since],
    ["until", p.until],
  ] as const) {
    if (ertek && !ervenyesDatum(ertek))
      throw new ApiHiba(400, `A \`${mezo}\` alakja YYYY-MM-DD (valódi naptári dátum)`, mezo);
  }
  const darab = Math.min(
    Math.max(p.limit ?? HATALYBALEPES_KORLAT.alap, 1),
    HATALYBALEPES_KORLAT.max,
  );

  const { nap, tetelek } = await hatalybalepesNaptar(p);
  return {
    nap,
    tetelek: tetelek.slice(0, darab).map((t) => ({
      datum: t.datum,
      verzio: t.verzio,
      elso_eszleles: t.elsoEszleles,
      document_id: t.documentId,
      slug: t.slug,
      megjeloles: t.megjeloles,
      rovidites: t.rovidites,
      cim: t.cim,
      url: t.slug ? jogszabalyUrl(t.slug) : null,
      njt_url: njtUrl(t.documentId, t.verzio),
    })),
    megjegyzes: `${ELOREJELZES_MEGJEGYZES} ${MEGJEGYZES}`,
  };
}
