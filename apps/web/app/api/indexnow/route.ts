// Napi IndexNow-bejelentés: az elmúlt napokban a repóba FELVETT időállapotok
// (felvételi napló, `felveve`) jogszabály- és diff-oldalait küldi be. A hatálybalépés
// dátuma nem alkalmas szűrőnek: a késve felvett állapot dátuma régi. A Vercel cron hívja (ld. vercel.json),
// közvetlenül a napi delta workflow lefutása után.

import { getAllapotokSlug, getFelvetelNaplo, type Allapot } from "@/lib/adat";
import { ablakbaEso, indexNowUrlok, naploHonapok } from "@/lib/indexnow-url";
import { indexNowBekuldes } from "@/lib/indexnow";
import { OLDAL_URL } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

/** Ennyi napra visszamenőleg jelentünk be — a hézagot egy kimaradt futás se nyissa ki. */
const NAPOK = 3;
/** ennyi jogszabály állapotlistája jön egyszerre a raw GitHubról */
const PARHUZAM = 4;

export async function GET(request: Request) {
  const titok = process.env.CRON_SECRET;
  // fail-closed: titok nélkül se legyen nyilvánosan hívható (kimenő IndexNow-spam)
  if (!titok || request.headers.get("authorization") !== `Bearer ${titok}`) {
    return Response.json({ hiba: "Nincs jogosultság" }, { status: 401 });
  }

  const most = new Date();
  const hatar = new Date(most.getTime() - NAPOK * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const naplok = await Promise.all(naploHonapok(most, NAPOK).map((h) => getFelvetelNaplo(h, "friss")));
  const felvettek = ablakbaEso(naplok.flatMap((n) => n ?? []), hatar);

  if (felvettek.length === 0) {
    return Response.json({ hatar, valtozas: 0, bekuldott: 0 });
  }

  // a diff-oldalhoz az előző időállapot kell: jogszabályonként egyszer olvassuk
  const slugok = [...new Set(felvettek.map((f) => f.slug))];
  // ennyi egyidejű lekérés még nem váltja ki a raw GitHub 429-ét (nagy napon százas nagyságrend)
  const allapotok = new Map<string, Allapot[]>();
  for (let i = 0; i < slugok.length; i += PARHUZAM) {
    const csoport = slugok.slice(i, i + PARHUZAM);
    const listak = await Promise.all(csoport.map((slug) => getAllapotokSlug(slug, "friss")));
    csoport.forEach((slug, j) => allapotok.set(slug, listak[j]!));
  }
  const szomszed = (slug: string, datum: string, eltolas: -1 | 1): string | null => {
    const lista = allapotok.get(slug) ?? [];
    const i = lista.findIndex((a) => a.datum === datum);
    return i === -1 ? null : (lista[i + eltolas]?.datum ?? null);
  };
  const urlok = indexNowUrlok(
    OLDAL_URL,
    felvettek,
    (slug, datum) => szomszed(slug, datum, -1),
    (slug, datum) => szomszed(slug, datum, 1),
  );

  const eredmeny = await indexNowBekuldes(urlok);
  return Response.json({ hatar, valtozas: felvettek.length, ...eredmeny });
}
