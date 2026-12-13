// Napi IndexNow-bejelentés: az elmúlt napokban a repóba FELVETT időállapotok
// (felvételi napló, `felveve`) jogszabály- és diff-oldalait küldi be. A hatálybalépés
// dátuma nem alkalmas szűrőnek: a késve felvett állapot dátuma régi. A Vercel cron hívja (ld. vercel.json),
// közvetlenül a napi delta workflow lefutása után.

import { getAllapotokSlug, getFelvetelNaplo } from "@/lib/adat";
import { ablakbaEso, indexNowUrlok, naploHonapok } from "@/lib/indexnow-url";
import { indexNowBekuldes } from "@/lib/indexnow";
import { OLDAL_URL } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

/** Ennyi napra visszamenőleg jelentünk be — a hézagot egy kimaradt futás se nyissa ki. */
const NAPOK = 3;

export async function GET(request: Request) {
  const titok = process.env.CRON_SECRET;
  // fail-closed: titok nélkül se legyen nyilvánosan hívható (kimenő IndexNow-spam)
  if (!titok || request.headers.get("authorization") !== `Bearer ${titok}`) {
    return Response.json({ hiba: "Nincs jogosultság" }, { status: 401 });
  }

  const most = new Date();
  const hatar = new Date(most.getTime() - NAPOK * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const naplok = await Promise.all(naploHonapok(most, NAPOK).map((h) => getFelvetelNaplo(h)));
  const felvettek = ablakbaEso(naplok.flatMap((n) => n ?? []), hatar);

  if (felvettek.length === 0) {
    return Response.json({ hatar, valtozas: 0, bekuldott: 0 });
  }

  // a diff-oldalhoz az előző időállapot kell: jogszabályonként egyszer olvassuk
  const slugok = [...new Set(felvettek.map((f) => f.slug))];
  const allapotok = new Map(
    await Promise.all(slugok.map(async (slug) => [slug, await getAllapotokSlug(slug)] as const)),
  );
  const urlok = indexNowUrlok(OLDAL_URL, felvettek, (slug, datum) => {
    const lista = allapotok.get(slug) ?? [];
    const i = lista.findIndex((a) => a.datum === datum);
    return i > 0 ? lista[i - 1]!.datum : null;
  });

  const eredmeny = await indexNowBekuldes(urlok);
  return Response.json({ hatar, valtozas: felvettek.length, ...eredmeny });
}
