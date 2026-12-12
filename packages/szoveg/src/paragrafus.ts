// §-kivágás heading nélküli törvényekből. A Ptk.-ban minden § külön heading
// („#### 6:272. § [Megbízási szerződés]"), de sok törvényben — pl. a
// Földforgalmi tv.-ben — a §-ok egy alcím alatti bekezdések: „18. § (1) A föld
// eladása esetén…". Ilyenkor a § a sor elején áll, és a következő „N. §"
// sorig vagy a következő headingig tart. Ez a modul ezt a futamot vágja ki,
// és megmondja, melyik heading (horgony) alatt van.

import { horgonyId } from "./szakaszok";

export interface ParagrafusReszlet {
  /** a tartalmazó heading horgonya (a mélylink oda visz), „" ha nincs */
  horgony: string;
  /** a tartalmazó heading címe */
  cim: string;
  /** a § kanonikus alakja, ahogy a szövegben áll: „18. §" */
  paragrafus: string;
  szoveg: string;
}

const PARAGRAFUS_SOR = /^(\d+(?::\d+)?(?:\/[A-Z])?)\. §(?=\s|$)/;
const HEADING = /^#{2,4} (.+)$/;

/**
 * „18. §", „18 §" → „18"; a szövegbeli sor elejével vetjük össze. Regex helyett
 * sztringművelet: a `\.?\s*§` minta sok szóközön polinomiális (ReDoS).
 */
function szam(paragrafus: string): string {
  let s = paragrafus.trim();
  if (s.endsWith("§")) {
    s = s.slice(0, -1).trimEnd();
    if (s.endsWith(".")) s = s.slice(0, -1);
  }
  return s.trim().toUpperCase();
}

/**
 * A szöveg minden sor eleji §-futama, a szöveg sorrendjében: a § a következő
 * „N. §” sorig vagy headingig tart, és azonos számnál csak az első előfordulás
 * számít. Lusta: a `paragrafusKivag()` az első találatnál megáll.
 */
export function* paragrafusFutamok(md: string): Generator<ParagrafusReszlet> {
  const hasznaltIdk = new Map<string, number>();
  const latott = new Set<string>();
  let cim = "";
  let horgony = "";
  let akt: ParagrafusReszlet | undefined;
  let gyujt: string[] = [];

  for (const sor of md.split("\n")) {
    const h = sor.match(HEADING);
    const p = h ? null : sor.match(PARAGRAFUS_SOR);
    if ((h || p) && akt) {
      akt.szoveg = gyujt.join("\n").trim();
      yield akt;
      akt = undefined;
    }
    if (h) {
      cim = h[1]!;
      const alap = horgonyId(cim);
      const eddig = hasznaltIdk.get(alap) ?? 0;
      hasznaltIdk.set(alap, eddig + 1);
      horgony = eddig === 0 ? alap : `${alap}-${eddig + 1}`;
      continue;
    }
    if (p) {
      if (!latott.has(p[1]!)) {
        latott.add(p[1]!);
        akt = { horgony, cim, paragrafus: `${p[1]}. §`, szoveg: "" };
        gyujt = [sor];
      }
      continue;
    }
    if (akt && sor.trim() !== "" && !sor.startsWith("# ")) gyujt.push(sor);
  }
  if (akt) {
    akt.szoveg = gyujt.join("\n").trim();
    yield akt;
  }
}

export function paragrafusKivag(md: string, paragrafus: string): ParagrafusReszlet | undefined {
  const keresett = `${szam(paragrafus)}. §`;
  for (const f of paragrafusFutamok(md)) if (f.paragrafus === keresett) return f;
  return undefined;
}
