// A `valtozasok` cursora nem léphet túl olyan naplósoron, amelynek a tételét a
// kliens nem kapta meg hiánytalanul (#136). Az adat-cache és a friss olvasás a
// `fetch` `cache: "no-store"` beállításán válik szét: a cache-elt kérés a régi
// fájlt kapja, a friss az újat.
import "./teszt-feloldas.ts";
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";

const { valtozasokApi } = await import("./api/valtozasok.ts");

const MOST = Date.parse("2026-12-27T04:00:00Z");
const szoveg = (dij: number) => `# Példa törvény\n\n## 1. §\n\n(1) A díj ${dij} forint.\n`;
const tetel = (slug: string) => ({
  slug, documentId: "2024-1-00-00", megjeloles: "2024. évi I. törvény", cim: "Példa", rovidites: null,
});
const REGI = { datum: "2024-01-01", verzio: 1, sha: "aaa" };
const UJ = { datum: "2026-12-01", verzio: 2, sha: "bbb" };
const sor = (felveve: string, slug = "pelda", sha = "bbb") =>
  `${JSON.stringify({ felveve, slug, datum: UJ.datum, sha })}\n`;
const FRISS_SOR = "2026-12-27T03:30:00Z";
const CURSOR = "2026-12-26T00:00:00Z";

type Fajlok = Record<string, string | undefined>;

function alap(felveve = FRISS_SOR): Fajlok {
  return {
    "main/index/jogszabalyok.json": JSON.stringify([tetel("pelda")]),
    "main/jogszabalyok/pelda/allapotok.json": JSON.stringify([REGI, UJ]),
    "main/index/felvetel/2026-12.jsonl": sor(felveve),
    "aaa/jogszabalyok/pelda/szoveg.md": szoveg(100),
    "bbb/jogszabalyok/pelda/szoveg.md": szoveg(999),
  };
}

/** `elavult`: amit a cache-elt kérés a `friss` fájlok helyett még kap */
function adatRepo(t: TestContext, friss: Fajlok, elavult: Fajlok = {}) {
  t.mock.timers.enable({ apis: ["Date"], now: MOST });
  t.mock.method(globalThis, "fetch", async (url: string | URL | Request, init?: RequestInit) => {
    const ut = String(url).replace("https://raw.githubusercontent.com/godavid/magyar-jog/", "");
    const torzs = init?.cache !== "no-store" && ut in elavult ? elavult[ut] : friss[ut];
    return new Response(torzs ?? "nincs", { status: torzs === undefined ? 404 : 200 });
  });
}

const regiLista = { "main/jogszabalyok/pelda/allapotok.json": JSON.stringify([REGI]) };

async function teljesTetel(cursor = CURSOR) {
  const valasz = await valtozasokApi({ felveve_utan: cursor });
  assert.equal(valasz.tetelek.length, 1);
  const [egy] = valasz.tetelek;
  assert.equal(egy!.elozo_datum, REGI.datum);
  assert.equal(egy!.erintett_szakaszok.length, 1);
  assert.match(egy!.erintett_szakaszok[0]!.uj!, /999 forint/);
  assert.ok(egy!.diff_url);
  return valasz;
}

test("elavult állapotlista: a friss naplósor teljes tételt ad", async (t) => {
  adatRepo(t, alap(), regiLista);
  await teljesTetel();
});

test("ha a friss lista sem ismeri még az állapotot, a kérés 503, a cursor nem lép", async (t) => {
  adatRepo(t, { ...alap(), ...regiLista });
  await assert.rejects(valtozasokApi({ felveve_utan: CURSOR }), { status: 503 });
});

test("ha az állapot szövege még nem olvasható, a kérés 503", async (t) => {
  adatRepo(t, { ...alap(), "bbb/jogszabalyok/pelda/szoveg.md": undefined });
  await assert.rejects(valtozasokApi({ felveve_utan: CURSOR }), { status: 503 });
});

test("egy napnál régebbi, az adatból visszavont sor nem akasztja meg a cursort", async (t) => {
  adatRepo(t, { ...alap("2026-12-25T03:30:00Z"), ...regiLista });
  const valasz = await valtozasokApi({ felveve_utan: "2026-12-24T00:00:00Z" });
  assert.deepEqual(valasz.tetelek, []);
  assert.match(valasz.kovetkezo_felveve_utan!, /^2026-12-25T03:30:00Z_pelda_/);
});

test("azonos dátum új sha-val: a sor commitjának szövege jön, nem az elavult listáé", async (t) => {
  const regiSha = { ...UJ, sha: "ccc" };
  adatRepo(
    t,
    { ...alap(), "ccc/jogszabalyok/pelda/szoveg.md": szoveg(500) },
    { "main/jogszabalyok/pelda/allapotok.json": JSON.stringify([REGI, regiSha]) },
  );
  await teljesTetel();
});

test("a lista sha-ja utóbb változott (HEAD-helyreállítás): a sor így is kimegy", async (t) => {
  adatRepo(t, {
    ...alap(),
    "main/jogszabalyok/pelda/allapotok.json": JSON.stringify([REGI, { ...UJ, sha: "ddd" }]),
  });
  await teljesTetel();
});

test("a cache-elt jogszabálylistából még hiányzó új törvény sora sem marad ki", async (t) => {
  adatRepo(t, alap(), { "main/index/jogszabalyok.json": "[]" });
  await teljesTetel();
});

test("az előző hónap elavult naplója nem ugrasztja át a sorait", async (t) => {
  const novemberi = "2026-11-30T03:30:00Z";
  adatRepo(
    t,
    {
      ...alap(),
      "main/index/felvetel/2026-11.jsonl": sor(novemberi),
      "main/index/felvetel/2026-12.jsonl": sor(FRISS_SOR, "masik"),
      "main/index/jogszabalyok.json": JSON.stringify([tetel("pelda"), tetel("masik")]),
      "main/jogszabalyok/masik/allapotok.json": JSON.stringify([REGI, UJ]),
      "aaa/jogszabalyok/masik/szoveg.md": szoveg(100),
      "bbb/jogszabalyok/masik/szoveg.md": szoveg(999),
    },
    { "main/index/felvetel/2026-11.jsonl": "" },
  );
  const valasz = await valtozasokApi({ felveve_utan: "2026-11-29T00:00:00Z" });
  assert.deepEqual(valasz.tetelek.map((x) => x.slug), ["pelda", "masik"]);
});

test("ha a friss jogszabálylista sem ismeri még az új törvényt, a cursor nem ugorja át", async (t) => {
  adatRepo(t, {
    ...alap(),
    "main/index/felvetel/2026-12.jsonl": sor(FRISS_SOR) + sor(FRISS_SOR, "zebra"),
    "main/index/jogszabalyok.json": JSON.stringify([tetel("zebra")]),
    "main/jogszabalyok/zebra/allapotok.json": JSON.stringify([REGI, UJ]),
    "aaa/jogszabalyok/zebra/szoveg.md": szoveg(100),
    "bbb/jogszabalyok/zebra/szoveg.md": szoveg(999),
  });
  await assert.rejects(valtozasokApi({ felveve_utan: CURSOR }), { status: 503 });
});

test("egy napnál régebbi, ismeretlen jogszabályú sor kimarad", async (t) => {
  adatRepo(t, { ...alap("2026-12-25T03:30:00Z"), "main/index/jogszabalyok.json": "[]" });
  const valasz = await valtozasokApi({ felveve_utan: "2026-12-24T00:00:00Z" });
  assert.deepEqual(valasz.tetelek, []);
});
