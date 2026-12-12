// A hivatkozás-feloldó egységtesztje — a modulnak nincs futásidejű importja,
// ezért node:test-tel közvetlenül futtatható: node --test lib/hivatkozas-feloldas.test.ts

import test from "node:test";
import assert from "node:assert/strict";
import {
  hivatkozasFeloldo,
  jogszabalyFeloldas,
  normalizal,
  type FeloldhatoTetel,
} from "./hivatkozas-feloldas.ts";

const JOGSZABALYOK: FeloldhatoTetel[] = [
  { slug: "2013-evi-v-torveny", documentId: "2013-5-00-00", rovidites: "Ptk." },
  { slug: "2012-evi-c-torveny", documentId: "2012-100-00-00", rovidites: "Btk." },
  { slug: "2007-evi-cxxvii-torveny", documentId: "2007-127-00-00", rovidites: "Áfa tv." },
  { slug: "2013-evi-cxxii-torveny", documentId: "2013-122-00-00", rovidites: null },
  { slug: "2011-evi-cxcv-torveny", documentId: "2011-195-00-00", rovidites: null },
];

const HORGONYOK = [
  "elso-konyv",
  "12-sz",
  "18-sz-elovasarlasi-jog",
  "18-a-sz",
  "180-sz-zaro-rendelkezesek",
  "6-272-sz-megbizasi-szerzodes",
  "6-272-sz-megbizasi-szerzodes-2",
];

const feloldo = hivatkozasFeloldo(JOGSZABALYOK, { slug: "2013-evi-v-torveny", horgonyok: HORGONYOK });

test("normalizal: kisbetű, ékezet és záró pont nélkül", () => {
  assert.equal(normalizal("  Áfa   tv.."), "afa tv");
  assert.equal(normalizal("Földforgalmi tv."), "foldforgalmi tv");
});

test("csupasz §: csak létező horgonyra old fel (pontos vagy <előtag>-… alak)", () => {
  // ugyanezek az előtagok állnak a packages/szoveg/test/hivatkozas.test.ts
  // paragrafusHorgony-tesztjében: 12-sz, 6-272-sz, 18-a-sz
  assert.deepEqual(feloldo({ paragrafus: "12. §" }), { horgony: "12-sz" });
  assert.deepEqual(feloldo({ paragrafus: "18. §" }), { horgony: "18-sz-elovasarlasi-jog" });
  assert.deepEqual(feloldo({ paragrafus: "18/A. §" }), { horgony: "18-a-sz" });
  assert.deepEqual(feloldo({ paragrafus: "180. §" }), { horgony: "180-sz-zaro-rendelkezesek" });
  // ütköző (-2 utótagú) másodpéldánynál az első horgony nyer
  assert.deepEqual(feloldo({ paragrafus: "6:272. §" }), { horgony: "6-272-sz-megbizasi-szerzodes" });
});

test("csupasz §: a pontosan egyező horgony megelőzi a korábbi <előtag>-… horgonyt", () => {
  const f = hivatkozasFeloldo(JOGSZABALYOK, {
    slug: "2013-evi-v-torveny",
    horgonyok: ["12-sz-cimes-masodpeldany", "12-sz", "13-sz-cim"],
  });
  assert.deepEqual(f({ paragrafus: "12. §" }), { horgony: "12-sz" });
  assert.deepEqual(f({ paragrafus: "13. §" }), { horgony: "13-sz-cim" });
});

test("csupasz §: hiányzó horgonyra null, az előtag nem illeszkedik részlegesen", () => {
  assert.equal(feloldo({ paragrafus: "99. §" }), null);
  assert.equal(feloldo({ paragrafus: "1. §" }), null); // a „12-sz” és a „18-sz…” nem „1-sz”
  assert.equal(feloldo({ paragrafus: "6:27. §" }), null);
  assert.equal(feloldo({ paragrafus: "18/B. §" }), null);
  assert.equal(feloldo({}), null);
});

test("megjelölés: a hivatkozott jogszabály slugja, fragment nélkül", () => {
  assert.deepEqual(feloldo({ documentId: "2012-100-00-00", megjeloles: "2012. évi C. törvény" }), {
    slug: "2012-evi-c-torveny",
  });
  assert.deepEqual(
    feloldo({ documentId: "2012-100-00-00", megjeloles: "2012. évi C. törvény", paragrafus: "12. §" }),
    { slug: "2012-evi-c-torveny" },
  );
  assert.equal(feloldo({ documentId: "1900-1-00-00", paragrafus: "12. §" }), null);
});

test("rövidítés: pontos, tömörített és alias-táblás feloldás", () => {
  assert.deepEqual(feloldo({ rovidites: "Btk", paragrafus: "12. §" }), { slug: "2012-evi-c-torveny" });
  assert.deepEqual(feloldo({ rovidites: "Áfa tv", paragrafus: "18/A. §" }), {
    slug: "2007-evi-cxxvii-torveny",
  });
  assert.deepEqual(feloldo({ rovidites: "Áfa", paragrafus: "18/A. §" }), { slug: "2007-evi-cxxvii-torveny" });
  // ROVIDITES_ALIAS: az indexben nincs rövidítés, a kézi tábla adja
  assert.deepEqual(feloldo({ rovidites: "Fftv", paragrafus: "18. §" }), { slug: "2013-evi-cxxii-torveny" });
  assert.deepEqual(feloldo({ rovidites: "Földforgalmi tv", paragrafus: "18. §" }), {
    slug: "2013-evi-cxxii-torveny",
  });
});

test("feloldatlan rövidítés: null, akkor is, ha a § a saját szövegben létezik", () => {
  assert.equal(feloldo({ rovidites: "Vhr", paragrafus: "12. §" }), null);
  // alias ismert, de a jogszabály nincs az indexben
  assert.equal(feloldo({ rovidites: "Szjt", paragrafus: "12. §" }), null);
  assert.equal(feloldo({ rovidites: "constructor", paragrafus: "12. §" }), null);
});

test("önhivatkozás: a megjelenített jogszabályra mutató hivatkozás csupasz §-ként viselkedik", () => {
  assert.deepEqual(feloldo({ rovidites: "Ptk", paragrafus: "6:272. §" }), {
    horgony: "6-272-sz-megbizasi-szerzodes",
  });
  assert.deepEqual(feloldo({ documentId: "2013-5-00-00", paragrafus: "12. §" }), { horgony: "12-sz" });
  assert.equal(feloldo({ documentId: "2013-5-00-00", paragrafus: "99. §" }), null);
  assert.equal(feloldo({ documentId: "2013-5-00-00" }), null); // § nélkül nincs hová linkelni
});

test("jogszabalyFeloldas: a `kereses` változatlan viselkedése (documentId, rövidítés, alias)", () => {
  const terkep = new Map(JOGSZABALYOK.map((t) => [t.slug, t]));
  assert.equal(jogszabalyFeloldas(terkep, { documentId: "2013-5-00-00" })?.slug, "2013-evi-v-torveny");
  assert.equal(jogszabalyFeloldas(terkep, { rovidites: "ptk" })?.slug, "2013-evi-v-torveny");
  assert.equal(jogszabalyFeloldas(terkep, { rovidites: "Áfa tv" })?.slug, "2007-evi-cxxvii-torveny");
  assert.equal(jogszabalyFeloldas(terkep, { rovidites: "Fftv" })?.slug, "2013-evi-cxxii-torveny");
  assert.equal(jogszabalyFeloldas(terkep, { rovidites: "Kérdés" }), undefined);
  assert.equal(jogszabalyFeloldas(terkep, {}), undefined);
});

test("azonos rövidítésnél a lista első tétele nyer", () => {
  const lista: FeloldhatoTetel[] = [
    { slug: "elso", documentId: "2000-1-00-00", rovidites: "Xy." },
    { slug: "masodik", documentId: "2000-2-00-00", rovidites: "Xy." },
  ];
  const f = hivatkozasFeloldo(lista, { slug: "harmadik", horgonyok: [] });
  assert.deepEqual(f({ rovidites: "Xy" }), { slug: "elso" });
});
