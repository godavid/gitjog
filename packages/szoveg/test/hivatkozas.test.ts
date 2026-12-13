import { describe, expect, it } from "vitest";
import { hivatkozasokKeres, hivatkozasParse, paragrafusHorgony, szakaszKeres } from "../src/hivatkozas";
import { szakaszokraBont } from "../src/szakaszok";

describe("hivatkozasParse", () => {
  it("megjelölést documentId-re old fel", () => {
    expect(hivatkozasParse("2013. évi CXXII. törvény")).toEqual({
      documentId: "2013-122-00-00",
      megjeloles: "2013. évi CXXII. törvény",
    });
  });
  it("laza írásmódot is elfogad (kisbetű, tv., hiányzó pont)", () => {
    expect(hivatkozasParse("2013 évi cxxii tv")?.documentId).toBe("2013-122-00-00");
  });
  it("megjelölés + § együtt", () => {
    expect(hivatkozasParse("2013. évi CXXII. törvény 18. §")).toEqual({
      documentId: "2013-122-00-00",
      megjeloles: "2013. évi CXXII. törvény",
      paragrafus: "18. §",
    });
  });
  it("rövidítés + könyv:§ alak", () => {
    expect(hivatkozasParse("Ptk. 6:272. §")).toEqual({ rovidites: "Ptk", paragrafus: "6:272. §" });
  });
  it("betűs § (18/A) és kétszavas rövidítés", () => {
    expect(hivatkozasParse("Áfa tv. 18/a. §")).toEqual({ rovidites: "Áfa tv", paragrafus: "18/A. §" });
  });
  it("csak rövidítés", () => {
    expect(hivatkozasParse("Fftv.")).toEqual({ rovidites: "Fftv" });
  });
  it("szabad szöveg nem hivatkozás", () => {
    expect(hivatkozasParse("termőföld elővásárlási jog")).toBeNull();
    expect(hivatkozasParse("")).toBeNull();
  });
  it("§ önmagában (jogszabály nélkül) nem feloldható", () => {
    expect(hivatkozasParse("18. §")).toBeNull();
  });
  it("természetes nyelvű mondat, amely „évi” + római betűvel kezdődő szóval indul, nem hivatkozás", () => {
    expect(hivatkozasParse("2012. évi igazságügyi változások")).toBeNull();
    expect(hivatkozasParse("2013. évi vagyonjogi módosítások")).toBeNull();
    expect(hivatkozasParse("2013 évi lakásügyi törvény")).toBeNull();
    // a valódi megjelölés továbbra is felismerhető, szóhatárral is
    expect(hivatkozasParse("2012. évi I. törvény")?.documentId).toBe("2012-1-00-00");
    expect(hivatkozasParse("2013 évi cxxii tv")?.documentId).toBe("2013-122-00-00");
    expect(hivatkozasParse("2013. évi CXXII.")?.documentId).toBe("2013-122-00-00");
  });
  it("hibás római számra nem dob, null-t ad", () => {
    expect(hivatkozasParse("2013. évi VVVV. törvény")).toBeNull();
  });
});

describe("szakaszKeres", () => {
  const sz = szakaszokraBont(
    "## 1. § [Alap]\na\n## 18. § [Elővásárlás]\nb\n## 18/A. §\nc\n## 180. §\nd\n#### 6:272. § [Megbízás]\ne",
  );
  it("a § a heading-horgony előtagja szerint talál, nem szöveg szerint", () => {
    expect(szakaszKeres(sz, "18. §")?.szoveg).toBe("b");
    expect(szakaszKeres(sz, "180. §")?.szoveg).toBe("d");
    expect(szakaszKeres(sz, "18/A. §")?.szoveg).toBe("c");
    expect(szakaszKeres(sz, "6:272. §")?.szoveg).toBe("e");
  });
  it("hiányzó §-ra undefined", () => {
    expect(szakaszKeres(sz, "99. §")).toBeUndefined();
  });
  it("a történethez megtartja a bekezdéshatárokat, az indexhez szóközt használ", () => {
    const md = "#### 18. §\n(1) Első.\n\n(2) Második.";
    expect(szakaszKeres(szakaszokraBont(md, "\n"), "18. §")?.szoveg).toBe("(1) Első.\n(2) Második.");
    expect(szakaszKeres(szakaszokraBont(md), "18. §")?.szoveg).toBe("(1) Első. (2) Második.");
  });
});

describe("hivatkozasParse — hosszú bemenet", () => {
  it("hosszú számsoron is gyors (nincs négyzetes visszalépés)", () => {
    const kezdet = performance.now();
    hivatkozasParse("9".repeat(50_000));
    expect(performance.now() - kezdet).toBeLessThan(200);
  });
});

describe("hivatkozasokKeres", () => {
  /** a találatok a szövegből kivágott darabbal együtt — a tartomány így olvasható */
  const talalatok = (szoveg: string) =>
    hivatkozasokKeres(szoveg).map((t) => ({ darab: szoveg.slice(t.kezdet, t.veg), ...t.hivatkozas }));

  it("megjelölés § nélkül", () => {
    expect(talalatok("Lásd a 2013. évi V. törvény rendelkezéseit.")).toEqual([
      { darab: "2013. évi V. törvény", documentId: "2013-5-00-00", megjeloles: "2013. évi V. törvény" },
    ]);
  });

  it("megjelölés §-sal egyetlen találat; a rag kívül marad", () => {
    expect(talalatok("a 2013. évi V. törvény 6:272. §-a szerint")).toEqual([
      {
        darab: "2013. évi V. törvény 6:272. §",
        documentId: "2013-5-00-00",
        megjeloles: "2013. évi V. törvény",
        paragrafus: "6:272. §",
      },
    ]);
  });

  it("ragozott megjelölés: a rag kívül marad, a mögötte álló § nem csupasz találat", () => {
    expect(talalatok("a 2013. évi V. törvényben, illetve a 2013. évi V. törvénynek 12. §-ában")).toEqual([
      { darab: "2013. évi V. törvény", documentId: "2013-5-00-00", megjeloles: "2013. évi V. törvény" },
      { darab: "2013. évi V. törvény", documentId: "2013-5-00-00", megjeloles: "2013. évi V. törvény" },
    ]);
  });

  it("rövidítés + § (könyv:§ és betűs § alak, kétszavas rövidítés)", () => {
    expect(talalatok("A Ptk. 6:272. §-a és az Áfa tv. 18/a. §-ában foglaltak")).toEqual([
      { darab: "Ptk. 6:272. §", rovidites: "Ptk", paragrafus: "6:272. §" },
      { darab: "Áfa tv. 18/a. §", rovidites: "Áfa tv", paragrafus: "18/A. §" },
    ]);
  });

  it("csupasz §: csak paragrafus, a bekezdés és a rag kívül marad", () => {
    expect(talalatok("a 12. § (3) bekezdése és a 18/A. §-ban, valamint Az 5. § szerint")).toEqual([
      { darab: "12. §", paragrafus: "12. §" },
      { darab: "18/A. §", paragrafus: "18/A. §" },
      { darab: "5. §", paragrafus: "5. §" },
    ]);
  });

  it("más jogforrás utáni § nem csupasz találat", () => {
    expect(talalatok("a 368/2011. (XII. 31.) Korm. rendelet 5. §-a")).toEqual([]);
    expect(talalatok("az 1/2020. Korm. határozat 3. §-a, a rendeletnek 4. §-a")).toEqual([]);
    expect(talalatok("a 2006/112/EK irányelv 9. §-a")).toEqual([]);
    expect(talalatok("a polgári perrendtartásról szóló törvény 7. §-a")).toEqual([]);
    expect(talalatok("a tv. 7. §-a")).toEqual([]);
    expect(talalatok("az 1979. évi 13. tvr. 12. §-a")).toEqual([]);
    expect(talalatok("a rendeletnek a 7. §-a")).toEqual([]);
    expect(talalatok("a Vhr. a 7. §-ában")).toEqual([]);
    // hibás római szám: a megjelölés nem értelmezhető, a § mégsem a jelen törvényé
    expect(talalatok("a 2013. évi VVVV. törvény 7. §-a")).toEqual([]);
  });

  it("„e törvény 12. §-a” csupasz találat", () => {
    expect(talalatok("e törvény 12. §-a")).toEqual([{ darab: "12. §", paragrafus: "12. §" }]);
    expect(talalatok("E törvény 6:1. §-ában")).toEqual([{ darab: "6:1. §", paragrafus: "6:1. §" }]);
  });

  it("ismeretlen rövidítés is rövidítés marad, nem csupasz § (a hívó oldja fel)", () => {
    expect(talalatok("a Vhr. 12. §-a és a Ptk 13. §-a")).toEqual([
      { darab: "Vhr. 12. §", rovidites: "Vhr", paragrafus: "12. §" },
      { darab: "Ptk 13. §", rovidites: "Ptk", paragrafus: "13. §" },
    ]);
  });

  it("a láncolt § örökli az előző § jogforrását", () => {
    expect(talalatok("a Ptk. 6:272. §-a és 6:273. §-a, valamint e törvény 3. §-a")).toEqual([
      { darab: "Ptk. 6:272. §", rovidites: "Ptk", paragrafus: "6:272. §" },
      { darab: "6:273. §", rovidites: "Ptk", paragrafus: "6:273. §" },
      { darab: "3. §", paragrafus: "3. §" },
    ]);
    expect(talalatok("a Korm. rendelet 5. § (1) bekezdése és a 6. §-a")).toEqual([]);
    expect(talalatok("a 12. §-a, a 13. §-a")).toEqual([
      { darab: "12. §", paragrafus: "12. §" },
      { darab: "13. §", paragrafus: "13. §" },
    ]);
  });

  it("pontos és több bekezdéses kötésen át is öröklődik a jogforrás", () => {
    expect(talalatok("a Korm. rendelet 5. § (1) bekezdés b) pontja és 6. §-a")).toEqual([]);
    expect(talalatok("az Mt. 51. § (1) bekezdés a) pontja és 52. §-a")).toEqual([
      { darab: "Mt. 51. §", rovidites: "Mt", paragrafus: "51. §" },
      { darab: "52. §", rovidites: "Mt", paragrafus: "52. §" },
    ]);
    const torveny = { documentId: "2012-1-00-00", megjeloles: "2012. évi I. törvény" };
    expect(talalatok("a 2012. évi I. törvény 51. § (1) és (2) bekezdése, valamint 52. §-a")).toEqual([
      { darab: "2012. évi I. törvény 51. §", ...torveny, paragrafus: "51. §" },
      { darab: "52. §", ...torveny, paragrafus: "52. §" },
    ]);
  });

  it("fel nem ismert kötésnél a más jogforrás utáni § nem csupasz találat", () => {
    expect(talalatok("az Mt. 51. §-ában foglaltak szerint a 52. §-a")).toEqual([
      { darab: "Mt. 51. §", rovidites: "Mt", paragrafus: "51. §" },
    ]);
    expect(talalatok("a Korm. rendelet 5. §-ában foglaltak szerint a 6. § és a 7. §")).toEqual([]);
    // ugyanabban a mondatban távolabb sem
    const tavol = "a Korm. rendelet 5. §-ában meghatározott feltételek teljesülése esetén a kérelmező a";
    expect(talalatok(`${tavol} 6. § szerint jár el`)).toEqual([]);
    // az „e törvény" kifejezett jelzés: csupasz találat marad
    expect(talalatok("a Korm. rendelet 5. §-ában foglaltak szerint e törvény 6. §-a")).toEqual([
      { darab: "6. §", paragrafus: "6. §" },
    ]);
    // új mondatban, távolabb a § ismét a jelen törvényé
    expect(
      talalatok(
        "A Korm. rendelet 5. §-a irányadó. A kérelmet a hatósághoz kell benyújtani, amely arról a 12. § szerint dönt.",
      ),
    ).toEqual([{ darab: "12. §", paragrafus: "12. §" }]);
  });

  it("felsorolásnál a jogforrás a felsorolás elejénél dől el", () => {
    expect(talalatok("a Ptk. 6:272. és 6:273. §-a")).toEqual([
      { darab: "6:273. §", rovidites: "Ptk", paragrafus: "6:273. §" },
    ]);
    expect(talalatok("a Korm. rendelet 5., 6. és 7. §-a")).toEqual([]);
    expect(talalatok("a Vhr. 1., 2., 3., 4., 5., 6., 7., 8., 9. és a 10. §-a")).toEqual([
      { darab: "10. §", rovidites: "Vhr", paragrafus: "10. §" },
    ]);
    expect(talalatok(`a Vhr. ${"10., ".repeat(30)}11. §-a`)).toEqual([]);
    expect(talalatok("a 12–14. §-ban")).toEqual([{ darab: "14. §", paragrafus: "14. §" }]);
  });

  it("zárójeles rövidítés után a link csak a §-ra kerül", () => {
    expect(talalatok("a 2013. évi V. törvény (a továbbiakban: Ptk.) 6:1. §-a")).toEqual([
      { darab: "2013. évi V. törvény", documentId: "2013-5-00-00", megjeloles: "2013. évi V. törvény" },
      { darab: "6:1. §", documentId: "2013-5-00-00", megjeloles: "2013. évi V. törvény", paragrafus: "6:1. §" },
    ]);
    expect(talalatok("az 1959. évi IV. törvény (a továbbiakban: Ptk.) 12. §-a").at(-1)?.documentId)
      .toBe("1959-4-00-00");
  });

  it("növekvő, átfedésmentes tartományok", () => {
    const szoveg =
      "A 2013. évi V. törvény 6:272. §-a, a Ptk. 6:273. §-a, e törvény 12. § (1) bekezdése, " +
      "a 2011. évi CXCV. törvény, a 3., 4. és 5. §, valamint az 1959. évi IV. tv. 2. §-a.";
    const t = hivatkozasokKeres(szoveg);
    expect(t.length).toBe(6);
    let elozoVeg = 0;
    for (const { kezdet, veg } of t) {
      expect(kezdet).toBeGreaterThanOrEqual(elozoVeg);
      expect(veg).toBeGreaterThan(kezdet);
      elozoVeg = veg;
    }
  });

  it("nincs hivatkozás: üres lista", () => {
    expect(hivatkozasokKeres("")).toEqual([]);
    expect(hivatkozasokKeres("A föld tulajdonjogát megszerezni e törvény szerint lehet.")).toEqual([]);
  });

  it("100 KB-os ellenséges sorokon is lineáris", () => {
    const sorok = [
      "9".repeat(100_000),
      `1${" ".repeat(100_000)}§`,
      "1. §".repeat(25_000),
      "12., ".repeat(20_000) + "13. §",
      "2013. évi ".repeat(10_000),
      "2013. évi V. törvény 1. §-a és ".repeat(3_300),
      "Ptk. ".repeat(20_000) + "1. §",
      "A".repeat(100_000) + " 1. §",
      "törvény ".repeat(12_500) + "1. §",
      "-a és a ".repeat(12_500) + "1. §",
    ];
    for (const sor of sorok) {
      const kezdet = performance.now();
      hivatkozasokKeres(sor);
      expect(performance.now() - kezdet, sor.slice(0, 20)).toBeLessThan(1_000);
    }
    // a 100 KB és a 400 KB futásideje arányos marad (nem négyzetes)
    const mer = (n: number) => {
      const sor = "a Ptk. 1. §-a és a 2. §, ".repeat(n);
      const kezdet = performance.now();
      expect(hivatkozasokKeres(sor).length).toBe(2 * n);
      return performance.now() - kezdet;
    };
    mer(500); // bemelegítés
    const kicsi = mer(4_000);
    const nagy = mer(16_000);
    expect(nagy).toBeLessThan(Math.max(kicsi, 5) * 12);
  });
});

describe("paragrafusHorgony", () => {
  // ugyanezek a várt értékek állnak az apps/web/lib/hivatkozas-feloldas.test.ts-ben:
  // a feloldó futásidejű import nélkül, saját előtag-képzővel dolgozik
  it("a § kanonikus alakjából horgony-előtagot képez", () => {
    expect(paragrafusHorgony("12. §")).toBe("12-sz");
    expect(paragrafusHorgony("6:272. §")).toBe("6-272-sz");
    expect(paragrafusHorgony("18/A. §")).toBe("18-a-sz");
  });
});
