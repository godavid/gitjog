import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { NJT_BASE, teljesJogszabalyLista } from "../src/config.js";
import { generalas, indexLista, napiLista } from "../src/torvenylista-generalas.js";

const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://pelda.hu/jogszabaly/2013-5-00-00</loc></url>
  <url><loc>https://pelda.hu/jogszabaly/1990-93-00-00</loc></url>
  <url><loc>https://pelda.hu/jogszabaly/2020-12-00-00</loc></url>
  <url><loc>https://pelda.hu/jogszabaly/2013-5-00-00</loc></url>
  <url><loc>https://pelda.hu/jogszabaly/1977-6-00-00-b</loc></url>
  <url><loc>https://pelda.hu/jogszabaly/2010-85-20-22</loc></url>
</urlset>
`;

describe("generalas", () => {
  it("érvényes URL-ekből bejegyzéseket képez, kizárásokkal", () => {
    const lista = generalas(SITEMAP);

    // 3 érvényes + 1 duplikátum; a -b suffixes és a nem-00-00 kizárva
    expect(lista).toHaveLength(3);

    // rendezés: év, azon belül szám növekvő
    expect(lista.map((b) => b.documentId)).toEqual([
      "1990-93-00-00",
      "2013-5-00-00",
      "2020-12-00-00",
    ]);
  });

  it("kiemelt documentId-nál a slug térképből jön", () => {
    const lista = generalas(SITEMAP);
    const ptk = lista.find((b) => b.documentId === "2013-5-00-00");
    expect(ptk).toEqual({
      documentId: "2013-5-00-00",
      slug: "2013-evi-v-torveny-ptk",
      megjeloles: "2013. évi V. törvény",
    });
  });

  it("általános documentId-nál képlet-slug és képlet-megjelölés", () => {
    const lista = generalas(SITEMAP);
    const tv = lista.find((b) => b.documentId === "2020-12-00-00");
    expect(tv).toEqual({
      documentId: "2020-12-00-00",
      slug: "2020-evi-xii-torveny",
      megjeloles: "2020. évi XII. törvény",
    });
  });

  it("a kizárt URL-ek nincsenek benne", () => {
    const lista = generalas(SITEMAP);
    const idk = lista.map((b) => b.documentId);
    expect(idk).not.toContain("1977-6-00-00");
    expect(idk).not.toContain("2010-85-20-22");
  });
});

describe("CLI-futtatás (tmp sitemap → JSON)", () => {
  it("a kimenet 2 szóközös indentálású JSON-tömb záró újsorral", () => {
    const konyvtar = mkdtempSync(join(tmpdir(), "torvenylista-"));
    const sitemapUtvonal = join(konyvtar, "sitemap.xml");
    const kimenetUtvonal = join(konyvtar, "kimenet.json");
    writeFileSync(sitemapUtvonal, SITEMAP);

    // a generátor logikája közvetlenül, CLI nélkül
    const lista = generalas(readFileSync(sitemapUtvonal, "utf-8"));
    writeFileSync(kimenetUtvonal, JSON.stringify(lista, null, 2) + "\n");

    const tartalom = readFileSync(kimenetUtvonal, "utf-8");
    expect(tartalom.endsWith("\n")).toBe(true);
    expect(tartalom).toContain('\n  {\n    "documentId": "1990-93-00-00"');
    expect(JSON.parse(tartalom)).toHaveLength(3);
  });
});

describe("a napi delta törvénylistája", () => {
  const hely = (id: string) => `<url><loc>${NJT_BASE}/jogszabaly/${id}</loc></url>`;

  it("hibás, hiányzó vagy csonka alappal nem tér vissza csak a kiemeltekre", async ({ onTestFinished }) => {
    const mappa = mkdtempSync(join(tmpdir(), "torvenylista-"));
    onTestFinished(() => rmSync(mappa, { recursive: true, force: true }));
    const fajl = pathToFileURL(join(mappa, "torvenyek.json"));
    await expect(teljesJogszabalyLista(fajl)).rejects.toThrow();
    writeFileSync(fajl, "[");
    await expect(teljesJogszabalyLista(fajl)).rejects.toThrow(SyntaxError);
    writeFileSync(fajl, "[]");
    await expect(teljesJogszabalyLista(fajl)).rejects.toThrow("Hiányos");
    const [t] = generalas(SITEMAP);
    writeFileSync(fajl, JSON.stringify(Array(5585).fill(t)));
    await expect(teljesJogszabalyLista(fajl)).rejects.toThrow("ismétlődő");
  });

  it("az új NJT-törvényeket egyszer veszi fel, megőrzi a régieket és a kiemeltek adatait", async () => {
    // A regressziós minta működjön akkor is, ha az alaplista később bővül.
    const alap = (await teljesJogszabalyLista()).filter((t) => !/^2026-7[0-5]-/.test(t.documentId));
    const regi = alap.filter((j) => j.documentId.endsWith("-00-00")).slice(0, 4000);
    const xml = `<urlset>${regi.map((j) => hely(j.documentId)).join("")}
      ${hely("2026-71-00-00")}${hely("2026-71-00-00")}${hely("2026-72-00-00")}
      ${hely("2026-73-00-00").replace(NJT_BASE, "https://pelda.hu")}
      ${hely("2026-0003-00-00")}${hely("2026-4000-00-00")}${hely("../2026-75-00-00")}
    </urlset>`;
    const uj = napiLista(alap, ["2026-70-00-00"], xml);
    expect(uj.find((t) => t.documentId === "2013-5-00-00")?.rovidites).toBe("Ptk.");
    expect(uj.slice(alap.length).map((t) => t.slug)).toEqual([
      "2026-evi-lxx-torveny", "2026-evi-lxxi-torveny", "2026-evi-lxxii-torveny",
    ]);
    expect(napiLista(alap, uj.map((t) => t.documentId))).toEqual(uj);
    expect(() => napiLista(alap, [], xml.replace("</urlset>", ""))).toThrow("Hiányos");
    expect(() => napiLista(alap, [], "<urlset></urlset>")).toThrow("Hiányos");
    expect(() => napiLista(alap, [], SITEMAP)).toThrow("Hiányos");
    expect(() => napiLista(alap, ["../2026-71-00-00"])).toThrow("Érvénytelen");
  });

  it("az újraépítés a statikus listából hiányzó törvényt is átveszi a saját meta.json-jából", ({ onTestFinished }) => {
    const mappa = mkdtempSync(join(tmpdir(), "torvenylista-"));
    onTestFinished(() => rmSync(mappa, { recursive: true, force: true }));
    const ut = join(mappa, "jogszabalyok", "2026-evi-lxxi-torveny");
    mkdirSync(ut, { recursive: true });
    const meta = join(ut, "meta.json");
    writeFileSync(meta, JSON.stringify({ documentId: "2026-71-00-00" }));
    expect(indexLista([], mappa).map((j) => j.documentId)).toEqual(["2026-71-00-00"]);
    writeFileSync(meta, JSON.stringify({ documentId: "2026-72-00-00" }));
    expect(() => indexLista([], mappa)).toThrow("eltér");
  });
});
