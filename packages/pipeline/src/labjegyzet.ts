// A módosító törvények kiolvasása az njt lábjegyzeteiből. Tiszta modul: hálózat
// és fájl-I/O nélkül. A lábjegyzetek törzse csak az alap-HTML-ben áll, a
// #jogszabaly konténeren kívül, ezért a szoveg.md-be nem kerül be. Az njt-n a
// lábjegyzetek halmozódnak és az id-jük verziók között stabil, hatálydátumuk
// viszont nincs: egy időállapot módosítóit csak a dátum szerint megelőző
// állapothoz mért különbség adja meg.

import * as cheerio from "cheerio";
import { torvenyBejegyzes } from "./torvenylista-generalas.js";

export interface Labjegyzet {
  /** az njt elem-azonosítója (pl. `fnr_20865`) */
  id: string;
  /** a lábjegyzet szövege a sorszám nélkül, egységesített szóközökkel */
  szoveg: string;
  /** a lábjegyzet linkjeinek documentId-i, a szövegbeli sorrendben */
  hivatkozottak: string[];
}

/** a commit-üzenet `Módosította:` blokkjának egy sora */
export interface ModositoSor {
  nev: string;
  modositok?: string[];
}

const HIVATKOZAS_MINTA = /(?:^|\/)jogszabaly\/(\d+(?:-\d+)+)/;

/** Az alap-HTML lábjegyzetei. A megfogalmazás változó, ezért csak a link számít. */
export function labjegyzetekKiolvasasa(alapHtml: string): Labjegyzet[] {
  const $ = cheerio.load(alapHtml);
  const ki: Labjegyzet[] = [];
  $("div.footnote[id]").each((_, el) => {
    const hivatkozottak: string[] = [];
    $(el).find("a[href]").each((_, a) => {
      const id = $(a).attr("href")?.match(HIVATKOZAS_MINTA)?.[1];
      if (id) hivatkozottak.push(id);
    });
    ki.push({
      id: $(el).attr("id")!,
      szoveg: $(el).children().not("sup").text().replace(/\s+/g, " ").trim(),
      hivatkozottak,
    });
  });
  return ki;
}

/**
 * Az előző állapothoz képest új (id + szöveg szerint ott nem szereplő)
 * lábjegyzetek által hivatkozott törvények megjelölései: csak törvény, a
 * jogszabály önmaga nélkül, ismétlés nélkül, év és sorszám szerint rendezve.
 */
export function ujModositok(elozo: Labjegyzet[], mostani: Labjegyzet[], sajatDocumentId: string): string[] {
  const kulcs = (l: Labjegyzet) => `${l.id}\u0000${l.szoveg}`;
  const regiek = new Set(elozo.map(kulcs));
  const idk = new Set<string>();
  for (const l of mostani) {
    if (regiek.has(kulcs(l))) continue;
    for (const id of l.hivatkozottak) {
      if (id !== sajatDocumentId && torvenyBejegyzes(id)) idk.add(id);
    }
  }
  return [...idk]
    .sort((a, b) => {
      const pa = a.split("-");
      const pb = b.split("-");
      return Number(pa[0]) - Number(pb[0]) || Number(pa[1]) - Number(pb[1]);
    })
    .map((id) => torvenyBejegyzes(id)!.megjeloles);
}

/**
 * A commit-üzenet törzsének `Módosította:` blokkja, a `Forrás (njt):` blokk
 * után fűzve: üres sor, a címke, majd jogszabályonként egy sor. Üres szöveg, ha
 * egyik jogszabályhoz sincs érték.
 */
export function modositoBlokk(sorok: ModositoSor[]): string {
  const ertekesek = sorok.filter((s) => s.modositok?.length);
  if (ertekesek.length === 0) return "";
  return `\n\nMódosította:\n${ertekesek.map((s) => `- ${s.nev}: ${s.modositok!.join(", ")}`).join("\n")}`;
}
