import { describe, expect, it } from "vitest";
import { paragrafusFutamok, paragrafusKivag } from "../src/paragrafus";

const MD = `# 2013. évi CXXII. törvény
### II. Fejezet — A FÖLD
#### 6. Az elővásárlásra jogosultak sorrendje
18. § (1) A föld eladása esetén az alábbi sorrendben elővásárlási jog illeti meg:
- a) az államot

(2) A 18. § (1) bekezdés b) pontja szerinti földet használó földműves alatt…
19. § Az elővásárlási jog gyakorlása.
18/A. § Betűs paragrafus.
#### 7. Hatósági jóváhagyás
20. § Valami.`;

describe("paragrafusKivag", () => {
  it("a sor eleji § futamát vágja ki a következő §-ig, a tartalmazó heading horgonyával", () => {
    const r = paragrafusKivag(MD, "18. §");
    expect(r?.horgony).toBe("6-az-elovasarlasra-jogosultak-sorrendje");
    expect(r?.cim).toBe("6. Az elővásárlásra jogosultak sorrendje");
    expect(r?.szoveg.startsWith("18. § (1) A föld eladása")).toBe(true);
    expect(r?.szoveg).toContain("(2) A 18. § (1) bekezdés");
    expect(r?.szoveg).not.toContain("19. §");
  });
  it("szövegközi hivatkozás („a 18. § (1)”) nem számít §-kezdetnek", () => {
    expect(paragrafusKivag(MD, "19. §")?.szoveg).toBe("19. § Az elővásárlási jog gyakorlása.");
  });
  it("betűs § és heading-határ", () => {
    expect(paragrafusKivag(MD, "18/A. §")?.szoveg).toBe("18/A. § Betűs paragrafus.");
    expect(paragrafusKivag(MD, "20. §")?.horgony).toBe("7-hatosagi-jovahagyas");
  });
  it("a § előtti pont opcionális: „18 §” és „18.§” ugyanaz, mint „18. §”", () => {
    const kanonikus = paragrafusKivag(MD, "18. §")?.szoveg;
    expect(kanonikus?.startsWith("18. § (1) A föld eladása")).toBe(true);
    expect(paragrafusKivag(MD, "18 §")?.szoveg).toBe(kanonikus);
    expect(paragrafusKivag(MD, "18.§")?.szoveg).toBe(kanonikus);
    expect(paragrafusKivag(MD, "18/A §")?.szoveg).toBe("18/A. § Betűs paragrafus.");
  });
  it("sok szóközös bemenet lineáris időben fut (nincs ReDoS)", () => {
    const kezdet = performance.now();
    expect(paragrafusKivag(MD, `18${" ".repeat(100_000)}x`)).toBeUndefined();
    expect(paragrafusKivag(MD, `18${" ".repeat(100_000)}§`)?.paragrafus).toBe("18. §");
    expect(performance.now() - kezdet).toBeLessThan(500);
  });
  it("hiányzó §-ra undefined; a 1. § nem illeszkedik a 18. §-ra", () => {
    expect(paragrafusKivag(MD, "1. §")).toBeUndefined();
    expect(paragrafusKivag(MD, "8. §")).toBeUndefined();
  });
});

describe("paragrafusFutamok", () => {
  it("headingig vagy a következő §-ig tart, az első előfordulás nyer", () => {
    const md = [
      "# Törvény",
      "## Alcím",
      "bevezető sor",
      "1. § (1) Első.",
      "",
      "(2) Második.",
      "2/A. § Kettő per a.",
      "### 3. § [Címsoros]",
      "törzs",
      "6:4. § Hat.",
      "folytatás",
      "1. § Másodpéldány.",
      "ez már nem tartozik sehová",
      "10. §-ban foglaltak szerint",
    ].join("\n");
    expect([...paragrafusFutamok(md)].map(({ paragrafus, szoveg }) => ({ paragrafus, szoveg }))).toEqual([
      { paragrafus: "1. §", szoveg: "1. § (1) Első.\n(2) Második." },
      { paragrafus: "2/A. §", szoveg: "2/A. § Kettő per a." },
      { paragrafus: "6:4. §", szoveg: "6:4. § Hat.\nfolytatás" },
    ]);
    expect([...paragrafusFutamok("#### 6:272. § [Megbízás]\nszöveg")]).toEqual([]);
  });
  it("minden futam a paragrafusKivag() eredménye, horgonnyal és címmel", () => {
    for (const f of paragrafusFutamok(MD)) expect(paragrafusKivag(MD, f.paragrafus)).toEqual(f);
    expect([...paragrafusFutamok(MD)].map((f) => f.paragrafus)).toEqual(["18. §", "19. §", "18/A. §", "20. §"]);
  });
});
