import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { borderekKiolvasasa } from "../src/crawl.js";
import { parsolSnapshot, szovegTisztitas } from "../src/parse.js";
import { markdownGeneralas } from "../src/normalize.js";

const FIXTURES = join(import.meta.dirname, "fixtures");

describe("szovegTisztitas", () => {
  it("NBSP-t és szóköz-sorozatot normalizál, trimmel", () => {
    expect(szovegTisztitas("  a b   c \n d ")).toBe("a b c d");
  });
});

describe("borderekKiolvasasa", () => {
  it("start és opcionális last attribútumot olvas", () => {
    const html =
      '<div class="pH borderStart" data-show-order="60" data-b-n="1"></div>' +
      '<div class="pH borderStart" data-show-order="120" data-last-show-order="147"></div>';
    expect(borderekKiolvasasa(html)).toEqual([{ start: 60 }, { start: 120, last: 147 }]);
  });
});

describe("mini fixture (hálózat és cache nélkül)", () => {
  it("a parse+normalize pontosan az elvárt markdownt adja", async () => {
    const alapHtml = await readFile(join(FIXTURES, "mini-alap.html"), "utf8");
    const blokkHtml = await readFile(join(FIXTURES, "mini-blokk.html"), "utf8");
    const elvart = await readFile(join(FIXTURES, "mini-elvart.md"), "utf8");
    const p = parsolSnapshot({ alapHtml, blokkHtml }, "2099-1-00-00");
    expect(p.megjeloles).toBe("2099. évi I. törvény");
    expect(p.cim).toBe("a tesztelésről");
    expect(p.hatalyDatum).toBe("2099-01-01");
    expect(p.ismeretlenOsztalyok).toEqual([]);
    expect(markdownGeneralas(p)).toBe(elvart);
  });

  it("a számozott pontot idézeten belül is listaként őrzi meg", () => {
    const alapHtml = `
      <h1 id="sc2099-1-00-00-1" class="jogszabalyMainTitle">2099. évi I. törvény</h1>
      <div id="sc2099-1-00-00-2" class="pont"><p><span class="jel">1.</span> Első</p></div>
      <div id="sc2099-1-00-00-3" class="pont idezet"><p><span class="jel">9.</span> Idézett</p></div>`;
    const p = parsolSnapshot({ alapHtml, blokkHtml: "" }, "2099-1-00-00");
    expect(p.ismeretlenOsztalyok).toEqual([]);
    expect(markdownGeneralas(p)).toContain("- 1. Első\n- 9. Idézett");
  });

  it("az aláírásblokkot kihagyja az alap- és a blokk-HTML-ből is", () => {
    const alairas = (seq: number, nev: string) =>
      `<div id="sc2099-1-00-00-${seq}" class="alairas pslice"><div class="TABLE"><table><tbody>
        <tr><td><p><i>${nev}</i> s. k.,<br>köztársasági elnök</p></td></tr></tbody></table></div></div>`;
    const alapHtml = `
      <h1 id="sc2099-1-00-00-1" class="jogszabalyMainTitle">2099. évi I. törvény</h1>
      <div id="sc2099-1-00-00-2" class="bekezdes"><p>Első.</p></div>${alairas(3, "Alap Aláíró")}`;
    const blokkHtml = `${alairas(4, "Blokk Aláíró")}
      <div id="sc2099-1-00-00-5" class="mellekletCimke"><p>1. melléklet</p></div>`;
    const p = parsolSnapshot({ alapHtml, blokkHtml }, "2099-1-00-00");
    expect(p.ismeretlenOsztalyok).toEqual([]);
    expect(markdownGeneralas(p)).toBe("# 2099. évi I. törvény\n\nElső.\n\n### 1. melléklet\n");
  });

  it("determinisztikus: kétszeri futás byte-azonos", async () => {
    const alapHtml = await readFile(join(FIXTURES, "mini-alap.html"), "utf8");
    const blokkHtml = await readFile(join(FIXTURES, "mini-blokk.html"), "utf8");
    const md1 = markdownGeneralas(parsolSnapshot({ alapHtml, blokkHtml }, "2099-1-00-00"));
    const md2 = markdownGeneralas(parsolSnapshot({ alapHtml, blokkHtml }, "2099-1-00-00"));
    expect(md1).toBe(md2);
  });
});

// Golden hashek valós njt-snapshotokra: a nyilvános törvényszöveg gzip-elt
// másolata a fixtures/golden/ alatt van, ezért hálózat és lemez-cache nélkül,
// CI-ben is futnak; hiányzó snapshot = piros teszt. Ha a parser/normalizáló
// szándékosan változik, a hasheket a hibakimenet kapott értékére kell átírni.
const GOLDEN: { nev: string; documentId: string; verzio: number; sha256: string }[] = [
  { nev: "Ptk. v44", documentId: "2013-5-00-00", verzio: 44, sha256: "02474bb035a17d59aeb7b4fb04beb71f33e84b86038b9a7cf608122e430bbbe7" },
  { nev: "Btk. v82", documentId: "2012-100-00-00", verzio: 82, sha256: "e41978c3c9bde87dab52e1a1b412c54063f0d8303d26004794218c9768121ba0" },
  { nev: "Mt. v38", documentId: "2012-1-00-00", verzio: 38, sha256: "32b9c855d9259aeb108420ba2aa0432c062b37d15be46c6862cd8d087ae3ce0d" },
  { nev: "Alaptörvény v26", documentId: "2011-4301-02-00", verzio: 26, sha256: "746c6f53936daa9a03c0861c5e91d2c2b6f48e014678afb02709c3036b1352fe" },
];

async function goldenHtml(documentId: string, fajl: string): Promise<string> {
  return gunzipSync(await readFile(join(FIXTURES, "golden", documentId, `${fajl}.gz`))).toString("utf8");
}

describe("golden hashek (valós snapshotok)", () => {
  for (const g of GOLDEN) {
    it(g.nev, async () => {
      const s = {
        alapHtml: await goldenHtml(g.documentId, `${g.verzio}.html`),
        blokkHtml: await goldenHtml(g.documentId, `${g.verzio}.blocks.html`),
      };
      const p = parsolSnapshot(s, g.documentId);
      expect(p.ismeretlenOsztalyok).toEqual([]);
      const md = markdownGeneralas(p);
      expect(createHash("sha256").update(md).digest("hex")).toBe(g.sha256);
    }, 60_000); // a Ptk. 2,8 MB HTML-jének feldolgozása lassú runneren túllépheti az 5 s-os alapkorlátot
  }
});
