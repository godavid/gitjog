import test from "node:test";
import assert from "node:assert/strict";
import { kiemelesNelkul, talalatSzoveg } from "./talalat-szoveg.ts";

test("a § szövege változatlan marad", () => {
  assert.equal(talalatSzoveg("a § szövege", "a \u0002kiemelt\u0003 részlet"), "a § szövege");
});

test("a jogszabály-szintű találat (üres szöveg) a kiemelés nélküli részletet kapja", () => {
  assert.equal(talalatSzoveg("", "a \u0002Polgári\u0003 Törvénykönyvről"), "a Polgári Törvénykönyvről");
  assert.notEqual(talalatSzoveg("", "x"), "");
});

test("kiemelesNelkul csak az STX/ETX jeleket veszi ki", () => {
  assert.equal(kiemelesNelkul("\u0002a\u0003 b"), "a b");
});
