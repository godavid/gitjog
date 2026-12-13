import { readFile, writeFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getIdoallapotok, HianyzoVerziolistaHiba, UresVerziolistaHiba } from "../src/crawl.js";

vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), readFile: vi.fn(), writeFile: vi.fn() }));

const id = "2026-71-00-00";
const elso = {
  version: 1,
  comingIntoForce: "2026-11-14T00:00:00+01:00",
  expiresOn: "2026-11-15T00:00:00+01:00",
};

function cachebol(valasz: unknown) {
  vi.mocked(readFile).mockResolvedValueOnce(JSON.stringify(valasz));
  return getIdoallapotok(id);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("njt-verziólista", () => {
  it("megőrzi a magyar napot, a nullás verziót és a nulla napos állapotot", async () => {
    const kozlony = { ...elso, version: 0, expiresOn: elso.comingIntoForce, gazetteState: true };
    const utolso = { version: 2, comingIntoForce: elso.expiresOn, expiresOn: null, current: true };
    await expect(cachebol({ data: [utolso, elso, kozlony] })).resolves.toEqual([
      { version: 0, hatalyba: "2026-11-14", hatalyatVeszti: "2026-11-14", current: false },
      { version: 1, hatalyba: "2026-11-14", hatalyatVeszti: "2026-11-15", current: false },
      { version: 2, hatalyba: "2026-11-15", hatalyatVeszti: null, current: true },
    ]);
  });

  it("a kétféle üres njt-válasz megkülönböztethető", async () => {
    await expect(cachebol({})).rejects.toBeInstanceOf(HianyzoVerziolistaHiba);
    const ures = cachebol({ data: [] });
    await expect(ures).rejects.toBeInstanceOf(UresVerziolistaHiba);
    await expect(ures).rejects.not.toBeInstanceOf(HianyzoVerziolistaHiba);
  });

  it.each([
    null, [], { error: true }, { data: null }, { data: "" },
    { data: [null] }, { data: [{ ...elso, version: -1 }] }, { data: [{ ...elso, version: 1.5 }] },
    { data: [{ ...elso, expiresOn: "" }] }, { data: [{ ...elso, comingIntoForce: "hibás" }] },
    { data: [{ ...elso, comingIntoForce: "2026-02-30T00:00:00+01:00" }] },
  ])("a hibás válasz nem üres lista (%j)", async (valasz) => {
    await expect(cachebol(valasz)).rejects.not.toBeInstanceOf(UresVerziolistaHiba);
  });

  it("a részben hibás friss lista nem írja felül a cache-t", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [elso, {}] })));
    await expect(getIdoallapotok(id, { fresh: true })).rejects.toThrow("Hibás njt-időállapot");
    expect(writeFile).not.toHaveBeenCalled();
  });
});
