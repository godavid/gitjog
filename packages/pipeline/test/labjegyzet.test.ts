import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { labjegyzetekKiolvasasa, modositoBlokk, ujModositok } from "../src/labjegyzet.js";

const fixture = (nev: string) =>
  readFileSync(join(import.meta.dirname, "fixtures", `labjegyzet-${nev}.html`), "utf8");

const SAJAT = "2013-5-00-00";
const elozo = labjegyzetekKiolvasasa(fixture("elozo"));
const mostani = labjegyzetekKiolvasasa(fixture("mostani"));
/** a mostani állapotból csak a megadott lábjegyzetek, az előző állapothoz mérve */
const csak = (...idk: string[]) =>
  ujModositok(elozo, mostani.filter((l) => idk.includes(l.id)), SAJAT);

describe("labjegyzetekKiolvasasa", () => {
  it("id-t, sorszám nélküli szöveget és a linkek documentId-it adja", () => {
    expect(elozo).toHaveLength(3);
    expect(elozo[1]).toEqual({
      id: "fnr_10",
      szoveg:
        "A 2:42. § (1) bekezdése a 2013: CCLII. törvény 185. § (30) bekezdés a) pontja szerint módosított szöveg.",
      hivatkozottak: ["2013-252-00-00"],
    });
  });

  it("a #jogszabaly konténer lábjegyzet-hivatkozásait nem veszi lábjegyzetnek", () => {
    expect(mostani.map((l) => l.id)).toEqual([
      "fnr_1", "fnr_10", "fnr_11", "fnr_20", "fnr_21", "fnr_22", "fnr_23", "fnr_24",
    ]);
  });

  it("link nélküli lábjegyzetnél üres a hivatkozások listája", () => {
    expect(mostani.find((l) => l.id === "fnr_22")?.hivatkozottak).toEqual([]);
  });

  it("lábjegyzet nélküli HTML-re üres listát ad", () => {
    expect(labjegyzetekKiolvasasa("<html><body><p>szöveg</p></body></html>")).toEqual([]);
  });

  it("az előzmény csak az elvárt törvény és hatálynap oldaláról jöhet", () => {
    const vart = { documentId: "2099-1-00-00", megjeloles: "2099. évi I. törvény", datum: "2099-01-01" };
    const oldal = readFileSync(join(import.meta.dirname, "fixtures", "mini-alap.html"), "utf8");
    expect(labjegyzetekKiolvasasa(oldal, vart)).toEqual([]);
    expect(() => labjegyzetekKiolvasasa("<p>Hiba</p>", vart)).toThrow();
    expect(() => labjegyzetekKiolvasasa(oldal, { ...vart, datum: "2099-01-02" })).toThrow();
    expect(() => labjegyzetekKiolvasasa(oldal, { ...vart, documentId: SAJAT })).toThrow();
  });
});

describe("ujModositok", () => {
  it("az új, törvényre hivatkozó lábjegyzet a törvény kanonikus megjelölését adja", () => {
    expect(csak("fnr_20")).toEqual(["2021. évi XCV. törvény"]);
  });

  it("a változatlan lábjegyzet nem ad semmit (a szóköz-eltérés nem változás)", () => {
    expect(csak("fnr_1", "fnr_10")).toEqual([]);
  });

  it("az azonos id-jű, de megváltozott szövegű lábjegyzet újnak számít", () => {
    expect(csak("fnr_11")).toEqual(["2023. évi XXXIX. törvény"]);
  });

  it("a nem törvényre mutató link nem ad semmit", () => {
    expect(csak("fnr_21")).toEqual([]);
  });

  it("a link nélküli lábjegyzet nem ad semmit", () => {
    expect(csak("fnr_22")).toEqual([]);
  });

  it("a jogszabály saját documentId-ja nem ad semmit", () => {
    expect(csak("fnr_24")).toEqual([]);
  });

  it("egy lábjegyzet két törvénye mindkettőt adja, ismétlés nélkül, év és sorszám szerint", () => {
    expect(csak("fnr_23")).toEqual(["2013. évi CCLII. törvény", "2016. évi LXXVII. törvény"]);
  });

  it("a teljes állapot: minden új lábjegyzet törvénye egyszer, rendezve", () => {
    expect(ujModositok(elozo, mostani, SAJAT)).toEqual([
      "2013. évi CCLII. törvény",
      "2016. évi LXXVII. törvény",
      "2021. évi XCV. törvény",
      "2023. évi XXXIX. törvény",
    ]);
  });

  it("azonos állapotra üres az eredmény", () => {
    expect(ujModositok(mostani, mostani, SAJAT)).toEqual([]);
  });

  it("az éven belül sorszám szerint rendez, nem szövegként", () => {
    const uj = [{ id: "fnr_9", szoveg: "x", hivatkozottak: ["2013-252-00-00", "2013-5-00-00", "2013-30-00-00"] }];
    expect(ujModositok([], uj, "2000-1-00-00")).toEqual([
      "2013. évi V. törvény",
      "2013. évi XXX. törvény",
      "2013. évi CCLII. törvény",
    ]);
  });
});

describe("modositoBlokk", () => {
  it("érték nélkül üres: a commit-törzs a Forrás blokkal zárul", () => {
    expect(modositoBlokk([])).toBe("");
    expect(modositoBlokk([{ nev: "Ptk." }, { nev: "Btk.", modositok: [] }])).toBe("");
  });

  it("üres sor, címke, majd jogszabályonként egy sor; az érték nélküli jogszabály kimarad", () => {
    expect(
      modositoBlokk([
        { nev: "Ptk.", modositok: ["2013. évi CCLII. törvény", "2016. évi LXXVII. törvény"] },
        { nev: "Btk." },
        { nev: "2015. évi LIII. törvény", modositok: ["2025. évi LXVI. törvény"] },
      ]),
    ).toBe(
      "\n\nMódosította:\n" +
        "- Ptk.: 2013. évi CCLII. törvény, 2016. évi LXXVII. törvény\n" +
        "- 2015. évi LIII. törvény: 2025. évi LXVI. törvény",
    );
  });
});
