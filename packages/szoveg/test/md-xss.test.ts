// XSS-őr az apps/web/lib/md.ts mdRender()-éhez (csomaghatáron átnyúló import,
// az AGENTS.md importszabályaiban felsorolt kivétel, mint a szakaszok.test.ts-ben).
// Az invariáns: minden szövegcsomópont esc()-en megy át, a generált
// attribútum-értékek (horgony-id, hivatkozás-href) [a-z0-9-]-re szűrtek, és csak
// a rögzített tag-készlet kerül a kimenetbe — ellenséges hivatkozás-feloldó mellett is.
import { describe, expect, it } from "vitest";
import { mdRender, type HivatkozasCel } from "../../../apps/web/lib/md.js";
import type { Hivatkozas } from "../src/hivatkozas";

/** A md.ts által kibocsátott href-alakok: saját horgony vagy másik jogszabály oldala. */
const HREF_MINTA = /^(#[a-z0-9-]+|\/jogszabaly\/[a-z0-9-]+)$/;

/** A md.ts által kibocsátott tag-nevek; új tag csak tudatos bővítéssel kerülhet ide. */
const KIBOCSATOTT_TAGEK = new Set([
  "h2",
  "h3",
  "h4",
  "a",
  "p",
  "ul",
  "li",
  "div",
  "table",
  "tbody",
  "tr",
  "th",
  "td",
]);

/** A md.ts által kibocsátott attribútum-nevek. */
const KIBOCSATOTT_ATTRIBUTUMOK = new Set(["id", "class", "href", "aria-label", "tabindex"]);

const ELLENSEGES_MD = [
  "# <script>alert(1)</script> megjelölés",
  "",
  "Bekezdés <script>alert(1)</script> szöveggel és javascript:alert(1) hivatkozással.",
  "",
  '#### <img src=x onerror=1> " onmouseover="x',
  "",
  '- " onmouseover="x',
  '  - <b onmouseover="x">alpont</b>',
  "",
  '| " onmouseover="x | <script>alert(2)</script> |',
  "| --- | --- |",
  "| javascript:alert(1) | <td onerror=1> |",
].join("\n");

/**
 * A kimenet tag-jei (nyitó és záró) és a tag-ek közti szövegdarabok összefűzve.
 * Nem tisztító: a tesztállítások vizsgálják mindkét részt, a tag-eket külön.
 */
function szetszed(html: string): { tagek: string[]; szoveg: string } {
  const tagek = html.match(/<[^>]*>/g) ?? [];
  const szovegdarabok = html.split(/<[^>]*>/);
  return { tagek, szoveg: szovegdarabok.join("") };
}

/** Nincs <script, és minden tag csak a md.ts saját tag-jeit és attribútumait hordozza. */
function tagInvarians(html: string): void {
  const { tagek } = szetszed(html);
  expect(html).not.toContain("<script");
  for (const tag of tagek) {
    // a tag belsejéből levesszük a tag-nevet és a szabályos name="value" párokat;
    // ha bármi marad (pl. injektált onerror=1), az invariáns sérült
    const belso = tag.slice(1, -1).replace(/^\/?[a-z][a-z0-9]*/, "");
    const attribok = [...belso.matchAll(/ ([a-z-]+)="([^"]*)"/g)];
    const maradek = belso.replace(/ [a-z-]+="[^"]*"/g, "").trim();
    expect(maradek, `idegen tartalom a tagben: ${tag}`).toBe("");
    for (const [, nev, ertek] of attribok) {
      expect(KIBOCSATOTT_ATTRIBUTUMOK.has(nev!), `ismeretlen attribútum: ${nev} (${tag})`).toBe(true);
      if (nev === "href") expect(ertek).toMatch(HREF_MINTA);
    }
    const nev = tag.match(/^<\/?([a-z][a-z0-9]*)/)?.[1] ?? "";
    expect(KIBOCSATOTT_TAGEK.has(nev), `ismeretlen tag: ${tag}`).toBe(true);
  }
}

describe("mdRender XSS-invariáns", () => {
  const { html } = mdRender(ELLENSEGES_MD);
  const { tagek, szoveg } = szetszed(html);

  it("a bemenet minden < jele &lt;-ként jelenik meg, a szövegmaradékban nincs nyers < vagy \"", () => {
    const bemenetiKisebb = (ELLENSEGES_MD.match(/</g) ?? []).length;
    const kimenetiEntitas = (html.match(/&lt;/g) ?? []).length;
    expect(bemenetiKisebb).toBeGreaterThan(0);
    // a heading címe kétszer szerepel (szöveg + aria-label), ezért >=
    expect(kimenetiEntitas).toBeGreaterThanOrEqual(bemenetiKisebb);
    expect(szoveg).not.toMatch(/[<"]/);
  });

  it("nem kerül be <script, és minden tag csak a md.ts saját attribútumait hordozza", () => {
    tagInvarians(html);
  });

  it("üres azonosítóból nem készít hivatkozást, a címek sorszámozása megmarad", () => {
    const { html, jegyzek } = mdRender("## <&>\n## <&>");
    expect(html).toContain("<h2>&lt;&amp;&gt;</h2>");
    expect(jegyzek.map((s) => s.id)).toEqual(["-2"]);
    tagInvarians(html);
  });

  it("minden id és horgony-href csak [a-z0-9-] karaktert tartalmaz", () => {
    const idk = [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]!);
    const hrefek = [...html.matchAll(/ href="#([^"]*)"/g)].map((m) => m[1]!);
    expect(idk.length).toBeGreaterThan(0);
    for (const id of [...idk, ...hrefek]) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it("a kimenet tag-nevei a md.ts rögzített tag-készletének részhalmaza", () => {
    const nevek = new Set(tagek.map((t) => t.match(/^<\/?([a-z][a-z0-9]*)/)![1]!));
    expect(nevek.size).toBeGreaterThan(0);
    for (const nev of nevek) {
      expect(KIBOCSATOTT_TAGEK.has(nev), `ismeretlen tag: <${nev}>`).toBe(true);
    }
  });
});

/** Minden hivatkozást ugyanarra a célra old fel — a md.ts számára nem megbízható bemenet. */
const mindig = (cel: HivatkozasCel | null) => (): HivatkozasCel | null => cel;

/** A kimenet hivatkozás-linkjei: [href, szöveg] párok. */
function linkek(html: string): [string, string][] {
  return [...html.matchAll(/<a class="hivatkozas" href="([^"]*)">([^<]*)<\/a>/g)].map((m) => [m[1]!, m[2]!]);
}

describe("mdRender hivatkozás-linkek", () => {
  const MD = [
    "# 2013. évi V. törvény 1. §",
    "",
    "#### 12. § [A Ptk. 6:272. §-a]",
    "",
    "12. § (1) A 13. § (2) bekezdése és a Btk. 5. §-a szerint, lásd a 2012. évi C. törvény rendelkezéseit.",
    "",
    "- az a) pont a 14. §-ban",
    "  - 15. § alpont, de a 16. § is",
    "",
    "| 17. § | a 18/A. §-t |",
    "| --- | --- |",
    "| a Vhr. 19. §-a | 6:272. § és a 6:273. § |",
  ].join("\n");

  const feloldo = (h: Hivatkozas): HivatkozasCel | null => {
    if (h.rovidites === "Btk" || h.documentId === "2012-100-00-00") return { slug: "2012-evi-c-torveny" };
    if (h.rovidites || h.documentId) return null;
    return { horgony: `${h.paragrafus!.toLowerCase().replace(/[^a-z0-9]+/g, "-")}sz` };
  };

  it("feloldó nélkül a kimenet változatlan: nincs hivatkozás-link", () => {
    const { html } = mdRender(MD);
    expect(html).not.toContain('class="hivatkozas"');
    expect(mdRender(MD, {}).html).toBe(html);
    expect(html).toContain(
      "<p>12. § (1) A 13. § (2) bekezdése és a Btk. 5. §-a szerint, lásd a 2012. évi C. törvény rendelkezéseit.</p>",
    );
  });

  it("bekezdésben, listaelemben és táblacellában a feloldott hivatkozás link", () => {
    const { html } = mdRender(MD, { feloldo });
    expect(linkek(html)).toEqual([
      ["#13-sz", "13. §"],
      ["/jogszabaly/2012-evi-c-torveny", "Btk. 5. §"],
      ["/jogszabaly/2012-evi-c-torveny", "2012. évi C. törvény"],
      ["#14-sz", "14. §"],
      ["#16-sz", "16. §"],
      ["#18-a-sz", "18/A. §"],
      ["#6-273-sz", "6:273. §"],
    ]);
    expect(html).toContain('<p>12. § (1) A <a class="hivatkozas" href="#13-sz">13. §</a> (2) bekezdése és a ');
    expect(html).toContain('<li>az a) pont a <a class="hivatkozas" href="#14-sz">14. §</a>-ban</li>');
    expect(html).toContain('<td>6:272. § és a <a class="hivatkozas" href="#6-273-sz">6:273. §</a></td>');
    tagInvarians(html);
  });

  it("headingben nincs hivatkozás-link, és a jegyzék változatlan", () => {
    const sima = mdRender(MD);
    const { html, jegyzek } = mdRender(MD, { feloldo });
    expect(jegyzek).toEqual(sima.jegyzek);
    for (const heading of html.match(/<h[234][^>]*>.*?<\/h[234]>/g) ?? []) {
      expect(heading).not.toContain('class="hivatkozas"');
    }
    expect(html).toContain('<h2 class="szoveg-fejcim">2013. évi V. törvény 1. §</h2>');
  });

  it("a szövegcsomópont elején álló § (a szakasz saját címkéje) nem link", () => {
    const { html } = mdRender(MD, { feloldo });
    expect(html).toContain("<p>12. § (1) A ");
    expect(html).toContain("<li>15. § alpont, de a ");
    expect(html).toContain("<th>17. §</th>");
    expect(html).toContain("<td>6:272. § és a ");
  });

  it("feloldatlan hivatkozás (null) sima szöveg marad", () => {
    const { html } = mdRender(MD, { feloldo });
    expect(html).toContain("<td>a Vhr. 19. §-a</td>");
    expect(mdRender(MD, { feloldo: mindig(null) }).html).toBe(mdRender(MD).html);
  });
});

describe("mdRender XSS-invariáns ellenséges feloldóval", () => {
  const ELLENSEGES_HIVATKOZAS_MD = [
    "# <script>alert(1)</script> a Ptk. 1. §-a",
    "",
    'Lásd a <script>alert(1)</script>12. §<script>alert(2)</script> és a "13. §" onmouseover="x szöveget.',
    "",
    'A javascript:alert(1) 14. § és a Ptk. 6:272. §-a, valamint a 2013. évi V. törvény"><img src=x onerror=1> 15. §-a.',
    "",
    '#### 16. § <img src=x onerror=1> " onmouseover="x',
    "",
    '- a <b onmouseover="x">17. §</b> szerint',
    '  - a "18. §" és a <a href="javascript:alert(1)">19. §</a>',
    "",
    '| a 20. § | <script>alert(3)</script> a Btk. 21. §-a |',
    "| --- | --- |",
    '| a javascript:alert(1) 22. § | a 23. §" onerror="1 |',
  ].join("\n");

  const ELLENSEGES_CELOK: HivatkozasCel[] = [
    { slug: '"><script>alert(1)</script>' },
    { slug: "javascript:alert(1)" },
    { slug: "../../api/revalidate" },
    { slug: "//gonosz.example" },
    { slug: "Nagybetus" },
    { slug: 'a" onmouseover="alert(1)' },
    { slug: "a b" },
    { slug: "ok\n" },
    { slug: "" },
    { horgony: '"><script>alert(1)</script>' },
    { horgony: "javascript:alert(1)" },
    { horgony: 'x" onmouseover="alert(1)' },
    { horgony: "#dupla" },
    { horgony: "ékezetes" },
    { horgony: "" },
    // az érvénytelen slug mellett az érvényes horgony sem ad linket
    { slug: "javascript:alert(1)", horgony: "ok" },
    // típuson kívüli érték futásidőben: a feloldó nem megbízható
    { slug: 42 as unknown as string },
    { horgony: ["a"] as unknown as string },
    {},
  ];

  it("érvényes feloldóval az ellenséges szöveg mellett is csak ellenőrzött link születik", () => {
    for (const cel of [{ horgony: "12-sz" }, { slug: "2013-evi-v-torveny" }]) {
      const { html } = mdRender(ELLENSEGES_HIVATKOZAS_MD, { feloldo: mindig(cel) });
      expect(linkek(html).length).toBeGreaterThan(8);
      tagInvarians(html);
      expect(szetszed(html).szoveg).not.toMatch(/[<"]/);
      // a bemenet minden < jele entitás maradt: a linkek nem nyitottak rést az escape-en
      const bemenetiKisebb = (ELLENSEGES_HIVATKOZAS_MD.match(/</g) ?? []).length;
      expect((html.match(/&lt;/g) ?? []).length).toBeGreaterThanOrEqual(bemenetiKisebb);
    }
  });

  it("[a-z0-9-]-en kívüli slug vagy horgony nem ad linket: a kimenet a feloldó nélkülivel azonos", () => {
    const sima = mdRender(ELLENSEGES_HIVATKOZAS_MD).html;
    for (const cel of ELLENSEGES_CELOK) {
      const { html } = mdRender(ELLENSEGES_HIVATKOZAS_MD, { feloldo: mindig(cel) });
      expect(html, JSON.stringify(cel)).toBe(sima);
      tagInvarians(html);
    }
  });

  it("változó értékű lekérőnél is csak az ellenőrzött érték kerül a linkbe", () => {
    for (const mezo of ["slug", "horgony"]) {
      let olvasas = 0;
      const lekero = () => ++olvasas <= (mezo === "slug" ? 3 : 2) ? "jo" : 'x" idegen="y';
      const cel = mezo === "slug"
        ? { get slug() { return lekero(); } }
        : { get horgony() { return lekero(); } };
      const { html } = mdRender("A 12. § szerint", { feloldo: mindig(cel) });
      expect(olvasas).toBe(1);
      expect(linkek(html)).toEqual([[mezo === "slug" ? "/jogszabaly/jo" : "#jo", "12. §"]]);
      tagInvarians(html);
    }
  });

  it("vegyes feloldó: az ellenséges cél kimarad, az érvényes megmarad", () => {
    let i = 0;
    const valtakozo = (): HivatkozasCel => (i++ % 2 === 0 ? { slug: "javascript:alert(1)" } : { horgony: "ok-sz" });
    const { html } = mdRender(ELLENSEGES_HIVATKOZAS_MD, { feloldo: valtakozo });
    expect(linkek(html).length).toBeGreaterThan(0);
    for (const [href] of linkek(html)) expect(href).toBe("#ok-sz");
    expect(html).not.toContain("javascript:alert(1)\"");
    tagInvarians(html);
  });
});
