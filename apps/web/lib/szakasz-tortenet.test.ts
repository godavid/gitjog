// A §-történet ablakválasztásának és lépés-összeállításának egységtesztje — a
// modulnak nincs futásidejű importja: node --test lib/szakasz-tortenet.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import {
  ablakValaszt,
  jegyzekKeres,
  kivonatSor,
  lepesekOsszeallit,
  paragrafusFutamok,
  szovegForrasok,
  TORTENET_ALAP,
  TORTENET_MAX,
  tortenetLimit,
} from "./szakasz-tortenet.ts";

const ALLAPOTOK = ["2020-01-01", "2021-01-01", "2022-01-01", "2023-01-01", "2024-01-01"].map(
  (datum) => ({ datum }),
);
const datumok = (lista: { datum: string }[]) => lista.map((a) => a.datum);

test("tortenetLimit: alapérték, alsó és felső korlát", () => {
  assert.equal(tortenetLimit(), TORTENET_ALAP);
  assert.equal(tortenetLimit(5), 5);
  assert.equal(tortenetLimit(0), 1);
  assert.equal(tortenetLimit(1000), TORTENET_MAX);
});

test("ablak `elott` nélkül: az utolsó `limit` időállapot, egy régebbi alappal", () => {
  const a = ablakValaszt(ALLAPOTOK, 2);
  assert.deepEqual(datumok(a.vizsgalt), ["2023-01-01", "2024-01-01"]);
  assert.equal(a.alap?.datum, "2022-01-01");
  assert.equal(a.kovetkezoElott, "2023-01-01");
});

test("ablak `elott`-tel: a határnap kizárt, a következő ablak hézag nélkül folytatja", () => {
  const a = ablakValaszt(ALLAPOTOK, 2, "2023-01-01");
  assert.deepEqual(datumok(a.vizsgalt), ["2021-01-01", "2022-01-01"]);
  assert.equal(a.alap?.datum, "2020-01-01");
  assert.equal(a.kovetkezoElott, "2021-01-01");

  // két időállapot közé eső határnap
  assert.deepEqual(datumok(ablakValaszt(ALLAPOTOK, 2, "2023-06-15").vizsgalt), [
    "2022-01-01",
    "2023-01-01",
  ]);
});

test("az első időállapotot elérő ablaknak nincs alapja, és a `kovetkezoElott` null", () => {
  const a = ablakValaszt(ALLAPOTOK, 2, "2021-01-01");
  assert.deepEqual(datumok(a.vizsgalt), ["2020-01-01"]);
  assert.equal(a.alap, null);
  assert.equal(a.kovetkezoElott, null);

  const teljes = ablakValaszt(ALLAPOTOK, 24);
  assert.equal(teljes.vizsgalt.length, 5);
  assert.equal(teljes.alap, null);
  assert.equal(teljes.kovetkezoElott, null);
});

test("az első időállapot előtti `elott` üres ablakot ad", () => {
  const a = ablakValaszt(ALLAPOTOK, 2, "2020-01-01");
  assert.deepEqual(a, { vizsgalt: [], alap: null, kovetkezoElott: null });
});

test("az ablakok végiglapozva minden időállapotot pontosan egyszer vizsgálnak", () => {
  const latott: string[] = [];
  let elott: string | undefined;
  for (;;) {
    const a = ablakValaszt(ALLAPOTOK, 2, elott);
    latott.unshift(...datumok(a.vizsgalt));
    if (a.kovetkezoElott === null) break;
    elott = a.kovetkezoElott;
  }
  assert.deepEqual(latott, datumok(ALLAPOTOK));
});

test("lépések: megjelenik → uj, más szöveg → modosult, eltűnik → torolt, változatlan → semmi", () => {
  const lepesek = lepesekOsszeallit(
    [
      { datum: "2020-01-01", szoveg: null }, // alap
      { datum: "2021-01-01", szoveg: "A" },
      { datum: "2022-01-01", szoveg: "A" },
      { datum: "2023-01-01", szoveg: "B" },
      { datum: "2024-01-01", szoveg: null },
      { datum: "2025-01-01", szoveg: null },
    ],
    true,
  );
  assert.deepEqual(lepesek, [
    { datum: "2024-01-01", elozo_datum: "2023-01-01", tipus: "torolt", regi: "B", uj: null },
    { datum: "2023-01-01", elozo_datum: "2022-01-01", tipus: "modosult", regi: "A", uj: "B" },
    { datum: "2021-01-01", elozo_datum: "2020-01-01", tipus: "uj", regi: null, uj: "A" },
  ]);
});

test("lépések: az alap maga nem ad lépést, de a változatlanságot hozzá mérjük", () => {
  const sorok = [
    { datum: "2020-01-01", szoveg: "A" },
    { datum: "2021-01-01", szoveg: "A" },
  ];
  assert.deepEqual(lepesekOsszeallit(sorok, true), []);
});

test("lépések alap nélkül: a jogszabály első időállapota `uj`, előző dátum nélkül", () => {
  const sorok = [
    { datum: "2020-01-01", szoveg: "A" },
    { datum: "2021-01-01", szoveg: "A" },
  ];
  assert.deepEqual(lepesekOsszeallit(sorok, false), [
    { datum: "2020-01-01", elozo_datum: null, tipus: "uj", regi: null, uj: "A" },
  ]);
  // az első időállapotban még nem létező § ott nem ad lépést
  assert.deepEqual(lepesekOsszeallit([{ datum: "2020-01-01", szoveg: null }], false), []);
});

const JEGYZEK = {
  cimsoros: [
    ["i-fejezet", "k0"],
    ["18-sz-elovasarlasi-jog", "k1"],
    ["18-sz-elovasarlasi-jog-2", "k2"],
    ["180-sz", "k3"],
  ] as [string, string][],
  cimsorNelkuli: [
    ["18. §", "k4"],
    ["19. §", "k5"],
  ] as [string, string][],
};

test("jegyzék: horgonyra csak pontos egyezés, ismeretlen horgony → null", () => {
  assert.deepEqual(jegyzekKeres(JEGYZEK, { horgony: "180-sz" }), { horgony: "180-sz", kivonat: "k3" });
  assert.equal(jegyzekKeres(JEGYZEK, { horgony: "18-sz" }), null);
  assert.equal(jegyzekKeres(JEGYZEK, { horgony: "nincs-ilyen" }), null);
  // a §-szám kulcsa nem horgony
  assert.equal(jegyzekKeres(JEGYZEK, { horgony: "19. §" }), null);
});

test("jegyzék: §-számra a címsoros szakasz nyer (előtag, első találat), utána a címsor nélküli §", () => {
  assert.deepEqual(jegyzekKeres(JEGYZEK, { paragrafus: "18. §", elotag: "18-sz" }), {
    horgony: "18-sz-elovasarlasi-jog",
    kivonat: "k1",
  });
  assert.deepEqual(jegyzekKeres(JEGYZEK, { paragrafus: "180. §", elotag: "180-sz" }), {
    horgony: "180-sz",
    kivonat: "k3",
  });
  assert.deepEqual(jegyzekKeres(JEGYZEK, { paragrafus: "19. §", elotag: "19-sz" }), {
    paragrafus: "19. §",
    kivonat: "k5",
  });
  assert.equal(jegyzekKeres(JEGYZEK, { paragrafus: "1. §", elotag: "1-sz" }), null);
});

test("címsor nélküli §-futamok: headingig vagy a következő §-ig, az első előfordulás nyer", () => {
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
  assert.deepEqual(paragrafusFutamok(md), [
    { paragrafus: "1. §", szoveg: "1. § (1) Első.\n(2) Második." },
    { paragrafus: "2/A. §", szoveg: "2/A. § Kettő per a." },
    { paragrafus: "6:4. §", szoveg: "6:4. § Hat.\nfolytatás" },
  ]);
  assert.deepEqual(paragrafusFutamok("#### 6:272. § [Megbízás]\nszöveg"), []);
});

test("kivonatsor: a hiányzó vagy más azonosítón álló § `null`", () => {
  const talalatok = [
    null,
    { horgony: "18-sz-regi-cim", kivonat: "a" },
    { horgony: "18-sz", kivonat: "b" },
    { paragrafus: "18. §", kivonat: "c" },
  ];
  assert.deepEqual(kivonatSor(talalatok, { horgony: "18-sz" }), [null, null, "b", null]);
  assert.deepEqual(kivonatSor(talalatok, { paragrafus: "18. §" }), [null, null, null, "c"]);
});

test("szövegforrás: azonos kivonatú állapotok egy közös (az utolsó) állapotból olvasnak", () => {
  // 12 vizsgált + 1 alap időállapot, 2 változás → 3 szöveg, nem 13
  const kivonatok = [..."aaaaabbbbcccc"];
  const forrasok = szovegForrasok(kivonatok);
  assert.deepEqual(forrasok, [4, 4, 4, 4, 4, 8, 8, 8, 8, 12, 12, 12, 12]);
  assert.equal(new Set(forrasok).size, 3);
  // eltűnik, majd változatlanul visszatér: egy forrás elég
  assert.deepEqual(szovegForrasok(["a", null, "a"]), [2, null, 2]);
  // ismeretlen horgony: egyetlen szöveg sem kell
  assert.deepEqual(szovegForrasok([null, null, null]), [null, null, null]);
});
