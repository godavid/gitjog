import "./teszt-feloldas.ts";
import assert from "node:assert/strict";
import { test } from "node:test";

const { szakaszApi } = await import("./api/szakasz.ts");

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

for (const datum of ["2024-06-30", undefined]) {
  test(`szakasz: a szöveg a visszaadott sha szövege, ha a HEAD már újabb (datum: ${datum})`, async (t) => {
    t.mock.method(globalThis, "fetch", async (url: string | URL | Request) => {
      const torzs = FAJLOK[String(url).replace("https://raw.githubusercontent.com/godavid/magyar-jog/", "")];
      return new Response(torzs ?? "nincs", { status: torzs === undefined ? 404 : 200 });
    });
    const valasz = await szakaszApi({ slug: "pelda", paragrafus: "1. §", datum });
    assert.ok("szoveg" in valasz);
    assert.equal(valasz.datum, "2024-01-01");
    assert.equal(valasz.sha, "aaa");
    assert.match(valasz.szoveg, /100 forint/);
    assert.doesNotMatch(valasz.szoveg, /999/);
  });
}
