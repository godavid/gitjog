import test from "node:test";
import assert from "node:assert/strict";
import { ablakbaEso, indexNowUrlok, naploHonapok } from "./indexnow-url.ts";

const OLDAL = "https://pelda.hu";

test("a késve felvett, régi hatálybalépésű állapot is bekerül a bejelentésbe", () => {
  const urlok = indexNowUrlok(
    OLDAL,
    [{ slug: "2012-1-00-00", datum: "2019-01-01" }],
    (slug, datum) => (slug === "2012-1-00-00" && datum === "2019-01-01" ? "2018-07-01" : null),
  );
  assert.deepEqual(urlok, [
    `${OLDAL}/jogszabaly/2012-1-00-00`,
    `${OLDAL}/jogszabaly/2012-1-00-00/diff/2018-07-01/2019-01-01`,
    `${OLDAL}/valtozasok`,
    OLDAL,
    `${OLDAL}/valtozasok/2019-01`,
  ]);
});

test("a késve felvett köztes állapotnál a következő állapottal képzett diff-oldal is új", () => {
  const urlok = indexNowUrlok(
    OLDAL,
    [{ slug: "x", datum: "2019-01-01" }],
    () => "2018-07-01",
    () => "2020-01-01",
  );
  assert.ok(urlok.includes(`${OLDAL}/jogszabaly/x/diff/2018-07-01/2019-01-01`));
  assert.ok(urlok.includes(`${OLDAL}/jogszabaly/x/diff/2019-01-01/2020-01-01`));
});

test("hatálybalépésnél nincs diff-oldal, és nincs felvett állapotnál nincs bejelentés", () => {
  assert.deepEqual(
    indexNowUrlok(OLDAL, [{ slug: "x", datum: "2026-12-10" }], () => null).filter((u) => u.includes("/diff/")),
    [],
  );
  assert.deepEqual(indexNowUrlok(OLDAL, [], () => null), []);
});

test("az ablak a felvétel idejére szűr, nem a hatálybalépés dátumára", () => {
  const sorok = [
    { felveve: "2026-12-12T03:00:00Z", datum: "2019-01-01" },
    { felveve: "2026-12-01T03:00:00Z", datum: "2026-12-12" },
  ];
  assert.deepEqual(ablakbaEso(sorok, "2026-12-09T00:00:00Z"), [sorok[0]]);
});

test("hónapfordulón a naplónak mindkét hónapját olvassuk", () => {
  assert.deepEqual(naploHonapok(new Date("2026-12-02T03:00:00Z"), 3), ["2026-11", "2026-12"]);
  assert.deepEqual(naploHonapok(new Date("2026-12-12T03:00:00Z"), 3), ["2026-12"]);
});
