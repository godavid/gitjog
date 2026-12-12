// A napi delta állapotfájljából (`index/frissesseg.json` az adat-repóban) a
// hatálybalépési előrejelzés. A fájl a pipeline belső állapota, nem publikált
// API: az alakja a pipeline-nal együtt változhat, ezért itt minden mezőt
// ellenőrzünk, és a hibás bejegyzést eldobjuk, nem jelenítjük meg.

import { ADAT_REPO, ADAT_TAG } from "@/lib/adat";
import { ervenyesDatum } from "@/lib/api/datum";
import type { Elorejelzes, Varhato } from "@/lib/hatalybalepes";

export interface ElorejelzesAllapot {
  /** a legutóbbi napi ellenőrzés budapesti napja; `null`, ha a fájlban nincs érvényes */
  nap: string | null;
  elorejelzes: Elorejelzes;
}

const URL_FRISSESSEG = `https://raw.githubusercontent.com/${ADAT_REPO}/main/index/frissesseg.json`;

/** njt-azonosító alak: URL-be és RSS-guidba kerül, ezért szűk karakterkészlet */
const DOCUMENT_ID_MINTA = /^[0-9A-Za-z]+(?:-[0-9A-Za-z]+){1,5}$/;

function targy(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

function varhato(x: unknown): Varhato | null {
  if (!targy(x)) return null;
  const { datum, verzio, elsoEszleles } = x;
  if (typeof datum !== "string" || !ervenyesDatum(datum)) return null;
  if (typeof verzio !== "number" || !Number.isSafeInteger(verzio) || verzio < 1) return null;
  if (typeof elsoEszleles !== "string" || !ervenyesDatum(elsoEszleles)) return null;
  return { datum, verzio, elsoEszleles };
}

/** A fájl tartalmából csak az ellenőrzött alakú bejegyzések maradnak. */
function ellenorzott(nyers: unknown): ElorejelzesAllapot {
  const gyoker = targy(nyers) ? nyers : {};
  const nap = typeof gyoker.nap === "string" && ervenyesDatum(gyoker.nap) ? gyoker.nap : null;
  const elorejelzes: Elorejelzes = {};
  if (targy(gyoker.elorejelzes)) {
    for (const [documentId, lista] of Object.entries(gyoker.elorejelzes)) {
      if (!DOCUMENT_ID_MINTA.test(documentId) || !Array.isArray(lista)) continue;
      const varhatok = lista.map(varhato).filter((v) => v !== null);
      if (varhatok.length > 0) elorejelzes[documentId] = varhatok;
    }
  }
  return { nap, elorejelzes };
}

/**
 * `null` kizárólag akkor, ha a fájl nem létezik (HTTP 404). Minden más hiba
 * dobódik: az átmeneti hibából nem lehet „nincs előrejelzés" állítás.
 */
export async function getElorejelzes(): Promise<ElorejelzesAllapot | null> {
  const valasz = await fetch(URL_FRISSESSEG, {
    next: { revalidate: 21600, tags: [ADAT_TAG] },
  });
  if (valasz.status === 404) return null;
  if (!valasz.ok) {
    throw new Error(`Adat-repo fetch hiba: HTTP ${valasz.status} — index/frissesseg.json`);
  }
  return ellenorzott(await valasz.json());
}
