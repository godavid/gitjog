// Két időállapot §-szintű összevetése. Egy 1,4 MB-os törvény módosításából az
// agentnek csak az érintett §-ok kellenek: a horgony a stabil kulcs (ugyanaz a
// darabolás fut mindkét oldalon), a párosítatlan §-ok újak vagy töröltek.

import { valtozasSzamitas, type Blokk } from "./sor-diff";
import { szakaszokraBont, type Szakasz } from "./szakaszok";

export type SzakaszValtozasTipus = "modosult" | "uj" | "torolt";

export interface SzakaszValtozas {
  horgony: string;
  cim: string;
  tipus: SzakaszValtozasTipus;
  regi: string | null;
  uj: string | null;
  /** csak `modosult`-nál: a § bekezdéseinek (sorainak) blokkjai; a `regi`/`uj` szöveg egysoros */
  blokkok?: Blokk[];
}

export interface SzakaszDiffOsszegzes {
  modosult: number;
  uj: number;
  torolt: number;
  hozzaadott_sor: number;
  torolt_sor: number;
}

/**
 * A heading nélküli darabok horgonya üres, ezeket sorrend szerint párosítjuk
 * (egy tagolatlan törvény teljes szövege így is összevethető marad).
 */
function kulcsok(szakaszok: Szakasz[]): Map<string, Szakasz> {
  const terkep = new Map<string, Szakasz>();
  let nevtelen = 0;
  for (const s of szakaszok) {
    terkep.set(s.horgony === "" ? `\0${nevtelen++}` : s.horgony, s);
  }
  return terkep;
}

export function szakaszDiff(regiMd: string, ujMd: string): SzakaszValtozas[] {
  const regi = kulcsok(szakaszokraBont(regiMd));
  const uj = kulcsok(szakaszokraBont(ujMd));
  // A blokkokhoz ugyanaz a darabolás, de a § sorait sortöréssel fűzzük össze: az
  // egysorosra lapított szöveg minden módosult §-t egyetlen sornak számolna.
  const regiSorokkal = kulcsok(szakaszokraBont(regiMd, "\n"));
  const ujSorokkal = kulcsok(szakaszokraBont(ujMd, "\n"));
  const valtozasok: SzakaszValtozas[] = [];

  for (const [kulcs, u] of uj) {
    const r = regi.get(kulcs);
    if (!r) {
      valtozasok.push({ horgony: u.horgony, cim: u.cim, tipus: "uj", regi: null, uj: u.szoveg });
    } else if (r.szoveg !== u.szoveg) {
      valtozasok.push({
        horgony: u.horgony,
        cim: u.cim,
        tipus: "modosult",
        regi: r.szoveg,
        uj: u.szoveg,
        // záró sortörés mindkét oldalon: a § szövege vágott, és a diffLines az
        // utolsó sort csak sortöréssel zárva tartja egyezőnek a következő sor előtt
        blokkok: valtozasSzamitas(
          `${regiSorokkal.get(kulcs)?.szoveg ?? r.szoveg}\n`,
          `${ujSorokkal.get(kulcs)?.szoveg ?? u.szoveg}\n`,
        ).blokkok,
      });
    }
  }
  for (const [kulcs, r] of regi) {
    if (!uj.has(kulcs)) {
      valtozasok.push({ horgony: r.horgony, cim: r.cim, tipus: "torolt", regi: r.szoveg, uj: null });
    }
  }
  return valtozasok;
}

export function szakaszDiffOsszegzes(valtozasok: SzakaszValtozas[]): SzakaszDiffOsszegzes {
  const o: SzakaszDiffOsszegzes = { modosult: 0, uj: 0, torolt: 0, hozzaadott_sor: 0, torolt_sor: 0 };
  for (const v of valtozasok) {
    o[v.tipus]++;
    for (const b of v.blokkok ?? []) {
      if (b.tipus === "uj") o.hozzaadott_sor += b.sorok.length;
      else if (b.tipus === "torolt") o.torolt_sor += b.sorok.length;
    }
    if (v.tipus === "uj") o.hozzaadott_sor += 1;
    if (v.tipus === "torolt") o.torolt_sor += 1;
  }
  return o;
}
