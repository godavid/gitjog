// A `getSzoveg` forrásszintű őre: a `lib/adat.ts` a `next/cache`-t importálja, ezért
// node:test alatt nem tölthető be, a kérés módját viszont a forrásból lehet olvasni.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const forras = readFileSync(new URL("./adat.ts", import.meta.url), "utf8");

test("a getSzoveg a Next adat-cache-t kikerüli (a 2 MB fölötti szöveg nem stale)", () => {
  const fuggveny = forras.match(/export async function getSzoveg\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(fuggveny, /rawFetch\([^)]*,\s*"friss"\)/);
});

test("a commit-SHA-ra pinnelt szöveg marad örökre cache-elt", () => {
  const fuggveny = forras.match(/export async function getSzovegAt\([^)]*\)[^{]*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.match(fuggveny, /"orokre"/);
});
