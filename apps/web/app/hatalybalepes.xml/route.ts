// A hatálybalépési naptár RSS-feedje: a kihirdetett, de még nem hatályos
// időállapotok. A route handler GET-je alapból nem cache-elt (Next 15 óta),
// ezért kell a force-static + revalidate páros.

import { hatalybalepesNaptar, njtUrl } from "@/lib/api/hatalybalepes";
import { jogszabalyUrl } from "@/lib/api/kozos";
import { hatarozatlan } from "@/lib/hatalybalepes";
import { OLDAL_URL } from "@/lib/sitemap";

export const dynamic = "force-static";
export const revalidate = 21600;

const DARAB = 100;

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** RFC 822 dátum egy napból; jövőbeli időpont soha nem megy ki (a feedolvasók eldobnák) */
function rssDatum(nap: string, most: number): string {
  return new Date(Math.min(Date.parse(nap), most)).toUTCString();
}

export async function GET() {
  const most = Date.now();
  const naptar = await hatalybalepesNaptar();
  // a 3000. évi dátumú tétel nem naptári nap (lásd hatarozatlan()): nincs meghirdethető dátuma
  const tetelek = naptar.tetelek.filter((t) => !hatarozatlan(t.datum)).slice(0, DARAB);

  const sorok = tetelek
    .map((t) => {
      const nev = t.rovidites ?? t.megjeloles;
      const njt = njtUrl(t.documentId, t.verzio);
      const leiras =
        `${t.megjeloles}${t.cim ? ` ${t.cim}` : ""} — a kihirdetett szöveg szerint ${t.datum} napján új időállapot lép hatályba. ` +
        `Előrejelzés: a dátum a hatálybalépésig elmozdulhat vagy eltűnhet. A szöveg az njt-n: ${njt}`;
      return [
        "    <item>",
        `      <title>${esc(`${t.datum} — ${nev}`)}</title>`,
        `      <link>${esc(t.slug ? jogszabalyUrl(t.slug) : njt)}</link>`,
        `      <guid isPermaLink="false">${esc(`${t.documentId}@${t.datum}`)}</guid>`,
        `      <pubDate>${rssDatum(t.elsoEszleles, most)}</pubDate>`,
        `      <description>${esc(leiras)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>GitJog — hatálybalépési naptár</title>",
    `    <link>${OLDAL_URL}/hatalybalepes</link>`,
    `    <atom:link href="${OLDAL_URL}/hatalybalepes.xml" rel="self" type="application/rss+xml" />`,
    "    <description>A már kihirdetett, de még nem hatályos magyar törvénymódosítások a várt hatálybalépés napjával. Előrejelzés: a dátumok ideiglenesek.</description>",
    "    <language>hu</language>",
    ...(naptar.nap ? [`    <lastBuildDate>${rssDatum(naptar.nap, most)}</lastBuildDate>`] : []),
    ...(sorok ? [sorok] : []),
    "  </channel>",
    "</rss>",
  ].join("\n");

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
