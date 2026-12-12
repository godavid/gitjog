// A §-történet ablakválasztásának és lépés-összeállításának egységtesztje — a
// modulnak nincs futásidejű importja: node --test lib/szakasz-tortenet.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import {
  ablakValaszt,
  lepesekOsszeallit,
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
