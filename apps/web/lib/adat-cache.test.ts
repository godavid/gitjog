import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// A Next szerverén kívül csak a cache-burkolót helyettesítjük.
const helyettesites = registerHooks({
  resolve(nev, kornyezet, tovabb) {
    return nev === "next/cache"
      ? { url: "data:text/javascript,export const unstable_cache = f => f", shortCircuit: true }
      : tovabb(nev, kornyezet);
  },
});
const { getSzoveg, getSzovegAt, getAllapotokSlug } = await import("./adat.ts");
helyettesites.deregister();

const megszakadt = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });

test("kapcsolatbontás után csak az ismétlés kerüli meg a Next kérésösszevonását", async (t) => {
  const ker = t.mock.method(globalThis, "fetch", async () => new Response("szöveg"));
  const vart = { revalidate: false, tags: ["adat-repo"] };
  ker.mock.mockImplementationOnce(async (_url, beallitasok) => {
    assert.deepEqual(beallitasok?.next, vart);
    delete beallitasok.next; // A Next feldolgozás után törölheti a kapott objektumból.
    throw megszakadt;
  });
  assert.equal(await getSzovegAt("sha", "pelda"), "szöveg");
  const [elso, masodik] = ker.mock.calls.map((hivas) => hivas.arguments[1]);
  assert.equal(elso?.signal, undefined);
  assert.ok(masodik?.signal instanceof AbortSignal);
  assert.deepEqual(masodik.next, vart);
});

test("a válasz olvasásakor megszakadt letöltést is frissen ismétli", async (t) => {
  const ker = t.mock.method(globalThis, "fetch", async () => new Response("teljes"));
  ker.mock.mockImplementationOnce(async (_url, beallitasok) => {
    assert.equal(beallitasok?.cache, "no-store");
    delete beallitasok.cache;
    return new Response(new ReadableStream({
      start(vezerlo) { vezerlo.error(new TypeError("terminated", { cause: { code: "UND_ERR_SOCKET" } })); },
    }));
  });
  assert.equal(await getSzoveg("pelda"), "teljes");
  assert.equal(ker.mock.calls[1].arguments[1]?.cache, "no-store");
});

test("a hálózati hiba, a 429 és az 5xx együtt is legfeljebb három kérést indít", async (t) => {
  const ker = t.mock.method(globalThis, "fetch", async () => { throw megszakadt; });
  for (const [sorszam, status] of [429, 503].entries()) {
    ker.mock.mockImplementationOnce(async () => new Response(null, { status }), sorszam);
  }
  await assert.rejects(getAllapotokSlug("pelda"), (hiba) => hiba === megszakadt);
  assert.equal(ker.mock.callCount(), 3);
});

test("tartós kapcsolathibánál a harmadik hibát adja tovább", async (t) => {
  const utolso = new TypeError("fetch failed", { cause: { code: "ECONNRESET" } });
  const ker = t.mock.method(globalThis, "fetch", async () => { throw megszakadt; });
  ker.mock.mockImplementationOnce(async () => { throw utolso; }, 2);
  await assert.rejects(getSzoveg("pelda"), (hiba) => hiba === utolso);
  assert.equal(ker.mock.callCount(), 3);
  assert.notEqual(ker.mock.calls[1].arguments[1]?.signal, ker.mock.calls[2].arguments[1]?.signal);
});

test("csak a 404 jelent hiányzó fájlt, a többi végleges hiba azonnal továbbjut", async (t) => {
  const hianyos = new TypeError("hibás cím", { cause: { code: "ERR_INVALID_URL" } });
  const ker = t.mock.method(globalThis, "fetch", async () => { throw hianyos; });
  ker.mock.mockImplementationOnce(async () => new Response(null, { status: 404 }));
  assert.equal(await getSzoveg("pelda"), null);
  ker.mock.mockImplementationOnce(async () => new Response(null, { status: 403 }));
  await assert.rejects(getSzoveg("pelda"), /HTTP 403/);
  await assert.rejects(getSzoveg("pelda"), (hiba) => hiba === hianyos);
  assert.equal(ker.mock.callCount(), 3);
});
