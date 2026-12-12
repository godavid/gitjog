// A nap a budapesti ellenőrzési nap. Az NJT közzétételének időpontját nem ismerjük.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Jogszabaly } from "./config.js";
import { napiGyoztesek, UresVerziolistaHiba, type Idoallapot } from "./crawl.js";
import { napiLista } from "./torvenylista-generalas.js";

export const FRISSESSEG_FAJL = "index/frissesseg.json";
export const MAX_HALOZATI_HIBA = 20;

interface Varhato {
  datum: string;
  verzio: number;
  elsoEszleles: string;
}

export interface Frissesseg {
  nap: string;
  sitemapRendben: boolean;
  esedekes: number;
  sikertelen: string[];
  potlando: string[];
  anomaliak: string[];
  eltunt: string[];
  elorejelzes: Record<string, Varhato[]>;
}

export async function elozoJelentes(konyvtar: string): Promise<Frissesseg | undefined> {
  try {
    return JSON.parse(await readFile(join(konyvtar, FRISSESSEG_FAJL), "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
    throw e;
  }
}

// A hiányos sitemap nem állíthatja le a már ismert törvények ellenőrzését.
export async function napiForras(
  alap: Jogszabaly[], ismert: string[], letolt: () => Promise<string>,
) {
  for (let i = 0; i < 2; i++) {
    try {
      return { lista: napiLista(alap, ismert, await letolt()), sitemapRendben: true };
    } catch (e) {
      console.warn("[sitemap]", String(e));
    }
  }
  return { lista: napiLista(alap, ismert), sitemapRendben: false };
}

/** Az esedékes nap a megérkezésig a napi ellenőrzésben marad. */
export function esedekesDatumok(elozo: Frissesseg | undefined, id: string, ma: string): string[] {
  if (!elozo) return [];
  const vart = (elozo.elorejelzes[id] ?? []).filter((v) => v.datum <= ma).map((v) => v.datum);
  const hianyzo = elozo.eltunt.filter((e) => e.startsWith(id + "@")).map((e) => e.slice(id.length + 1));
  return [...new Set([...vart, ...hianyzo])];
}

// A HTTP-hibákat maga a crawler is újrapróbálja. Az üres vagy gyanúsan
// hiányos 200-as válasznál is kérjünk friss listát, mielőtt réteget váltanánk.
export async function ellenorzottLista(
  letolt: () => Promise<Idoallapot[]>, ismertenUres: boolean, esedekes: string[],
): Promise<{ mind: Idoallapot[]; eltunt: string[] }> {
  for (let i = 0; ; i++) {
    try {
      const mind = await letolt();
      const eltunt = esedekes.filter((datum) => !mind.some((a) => a.hatalyba === datum));
      // Visszavonás is lehet. A második érvényes listát feldolgozzuk és jelezzük az eltérést.
      if (eltunt.length && i === 0) continue;
      return { mind, eltunt };
    } catch (e) {
      if (ismertenUres && e instanceof UresVerziolistaHiba) return { mind: [], eltunt: [] };
      if (i > 0) throw e;
    }
  }
}

/** A jövőbeli verzió nem kerül a hatályos indexbe. Változáskor új észlelést kap. */
export function elorejelzes(mind: Idoallapot[], elozo: Varhato[], ma: string): Varhato[] {
  return napiGyoztesek(mind.filter((a) => a.hatalyba > ma)).map((a) => {
    const regi = elozo.find((v) => v.datum === a.hatalyba && v.verzio === a.version);
    return regi ?? { datum: a.hatalyba, verzio: a.version, elsoEszleles: ma };
  });
}

export function hibaFelvetel(j: Frissesseg, id: string): void {
  j.sikertelen.push(id);
  if (j.sikertelen.length > MAX_HALOZATI_HIBA) {
    throw new Error(
      `${j.sikertelen.length} verziólista-kérés hiúsult meg ${j.esedekes}-ből — njt-kimaradás vagy blokkolás? Nem commitolok. ${j.sikertelen.join(", ")}`,
    );
  }
}

/** A meglévő szétcsúszás-őr keretéből csak a még szabad helyet használjuk
 * újonnan felfedezett törvényekre. Egy törvény összes állapota együtt marad. */
export function potlasKivalasztas(darabok: Map<string, number>, keret: number): string[] {
  const potlando: string[] = [];
  // A legújabb törvények élveznek elsőbbséget.
  for (const [id, db] of [...darabok].sort(([a], [b]) => b.localeCompare(a, "hu", { numeric: true }))) {
    if (db <= keret) keret -= db;
    else potlando.push(id);
  }
  return potlando;
}

export function hianyok(j: Frissesseg): string[] {
  return [
    ...(!j.sitemapRendben ? ["A sitemap nem érhető el vagy hiányos."] : []),
    ...(j.sikertelen.length ? ["Sikertelen verziólisták: " + j.sikertelen.join(", ")] : []),
    ...(j.eltunt.length ? ["Eltűnt esedékes állapot: " + j.eltunt.join(", ")] : []),
    ...(j.potlando.length ? ["Pótlásra vár: " + j.potlando.join(", ")] : []),
    ...(j.anomaliak.length ? ["Terjedelem-anomália: " + j.anomaliak.join(", ")] : []),
  ];
}
