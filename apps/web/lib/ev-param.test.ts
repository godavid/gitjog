import test from "node:test";
import assert from "node:assert/strict";
import { evParamSzam } from "./ev-param.ts";

test("a kanonikus négyjegyű év szám", () => {
  assert.equal(evParamSzam("2013"), 2013);
  assert.equal(evParamSzam("1990"), 1990);
});

test("a nem kanonikus alakok nem évek", () => {
  for (const param of ["2013.0", "02013", "0x7dd", "2.013e3", "2013 ", " 2013", "+2013", "-2013", "20", "20134", "", "abcd", "２０１３"]) {
    assert.equal(evParamSzam(param), null, JSON.stringify(param));
  }
});
