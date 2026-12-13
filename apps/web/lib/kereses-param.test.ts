import test from "node:test";
import assert from "node:assert/strict";
import { elsoErtek } from "./kereses-param.ts";

test("az ismétlődő paraméterből az első érték marad", () => {
  assert.equal(elsoErtek(["a", "b"]), "a");
  assert.equal(elsoErtek([]), undefined);
});

test("az egyetlen érték és a hiányzó paraméter változatlan", () => {
  assert.equal(elsoErtek("a"), "a");
  assert.equal(elsoErtek(undefined), undefined);
});

test("az ismétlődő q-ból nem lesz TypeError a .trim()-nél", () => {
  assert.equal((elsoErtek(["  alma ", "b"]) ?? "").trim(), "alma");
});
