import { describe, expect, it } from "vitest";
import { AGENTS_MD, DISCLAIMER_MD, LICENSE_HU_MD, LICENSE_TXT, README_MD } from "../src/sablonok.js";

describe("AGENTS_MD (az adat-repo agent-útmutatója)", () => {
  it("nem állítja, hogy a HEAD a hatályos állapot", () => {
    expect(AGENTS_MD).not.toContain("HEAD = current state");
  });
  it("nem állítja, hogy egy commit egy időállapot", () => {
    expect(AGENTS_MD).not.toContain("One commit = one point-in-time");
  });
  it("az index méretét nem 4+ MB-nak mondja", () => {
    expect(AGENTS_MD).not.toContain("4+ MB");
  });
  it("nem nevezi a blobless klónt shallow-nak", () => {
    expect(AGENTS_MD).not.toContain("shallow history is fine");
  });
  it("kimondja, hogy a history nem dátum szerint rendezett", () => {
    expect(AGENTS_MD).toContain("History is not date-ordered");
  });
  it("leírja az opaque kurzort", () => {
    expect(AGENTS_MD).toContain("kovetkezo_felveve_utan");
  });
  it("leírja az opcionális modositok mezőt és a Módosította blokkot", () => {
    expect(AGENTS_MD).toContain("[{datum, verzio, sha, modositok?}]");
    expect(AGENTS_MD).toContain("`Módosította:`");
    expect(AGENTS_MD).toContain("absent when unknown");
  });
  it("már nem állítja, hogy a módosító törvény nincs rögzítve", () => {
    expect(AGENTS_MD).not.toMatch(/amending act[^.]*is \*\*not\*\* recorded/);
    expect(AGENTS_MD).not.toContain("Which amending act caused a change is not recorded");
  });
  it("van karbantartási szakasza", () => {
    expect(AGENTS_MD).toContain("Maintaining this repository");
  });
});

describe("README_MD, LICENSE_TXT, LICENSE_HU_MD (backfill-magok)", () => {
  it("a README nem ad reflog-receptet (a main@{dátum} csak figyelmeztetésként szerepelhet)", () => {
    expect(README_MD).not.toContain("git diff 'main@{");
    expect(README_MD).not.toMatch(/^[^#\n]*main@\{[^}]*\}[^\n]*\n/m);
  });
  it("a README formátumsora leírja a modositok mezőt és a Módosította blokkot", () => {
    expect(README_MD).toContain("[{datum, verzio, sha, modositok?}]");
    expect(README_MD).toContain("`Módosította:`");
  });
  it("a LICENSE a CC0 hivatalos szövege", () => {
    expect(LICENSE_TXT.startsWith("Creative Commons Legal Code")).toBe(true);
  });
  it("van magyar licenc-magyarázat", () => {
    expect(LICENSE_HU_MD.length).toBeGreaterThan(0);
  });
});

describe("hiteles jogforrás: csak a Magyar Közlöny (Jat. 25. § (1))", () => {
  const magyar = { README_MD, DISCLAIMER_MD, LICENSE_HU_MD };
  for (const [nev, szoveg] of Object.entries(magyar)) {
    it(`${nev}: a Nemzeti Jogszabálytárt nem nevezi hitelesnek, a Magyar Közlönyt igen`, () => {
      const egysorban = szoveg.replace(/\s+/g, " ");
      expect(egysorban).toContain("Magyar Közlöny");
      expect(egysorban).not.toMatch(/(njt\.jog\.gov\.hu|Nemzeti Jogszabálytár)\)? és a Magyar Közlöny/);
    });
  }
  it("a LICENSE_HU_MD és a DISCLAIMER_MD kimondja: hiteles forrás kizárólag a Magyar Közlöny", () => {
    for (const szoveg of [LICENSE_HU_MD, DISCLAIMER_MD]) {
      expect(szoveg.replace(/\s+/g, " ")).toContain("Hiteles forrás kizárólag a Magyar Közlöny");
    }
  });
  it("a README és a DISCLAIMER a Jat. 25. § (1) és 29. § szakaszra hivatkozik", () => {
    for (const szoveg of [README_MD, DISCLAIMER_MD]) {
      const egysorban = szoveg.replace(/\s+/g, " ");
      expect(egysorban).toContain("25. § (1) bekezdés");
      expect(egysorban).toContain("29. §-a");
    }
  });
  it("az AGENTS_MD sem nevezi hitelesnek az njt-t", () => {
    const egysorban = AGENTS_MD.replace(/\s+/g, " ");
    expect(egysorban).not.toContain("the authentic text is there and in Magyar Közlöny");
    expect(egysorban).toContain("only the Magyar Közlöny");
    expect(egysorban).toContain("§ 25(1)");
  });
});
