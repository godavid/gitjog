// A hatálybalépési naptár tiszta logikájának egységtesztje — a modul import
// nélküli, ezért node:test-tel közvetlenül fut: node --test lib/hatalybalepes.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import {
  budapestiNap,
  hatarozatlan,
  lapit,
  naponkent,
  rendez,
  szur,
  type Elorejelzes,
  type NaptarJogszabaly,
} from "./hatalybalepes.ts";

const MA = "2026-12-12";

const ELOREJELZES: Elorejelzes = {
  "2013-5-00-00": [
    { datum: "2027-01-01", verzio: 120, elsoEszleles: "2026-11-20" },
    { datum: "2027-03-01", verzio: 121, elsoEszleles: "2026-12-01" },
  ],
  "2012-1-00-00": [
    { datum: "2027-01-01", verzio: 88, elsoEszleles: "2026-12-05" },
    { datum: "2026-12-01", verzio: 87, elsoEszleles: "2026-11-01" },
  ],
  "2026-90-00-00": [{ datum: "2026-12-12", verzio: 1, elsoEszleles: "2026-12-10" }],
};

const JOGSZABALYOK = new Map<string, NaptarJogszabaly>([
  [
    "2013-5-00-00",
    {
      slug: "2013-evi-v-torveny-ptk",
      megjeloles: "2013. évi V. törvény",
      rovidites: "Ptk.",
      cim: "a Polgári Törvénykönyvről",
    },
  ],
  [
    "2012-1-00-00",
    {
      slug: "2012-evi-i-torveny-mt",
      megjeloles: "2012. évi I. törvény",
      rovidites: "Mt.",
      cim: "a munka törvénykönyvéről",
    },
  ],
]);

const nevtelen = (id: string) => `ismeretlen ${id}`;
const mind = () => lapit(ELOREJELZES, JOGSZABALYOK, nevtelen);
const kulcs = (t: { documentId: string; datum: string }) => `${t.documentId}@${t.datum}`;

test("a documentId szerint kulcsolt előrejelzés lapos tétellistává válik", () => {
  const tetelek = mind();
  assert.equal(tetelek.length, 5);
  assert.deepEqual(tetelek[0], {
    datum: "2027-01-01",
    verzio: 120,
    elsoEszleles: "2026-11-20",
    documentId: "2013-5-00-00",
    slug: "2013-evi-v-torveny-ptk",
    megjeloles: "2013. évi V. törvény",
    rovidites: "Ptk.",
    cim: "a Polgári Törvénykönyvről",
  });
});

test("az indexben nem szereplő jogszabály slug és cím nélkül, a hívó megjelölésével jön", () => {
  const uj = mind().find((t) => t.documentId === "2026-90-00-00");
  assert.deepEqual(uj, {
    datum: "2026-12-12",
    verzio: 1,
    elsoEszleles: "2026-12-10",
    documentId: "2026-90-00-00",
    slug: null,
    megjeloles: "ismeretlen 2026-90-00-00",
    rovidites: null,
    cim: null,
  });
});

test("a mai nap előtti dátum kiesik, a mai nap marad", () => {
  const maradt = szur(mind(), { ma: MA }).map(kulcs);
  assert.equal(maradt.includes("2012-1-00-00@2026-12-01"), false);
  assert.equal(maradt.includes("2026-90-00-00@2026-12-12"), true);
  assert.equal(maradt.length, 4);
});

test("a since és az until zárt határ", () => {
  assert.deepEqual(
    szur(mind(), { ma: MA, since: "2027-01-01", until: "2027-01-01" }).map(kulcs).sort(),
    ["2012-1-00-00@2027-01-01", "2013-5-00-00@2027-01-01"],
  );
  assert.deepEqual(szur(mind(), { ma: MA, since: "2027-01-02" }).map(kulcs), [
    "2013-5-00-00@2027-03-01",
  ]);
  assert.deepEqual(szur(mind(), { ma: MA, until: "2026-12-31" }).map(kulcs), [
    "2026-90-00-00@2026-12-12",
  ]);
});

test("a since nem hozza vissza a múltbeli tételt", () => {
  assert.equal(
    szur(mind(), { ma: MA, since: "2026-01-01" }).some((t) => t.datum < MA),
    false,
  );
});

test("a slug-szűrő csak a kért jogszabályt adja, az index nélkülit soha", () => {
  assert.deepEqual(
    szur(mind(), { ma: MA, slugs: ["2013-evi-v-torveny-ptk"] }).map(kulcs),
    ["2013-5-00-00@2027-01-01", "2013-5-00-00@2027-03-01"],
  );
  // az üres lista nem szűrő
  assert.equal(szur(mind(), { ma: MA, slugs: [] }).length, 4);
});

test("rendezés: dátum, azon belül megjelölés szerint", () => {
  const eredeti = szur(mind(), { ma: MA });
  const masolat = [...eredeti];
  assert.deepEqual(rendez(eredeti).map(kulcs), [
    "2026-90-00-00@2026-12-12",
    "2012-1-00-00@2027-01-01",
    "2013-5-00-00@2027-01-01",
    "2013-5-00-00@2027-03-01",
  ]);
  // a bemenet sorrendje nem változik
  assert.deepEqual(eredeti, masolat);
});

test("napokra bontás: egy nap egy csoport, a sorrend megmarad", () => {
  const napok = naponkent(rendez(szur(mind(), { ma: MA })));
  assert.deepEqual(
    napok.map((n) => [n.datum, n.tetelek.map((t) => t.documentId)]),
    [
      ["2026-12-12", ["2026-90-00-00"]],
      ["2027-01-01", ["2012-1-00-00", "2013-5-00-00"]],
      ["2027-03-01", ["2013-5-00-00"]],
    ],
  );
  assert.deepEqual(naponkent([]), []);
});

test("a budapesti nap éjfélkor vált, nem UTC szerint", () => {
  // 23:30 UTC télen már a következő nap Budapesten (UTC+1)
  assert.equal(budapestiNap(new Date("2026-12-12T23:30:00Z")), "2026-12-13");
  assert.equal(budapestiNap(new Date("2026-12-12T22:30:00Z")), "2026-12-12");
  // nyáron UTC+2
  assert.equal(budapestiNap(new Date("2026-07-01T22:30:00Z")), "2026-07-02");
});

test("a 3000. évi helykitöltő dátum határozatlan, a valódi nap nem", () => {
  assert.equal(hatarozatlan("3000-01-01"), true);
  assert.equal(hatarozatlan("3000-01-04"), true);
  assert.equal(hatarozatlan("2030-01-10"), false);
});
