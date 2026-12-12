import { afterEach, expect, it, vi } from "vitest";
import * as config from "../src/config.js";
import * as crawl from "../src/crawl.js";
import { commit, pushRebase } from "../src/commit.js";
import { naploIras } from "../src/felvetel.js";
import * as health from "../src/health.js";
import * as torvenyek from "../src/torvenylista-generalas.js";

const fajlok = new Map<string, string>();
vi.mock("node:fs", () => ({ existsSync: (ut: string) => fajlok.has(ut) }));
vi.mock("node:fs/promises", () => ({
  readFile: async (ut: string) => {
    if (!fajlok.has(ut)) throw Object.assign(new Error(ut), { code: "ENOENT" });
    return fajlok.get(ut);
  },
}));
vi.mock("../src/commit.js", () => ({
  ADAT_REPO_DIR: ".",
  fajlIras: async (ut: string, adat: string) => { fajlok.set(ut, adat); },
  commit: vi.fn().mockResolvedValue(true),
  pushRebase: vi.fn(),
}));
vi.mock("../src/felvetel.js", () => ({ naploIras: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); });

it("új hatályos állapot nélkül is jelzi a tartós hibát, a jövőbeli állapot csak előrejelzés", async () => {
  const hibas = config.JOGSZABALYOK[1]!;
  const masik = config.JOGSZABALYOK[2]!;
  const korabbanKihagyott = config.JOGSZABALYOK[3]!;
  fajlok.set("index/kihagyottak.json", JSON.stringify([
    { documentId: korabbanKihagyott.documentId, slug: korabbanKihagyott.slug, ok: "csak jövőbeli állapotok" },
  ]));
  fajlok.set("index/allapotok.json", JSON.stringify({ [hibas.slug]: [{ datum: "2026-10-01" }] }));
  fajlok.set("index/jogszabalyok.json", JSON.stringify([hibas]));
  fajlok.set("index/enumeralas.json", JSON.stringify({ [hibas.documentId]: "aktiv" }));
  vi.spyOn(config, "teljesJogszabalyLista").mockResolvedValue([hibas, masik, korabbanKihagyott]);
  vi.spyOn(crawl, "maiNapBudapest").mockReturnValue("2026-11-13");
  vi.spyOn(crawl, "njtFetch").mockResolvedValue("<urlset/>");
  vi.spyOn(torvenyek, "napiLista").mockImplementation((alap) => alap);
  const lista = vi.spyOn(crawl, "getIdoallapotok").mockImplementation(async (id) => {
    if (id !== masik.documentId) throw new crawl.UresVerziolistaHiba();
    return [{ version: 2, hatalyba: "2026-11-14", hatalyatVeszti: null, current: false }];
  });
  const snapshot = vi.spyOn(crawl, "getTeljesSnapshot").mockRejectedValue(new Error("Korai letöltés"));
  const riaszt = vi.spyOn(health, "riaszt").mockResolvedValue(undefined);
  vi.spyOn(process, "exit").mockImplementation(() => { throw new Error("A delta leállt"); });

  await import("../src/delta.js");

  expect(lista.mock.calls.filter(([id]) => id === hibas.documentId)).toHaveLength(2);
  expect(lista.mock.calls.filter(([id]) => id === korabbanKihagyott.documentId)).toHaveLength(2);
  expect(JSON.parse(fajlok.get("index/enumeralas.json")!)[hibas.documentId]).toBe("aktiv");
  expect(JSON.parse(fajlok.get("index/frissesseg.json")!)).toMatchObject({
    sitemapRendben: true, sikertelen: [hibas.documentId, korabbanKihagyott.documentId],
    elorejelzes: { [masik.documentId]: [{ datum: "2026-11-14", verzio: 2, elsoEszleles: "2026-11-13" }] },
  });
  expect(riaszt).toHaveBeenCalledWith("Hiányos napi ellenőrzés", expect.stringContaining(hibas.documentId));
  expect(commit).toHaveBeenCalledOnce();
  expect(pushRebase).toHaveBeenCalledOnce();
  expect(snapshot).not.toHaveBeenCalled();
  expect(naploIras).not.toHaveBeenCalled();
});
