// A pipeline által generált szigorú Markdown-részhalmaz determinisztikus
// HTML-renderelése: headingek (##–####), bekezdések, két szintű listák,
// pipe-táblák. A #### headingek horgony-id-t kapnak (§-mélylinkek).
//
// XSS-invariáns: MINDEN szövegcsomópont esc()-en megy át (entitás-escape),
// és a generált attribútum-értékek (horgony-id, hivatkozás-href) [a-z0-9-]-re
// szűrtek — ellenséges markdown-bemenet sem tud tag-et vagy attribútumot
// injektálni. A hivatkozás-feloldó (`feloldo` opció) a md.ts számára NEM
// megbízható bemenet: a visszaadott `slug`-ot és `horgony`-t itt ellenőrizzük.
// Ezt az invariánst minden módosításnál tartsd fenn.
// INVARIANT: a packages/szoveg/test/md-xss.test.ts őrzi (ellenséges bemenet és
// feloldó, horgony-id és href karakterkészlet, kibocsátott tag-készlet).

import { hivatkozasokKeres, horgonyId, type Hivatkozas } from "@gitjog/szoveg";

/** entitás-escape szövegcsomóponthoz és attribútum-értékhez; az RSS-feedek is ezt használják */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// A horgony-generálás a megosztott csomagból jön: a keresőindex §-darabolása
// (packages/szoveg) ugyanezt hívja, így a mélylinkek bit szerint egyeznek.
export { horgonyId };

export interface Szakaszjegyzek {
  id: string;
  cim: string;
  szint: 2 | 3 | 4;
}

/**
 * `horgony`: ugyanazon jogszabály §-a; `slug`: másik jogszabály oldala.
 * Ikerpárja a lib/hivatkozas-feloldas.ts `HivatkozasCel`-je (a md.ts csak a
 * @gitjog/szoveg-ből importálhat, ezért él itt másolat): a kettőt együtt módosítsd.
 */
export interface HivatkozasCel {
  slug?: string;
  horgony?: string;
}

export interface MdRenderOpciok {
  /** hivatkozás → link-cél; `null` vagy érvénytelen cél esetén nincs link */
  feloldo?: (h: Hivatkozas) => HivatkozasCel | null;
}

const BIZTONSAGOS_AZONOSITO = /^[a-z0-9-]+$/;

/** A feloldó eredményéből href; csak [a-z0-9-] slug vagy horgony ad linket. */
function hivatkozasHref(cel: HivatkozasCel | null): string | null {
  if (!cel) return null;
  // Egy olvasás: lekérő esetén is pontosan az ellenőrzött érték kerül a HTML-be.
  const slug = cel.slug;
  if (slug !== undefined) {
    return typeof slug === "string" && BIZTONSAGOS_AZONOSITO.test(slug)
      ? `/jogszabaly/${slug}`
      : null;
  }
  const horgony = cel.horgony;
  return typeof horgony === "string" && BIZTONSAGOS_AZONOSITO.test(horgony)
    ? `#${horgony}`
    : null;
}

export function mdRender(
  md: string,
  opciok?: MdRenderOpciok,
): { html: string; jegyzek: Szakaszjegyzek[] } {
  const feloldo = opciok?.feloldo;
  // Bekezdés, listaelem és táblacella szövege: feloldó nélkül egyetlen esc(),
  // feloldóval a feloldott hivatkozások linkek, a többi darab esc()-en megy át.
  const szoveg = (s: string): string => {
    if (!feloldo) return esc(s);
    let html = "";
    let poz = 0;
    for (const t of hivatkozasokKeres(s)) {
      // a szövegcsomópont elején álló csupasz § a szakasz saját címkéje, nem hivatkozás
      if (t.kezdet === 0 && !t.hivatkozas.documentId && !t.hivatkozas.rovidites) continue;
      const href = hivatkozasHref(feloldo(t.hivatkozas));
      if (!href) continue;
      html += `${esc(s.slice(poz, t.kezdet))}<a class="hivatkozas" href="${href}">${esc(s.slice(t.kezdet, t.veg))}</a>`;
      poz = t.veg;
    }
    return html + esc(s.slice(poz));
  };
  const sorok = md.split("\n");
  const ki: string[] = [];
  const jegyzek: Szakaszjegyzek[] = [];
  const hasznaltIdk = new Map<string, number>(); // horgony-ütközések feloldásához
  let listaSzint = 0; // 0: nincs lista, 1: <ul>, 2: <ul><ul>
  let tablaban = false;
  let tablaSor = 0;

  const listaZar = (celSzint: number) => {
    while (listaSzint > celSzint) {
      ki.push("</ul>");
      listaSzint--;
    }
  };
  const tablaZar = () => {
    if (tablaban) {
      ki.push("</tbody></table></div>");
      tablaban = false;
      tablaSor = 0;
    }
  };

  for (const sor of sorok) {
    if (sor.trim() === "") {
      tablaZar();
      continue;
    }

    const heading = sor.match(/^(#{1,4}) (.+)$/);
    if (heading) {
      listaZar(0);
      tablaZar();
      const szint = heading[1]!.length;
      const cim = heading[2]!;
      if (szint === 1) {
        // A szöveg saját nyitó sora (a megjelölés) NEM h1: az oldal h1-je a
        // lap tetején áll, és tartalmazza a rövidítést is. Horgonyt itt sem
        // adunk — a jegyzék tartalma így változatlan (lásd horgony-invariáns).
        ki.push(`<h2 class="szoveg-fejcim">${esc(cim)}</h2>`);
      } else {
        // ismétlődő cím (pl. több "Értelmező rendelkezések" alcím) sorszámot kap
        const alap = horgonyId(cim);
        const eddig = hasznaltIdk.get(alap) ?? 0;
        hasznaltIdk.set(alap, eddig + 1);
        const id = eddig === 0 ? alap : `${alap}-${eddig + 1}`;
        if (!BIZTONSAGOS_AZONOSITO.test(id)) {
          ki.push(`<h${szint}>${esc(cim)}</h${szint}>`);
          continue;
        }
        jegyzek.push({ id, cim, szint: Math.min(szint, 4) as 2 | 3 | 4 });
        ki.push(
          `<h${szint} id="${id}">${esc(cim)}<a class="horgony" href="#${id}" aria-label="Hivatkozás: ${esc(cim)}">¶</a></h${szint}>`,
        );
      }
      continue;
    }

    if (sor.startsWith("| ")) {
      listaZar(0);
      if (!tablaban) {
        ki.push(`<div class="tabla-gorgeto" tabindex="0"><table><tbody>`);
        tablaban = true;
        tablaSor = 0;
      }
      // elválasztó sor (minden cellája csak kötőjel): átugorjuk — de a
      // kötőjellel KEZDŐDŐ valós adatcella (pl. "| -5% |") nem elválasztó!
      if (/^\|(?: *:?-{3,}:? *\|)+ *$/.test(sor)) continue;
      const cellak = sor
        .slice(1, sor.endsWith("|") ? -1 : undefined)
        .split(" | ")
        .map((c) => c.replace(/\\\|/g, "|").trim());
      const tag = tablaSor === 0 ? "th" : "td";
      ki.push(`<tr>${cellak.map((c) => `<${tag}>${szoveg(c)}</${tag}>`).join("")}</tr>`);
      tablaSor++;
      continue;
    }

    const alpont = sor.match(/^ {2}- (.+)$/);
    if (alpont) {
      tablaZar();
      if (listaSzint === 0) {
        ki.push("<ul>");
        listaSzint = 1;
      }
      if (listaSzint === 1) {
        ki.push("<ul>");
        listaSzint = 2;
      }
      ki.push(`<li>${szoveg(alpont[1]!)}</li>`);
      continue;
    }
    const pont = sor.match(/^- (.+)$/);
    if (pont) {
      tablaZar();
      listaZar(1);
      if (listaSzint === 0) {
        ki.push("<ul>");
        listaSzint = 1;
      }
      ki.push(`<li>${szoveg(pont[1]!)}</li>`);
      continue;
    }

    listaZar(0);
    tablaZar();
    ki.push(`<p>${szoveg(sor)}</p>`);
  }
  listaZar(0);
  tablaZar();
  return { html: ki.join("\n"), jegyzek };
}
