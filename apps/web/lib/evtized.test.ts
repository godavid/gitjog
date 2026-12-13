import test from "node:test";
import assert from "node:assert/strict";
import { evtizedCimke } from "./evtized.ts";

test("a tízes, negyvenes, ötvenes, hetvenes és kilencvenes évek -es ragot kapnak", () => {
  for (const ev of [1910, 1940, 1950, 1970, 1990, 2010, 2040]) {
    assert.equal(evtizedCimke(ev), `${ev}-es évek`);
  }
});

test("a kétezres fordulóra -es, az ezerkilencszázasra -as", () => {
  assert.equal(evtizedCimke(2000), "2000-es évek");
  assert.equal(evtizedCimke(1900), "1900-as évek");
  assert.equal(evtizedCimke(1800), "1800-as évek");
});

test("a húszas, harmincas, hatvanas és nyolcvanas évek -as ragot kapnak", () => {
  for (const ev of [1920, 1930, 1960, 1980, 2020]) {
    assert.equal(evtizedCimke(ev), `${ev}-as évek`);
  }
});
