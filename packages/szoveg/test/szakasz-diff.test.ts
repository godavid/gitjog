import { describe, expect, it } from "vitest";
import { szakaszDiff, szakaszDiffOsszegzes } from "../src/szakasz-diff";

const REGI = "# T\n## 1. §\nalfa\n## 2. §\nbéta\n## 3. §\ngamma";

describe("szakaszDiff", () => {
  it("csak az eltérő §-okat adja vissza, típussal", () => {
    const uj = "# T\n## 1. §\nalfa\n## 2. §\nbéta módosítva\n## 4. §\ndelta";
    const v = szakaszDiff(REGI, uj);
    expect(v.map((x) => [x.horgony, x.tipus])).toEqual([
      ["2-sz", "modosult"],
      ["4-sz", "uj"],
      ["3-sz", "torolt"],
    ]);
    expect(v[0]!.regi).toBe("béta");
    expect(v[0]!.uj).toBe("béta módosítva");
    expect(v[0]!.blokkok?.some((b) => b.tipus === "uj")).toBe(true);
    expect(v[1]).toMatchObject({ regi: null, uj: "delta" });
    expect(v[2]).toMatchObject({ regi: "gamma", uj: null });
  });
  it("azonos szövegre üres", () => {
    expect(szakaszDiff(REGI, REGI)).toEqual([]);
  });
  it("heading nélküli (üres horgonyú) darabokat sorrend szerint párosít", () => {
    const v = szakaszDiff("# T\nelső\nmásodik", "# T\nelső\nharmadik");
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ horgony: "", tipus: "modosult" });
  });
  it("egy hosszú § egyetlen módosult sora csak a saját blokkját adja, a sorszámok a valódi változást számolják", () => {
    const regi = "# T\n## 1. §\n(1) első\n(2) második\n(3) harmadik\n## 2. §\nx";
    const uj = "# T\n## 1. §\n(1) első\n(2) második módosítva\n(3) harmadik\n## 2. §\nx";
    const v = szakaszDiff(regi, uj);
    expect(v).toHaveLength(1);
    expect(v[0]!.blokkok).toEqual([
      { tipus: "kontextus", sorok: ["(1) első"] },
      { tipus: "torolt", sorok: ["(2) második"] },
      { tipus: "uj", sorok: ["(2) második módosítva"] },
      { tipus: "kontextus", sorok: ["(3) harmadik"] },
    ]);
    // a regi/uj mező változatlanul egysoros szöveg
    expect(v[0]!.regi).toBe("(1) első (2) második (3) harmadik");
    expect(szakaszDiffOsszegzes(v)).toMatchObject({ modosult: 1, hozzaadott_sor: 1, torolt_sor: 1 });
  });
  it("a § végére fűzött vagy onnan törölt bekezdés nem jelöli át az utolsó változatlan sort", () => {
    const rovid = "# T\n## 1. §\n(1) első\n(2) második\n## 2. §\nx";
    const hosszu = "# T\n## 1. §\n(1) első\n(2) második\n(3) harmadik\n## 2. §\nx";
    const hozzaadva = szakaszDiff(rovid, hosszu);
    expect(hozzaadva[0]!.blokkok).toEqual([
      { tipus: "kontextus", sorok: ["(1) első", "(2) második"] },
      { tipus: "uj", sorok: ["(3) harmadik"] },
    ]);
    expect(szakaszDiffOsszegzes(hozzaadva)).toMatchObject({ hozzaadott_sor: 1, torolt_sor: 0 });
    const torolve = szakaszDiff(hosszu, rovid);
    expect(torolve[0]!.blokkok).toEqual([
      { tipus: "kontextus", sorok: ["(1) első", "(2) második"] },
      { tipus: "torolt", sorok: ["(3) harmadik"] },
    ]);
    expect(szakaszDiffOsszegzes(torolve)).toMatchObject({ hozzaadott_sor: 0, torolt_sor: 1 });
  });
  it("összegzés", () => {
    const uj = "# T\n## 1. §\nalfa\n## 2. §\nbéta módosítva\n## 4. §\ndelta";
    expect(szakaszDiffOsszegzes(szakaszDiff(REGI, uj))).toMatchObject({ modosult: 1, uj: 1, torolt: 1 });
  });
});
