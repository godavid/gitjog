import { describe, expect, it, vi } from "vitest";
import { UresVerziolistaHiba, type Idoallapot } from "../src/crawl.js";
import {
  ellenorzottLista, elorejelzes, esedekesDatumok, hianyok, hibaFelvetel, napiForras, potlasKivalasztas,
  type Frissesseg,
} from "../src/frissesseg.js";

const ma = "2026-11-14";
const id = "2026-71-00-00";
const elso: Idoallapot = {
  version: 1, hatalyba: ma, hatalyatVeszti: "2026-11-15", current: true,
};
const vart = [{ datum: ma, verzio: 1, elsoEszleles: "2026-11-12" }];

describe("napi frissesség", () => {
  it("a sitemap hibájánál is figyeli a korábban felfedezett törvényt", async () => {
    const letolt = vi.fn().mockRejectedValueOnce(new Error("HTTP 503")).mockResolvedValue("<urlset>");
    const eredmeny = await napiForras([], [id], letolt);
    expect(letolt).toHaveBeenCalledTimes(2);
    expect(eredmeny.sitemapRendben).toBe(false);
    expect(eredmeny.lista.map((j) => j.documentId)).toEqual([id]);
  });

  it("az üres választ az ismert kivételnél elfogadja, aktív törvénynél újrapróbálja", async () => {
    const letolt = vi.fn().mockRejectedValueOnce(new UresVerziolistaHiba())
      .mockRejectedValueOnce(new UresVerziolistaHiba()).mockResolvedValue([elso]);
    expect((await ellenorzottLista(letolt, true, [])).mind).toEqual([]);
    expect((await ellenorzottLista(letolt, false, [])).mind).toEqual([elso]);
    expect(letolt).toHaveBeenCalledTimes(3);
  });

  it("a holnapi állapot első észlelését megtartja, a módosítottat és a visszavontat követi", () => {
    const kozlony = { ...elso, version: 0, hatalyatVeszti: ma };
    expect(elorejelzes([kozlony, elso], vart, "2026-11-13")).toEqual(vart);
    expect(elorejelzes([{ ...elso, version: 2 }], vart, "2026-11-13"))
      .toEqual([{ datum: ma, verzio: 2, elsoEszleles: "2026-11-13" }]);
    expect(elorejelzes([], vart, "2026-11-13")).toEqual([]);
    expect(elorejelzes([elso], vart, ma)).toEqual([]);
  });

  it("a hiányzó, ma esedékes állapotot ellenőrzi, a kétszer hiányzót külön jelzi", async () => {
    const masik = { ...elso, hatalyba: "2026-11-16" };
    const letolt = vi.fn().mockResolvedValueOnce([masik]).mockResolvedValueOnce([elso]).mockResolvedValue([masik]);
    expect(await ellenorzottLista(letolt, false, [ma])).toEqual({ mind: [elso], eltunt: [] });
    expect(await ellenorzottLista(letolt, false, [ma])).toEqual({ mind: [masik], eltunt: [ma] });
    expect(letolt).toHaveBeenCalledTimes(4);
  });

  it("a napváltás nem törli a még mindig hiányzó esedékes állapotot", () => {
    const j: Frissesseg = {
      nap: ma, esedekes: 1, sitemapRendben: true, elorejelzes: { [id]: vart },
      sikertelen: [], anomaliak: [], potlando: [], eltunt: [],
    };
    expect(esedekesDatumok(j, id, ma)).toEqual([ma]);
    j.elorejelzes = {};
    j.eltunt = [`${id}@${ma}`];
    expect(esedekesDatumok(j, id, "2026-11-15")).toEqual([ma]);
    expect(esedekesDatumok(j, "2026-72-00-00", "2026-11-15")).toEqual([]);
  });

  it("már egy hiba is látható, a 21. leállítja a mentést", () => {
    const j: Frissesseg = {
      nap: ma, esedekes: 100, sitemapRendben: true, elorejelzes: {},
      sikertelen: [], anomaliak: [], potlando: [], eltunt: [],
    };
    expect(hianyok(j)).toEqual([]);
    hibaFelvetel(j, id);
    expect(hianyok(j)[0]).toContain(id);
    for (let i = 1; i <= 19; i++) hibaFelvetel(j, `2026-${i}-00-00`);
    expect(() => hibaFelvetel(j, "2026-20-00-00")).toThrow("21 verziólista");
  });

  it("a pótlás több körben is egész törvényeket választ, a napi tételek helyét meghagyja", () => {
    const lista = new Map([[id, 2], ["2026-72-00-00", 49], ["2026-73-00-00", 1]]);
    expect(potlasKivalasztas(lista, 50)).toEqual([id]);
    expect(potlasKivalasztas(lista, 48)).toEqual(["2026-72-00-00"]);
    expect(potlasKivalasztas(new Map([[id, 2]]), 50)).toEqual([]);
  });
});
