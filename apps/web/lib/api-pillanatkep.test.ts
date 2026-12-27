import "./teszt-feloldas.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const { szakaszApi } = await import("./api/szakasz.ts");
const { getSzovegAllapotokkal } = await import("./adat.ts");
const { GET: szovegMd } = await import("../app/jogszabaly/[slug]/szoveg.md/route.ts");

const szoveg = (dij: number) => `# Példa törvény\n\n## 1. §\n\n(1) A díj ${dij} forint.\n`;

// Push utáni helyzet: az adat-cache még a régi állapotlistát adja, a HEAD már új.
const FAJLOK: Record<string, string> = {
  "main/index/jogszabalyok.json": JSON.stringify([
    { slug: "pelda", documentId: "2024-1-00-00", megjeloles: "2024. évi I. törvény", cim: "Példa", rovidites: null },
  ]),
  "main/jogszabalyok/pelda/allapotok.json": JSON.stringify([{ datum: "2024-01-01", verzio: 1, sha: "aaa" }]),
  "main/jogszabalyok/pelda/szoveg.md": szoveg(999),
  "aaa/jogszabalyok/pelda/szoveg.md": szoveg(100),
};

async function adatRepo(url: string | URL | Request) {
  const torzs = FAJLOK[String(url).replace("https://raw.githubusercontent.com/godavid/magyar-jog/", "")];
  return new Response(torzs ?? "nincs", { status: torzs === undefined ? 404 : 200 });
}

for (const datum of ["2024-06-30", undefined]) {
  test(`szakasz: a szöveg a visszaadott sha szövege, ha a HEAD már újabb (datum: ${datum})`, async (t) => {
    t.mock.method(globalThis, "fetch", adatRepo);
    const valasz = await szakaszApi({ slug: "pelda", paragrafus: "1. §", datum });
    assert.ok("szoveg" in valasz);
    assert.equal(valasz.datum, "2024-01-01");
    assert.equal(valasz.sha, "aaa");
    assert.match(valasz.szoveg, /100 forint/);
    assert.doesNotMatch(valasz.szoveg, /999/);
  });
}

test("szoveg.md: a fejléc dátuma alatt annak az időállapotnak a szövege áll, ha a HEAD már újabb", async (t) => {
  t.mock.method(globalThis, "fetch", adatRepo);
  const valasz = await szovegMd(new Request("https://pelda.invalid"), { params: Promise.resolve({ slug: "pelda" }) });
  const md = await valasz.text();
  assert.match(md, /Hatályos állapot: 2024-01-01, 1 időállapotból/);
  assert.match(md, /100 forint/);
  assert.doesNotMatch(md, /999/);
});

// A jogszabály-oldal (TSX, `node --test` alatt nem tölthető be) ugyanezt a függvényt hívja.
test("getSzovegAllapotokkal: a szöveg a lista utolsó állapotáé, üres listánál nincs szöveg", async (t) => {
  t.mock.method(globalThis, "fetch", adatRepo);
  const pelda = await getSzovegAllapotokkal("pelda");
  assert.equal(pelda.allapotok.at(-1)?.datum, "2024-01-01");
  assert.match(pelda.szoveg ?? "", /100 forint/);
  assert.deepEqual(await getSzovegAllapotokkal("nincs-ilyen"), { allapotok: [], szoveg: null });
});
