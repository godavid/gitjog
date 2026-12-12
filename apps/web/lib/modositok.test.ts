// A módosító-segédfüggvények egységtesztje: node --test lib/modositok.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import { modositokKozott, modositoSzoveg, type ModositottAllapot } from "./modositok.ts";

const A = "2024. évi XVII. törvény";
const B = "2025. évi LXVI. törvény";
const C = "2025. évi XC. törvény";

const ALLAPOTOK: ModositottAllapot[] = [
  { datum: "2024-01-01", modositok: [C] },
  { datum: "2024-07-01", modositok: [B, A] },
  { datum: "2025-01-01" },
  { datum: "2025-07-01", modositok: [A, C] },
  { datum: "2026-01-01", modositok: [B] },
];

test("mező nélküli állapotokra null", () => {
  const regi: ModositottAllapot[] = [{ datum: "2024-01-01" }, { datum: "2024-07-01" }];
  assert.equal(modositokKozott(regi, "2024-01-01", "2024-07-01"), null);
  assert.equal(modositokKozott(ALLAPOTOK, "2024-07-01", "2025-01-01"), null);
  assert.equal(modositokKozott([], "2024-01-01", "2024-07-01"), null);
});

test("üres lista nem számít módosítónak", () => {
  assert.equal(modositokKozott([{ datum: "2024-07-01", modositok: [] }], "2024-01-01", "2024-07-01"), null);
});

test("az unió az állapotok sorrendjét követi, ismétlődés nélkül", () => {
  assert.deepEqual(modositokKozott(ALLAPOTOK, "2024-01-01", "2025-07-01"), [B, A, C]);
});

test("a tol kizárt, az ig beleértett", () => {
  // a 2024-01-01-i állapot (C) kimarad, a 2024-07-01-i (B, A) benne van
  assert.deepEqual(modositokKozott(ALLAPOTOK, "2024-01-01", "2024-07-01"), [B, A]);
  // az ig utáni 2026-01-01-i állapot (B) kimarad
  assert.deepEqual(modositokKozott(ALLAPOTOK, "2025-01-01", "2025-07-01"), [A, C]);
});

test("modositoSzoveg: címke és vesszővel elválasztott megjelölések", () => {
  assert.equal(modositoSzoveg([A]), `Módosította: ${A}`);
  assert.equal(modositoSzoveg([A, B]), `Módosította: ${A}, ${B}`);
});
