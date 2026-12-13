// Agent-őr: riasztás GitHub Issue-val. A napi delta hibáinál hívjuk —
// rossz adat SOHA nem kerül a repóba, helyette hangos riasztás megy
// (az issue-ról a GitHub emailt küld a gazdának). Dedup CÍM szerint: amíg
// ugyanezzel a címmel van nyitott `parser-riasztas` issue, nem nyitunk újat —
// egy másfajta hiba viszont akkor is saját issue-t kap, ha egy régi még nyitva.

import { createHash } from "node:crypto";

const CIMKE = "parser-riasztas";

/** Egy jogszabály ismert időállapota a terjedelem-őr viszonyítási alapjához. */
export interface Elozmeny {
  datum: string;
  /** az állapotot tartalmazó commit az adat-repóban (az indexből) */
  sha?: string;
  /** ebben a futásban már kiírt állapot szövege (még nincs sha-ja) */
  szoveg?: string;
}

export async function riaszt(cim: string, torzs: string): Promise<void> {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY; // pl. "godavid/magyar-jog"
  if (!token || !repo) {
    console.error(`[riasztás — nincs GITHUB_TOKEN/GITHUB_REPOSITORY] ${cim}\n${torzs}`);
    return;
  }
  const fejlecek = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "gitjog-agent-or",
    "Content-Type": "application/json",
  };
  try {
    const teljesCim = `🚨 ${cim}`;
    const nyitottak = await fetch(
      `https://api.github.com/repos/${repo}/issues?state=open&labels=${CIMKE}&per_page=50`,
      { headers: fejlecek },
    );
    if (nyitottak.ok) {
      const lista = (await nyitottak.json()) as { title?: string; html_url?: string }[];
      const azonos = lista.find((i) => i.title === teljesCim);
      if (azonos) {
        console.error(`[riasztás — már nyitva: ${azonos.html_url ?? ""}] ${cim}`);
        return;
      }
    }
    const valasz = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: "POST",
      headers: fejlecek,
      body: JSON.stringify({ title: teljesCim, body: torzs, labels: [CIMKE] }),
    });
    if (!valasz.ok) {
      console.error(`[riasztás — issue-nyitás sikertelen: HTTP ${valasz.status}] ${cim}`);
    } else {
      const issue = (await valasz.json()) as { html_url?: string };
      console.error(`[riasztás — issue nyitva] ${issue.html_url ?? ""}`);
    }
  } catch (e) {
    console.error(`[riasztás — hálózati hiba] ${cim} — ${String(e)}`);
  }
}

/**
 * Módosító törvény-e a cím alapján („…egyes törvények módosításáról”).
 *
 * Ezek szakaszai a hatálybalépés után sorra hatályukat vesztik — a módosítás
 * beépül a módosított törvénybe —, így a konszolidált szövegük menet közben
 * kiürül. Az állomány 46%-a (közel 2000 törvény) ilyen, tehát a zsugorodásuk
 * nem anomália, hanem a normális életciklusuk.
 */
export function modositoTorveny(cim: string): boolean {
  return /(?:módosításáról|törvénymódosításokról)$/iu.test(cim.trim());
}

/**
 * A terjedelem-változást egy beágyazott módosító blokk megjelenése vagy
 * kiürülése magyarázza-e (a „…szövegrész helyébe … lép” fordulatok száma
 * ugyanabba az irányba ugrik, mint a hossz).
 *
 * Sok érdemi törvény is tartalmaz módosító rendelkezéseket (a más törvényeket
 * módosító fejezetet), és ezek a hatálybalépésük napján ugyanúgy megjelennek,
 * majd másnap kiürülnek, mint a módosító törvényeké — a cím alapján viszont
 * nem ismerhetők fel. Valós eset (2026. évi XXXIV., 2026-09-27): 79 748 →
 * 233 444 → 94 755 karakter, 0 → 718 → 1 „helyébe”. A küszöb: legalább 20
 * fordulat, és a hosszváltozás minden 1000 karakterére legalább egy — egy
 * csonka vagy duplikált oldal ezt nem produkálja.
 */
export function modositoBlokkValtozas(regi: string, uj: string): boolean {
  const fordulatok = (s: string) => s.match(/helyébe/gu)?.length ?? 0;
  const dHossz = uj.length - regi.length;
  const dFordulat = fordulatok(uj) - fordulatok(regi);
  if (dHossz === 0 || Math.sign(dHossz) !== Math.sign(dFordulat)) return false;
  const k = Math.abs(dFordulat);
  return k >= 20 && (k * 1000) / Math.abs(dHossz) >= 1;
}

/** Ennél régebbi hatálybalépésű új állapot már nem a napi forgalom része. */
export const FRISS_NAPOK = 30;

/**
 * A szétcsúszás-őr ennyi új állapotot számol gyanúsnak: amelyik jogszabálynak
 * még nincs egyetlen ismert állapota sem (a lista bővült backfill nélkül), vagy
 * amelyik FRISS_NAPOK-nál régebben lépett hatályba (sérült/hiányos index).
 * A friss, előzménnyel bíró állapotok száma önmagában nem gyanús: a
 * negyedéves tömeges hatálybalépés valós — 2026-10-01-én ~210 törvénynek
 * lett új állapota, és a darabszám-alapú őr hat napig leállította a deltát.
 */
export function szetcsuszasGyanu(
  ujak: { datum: string; vanElozmeny: boolean }[],
  ma: string,
): number {
  const hatar = new Date(Date.parse(ma) - FRISS_NAPOK * 86_400_000).toISOString().slice(0, 10);
  return ujak.filter((u) => !u.vanElozmeny || u.datum < hatar).length;
}

/**
 * Régebbi-állapot-őr: az új állapot `hatalyba` napja régebbi-e a jogszabály
 * legutóbb ismert állapotánál. Ha igen, a legutóbbi ismert állapotot adja
 * vissza (a HEAD-nek azt kell mutatnia), különben undefined.
 *
 * Egy ilyen késve bekerülő régi állapot a HEAD szövegét is visszaállítja a
 * régi szövegre: a `1930-evi-xxxvii-torveny` 1930-as állapota (az indexből
 * hiányzott a 1970 előtti commit) így került a 2017-es szöveg fölé. A delta
 * ezért a régi állapot után a legutóbbi állapot szövegét újra commitolja
 * (HEAD-helyreállítás).
 */
export function regebbiAllapot<T extends { datum: string }>(
  ismert: T[],
  ujDatum: string,
): T | undefined {
  let utolso: T | undefined;
  for (const a of ismert) {
    if (!utolso || a.datum > utolso.datum) utolso = a;
  }
  return utolso && utolso.datum > ujDatum ? utolso : undefined;
}

/**
 * A terjedelem-őr viszonyítási alapja: az új állapot dátum szerint KÖZVETLENÜL
 * megelőző ismert állapot szövege (#47). A lemezen lévő szoveg.md nem jó alap:
 * ha ma egy késve bekerülő régi állapot írta ki utoljára, a következő állapotot
 * annak a szövegéhez mérné (hamis riasztás, vagy egy valódi anomália elfedése).
 *
 * `undefined`: nincs megelőző állapot, nincs mihez mérni. Ha a megelőző állapotnak
 * se szövege, se sha-ja nincs, a lemezen lévő szövegre esünk vissza.
 */
export async function elozmenySzoveg(
  elozmenyek: Elozmeny[],
  ujDatum: string,
  olvasShabol: (sha: string) => Promise<string>,
  lemezrol: () => Promise<string | undefined>,
): Promise<string | undefined> {
  let elozo: Elozmeny | undefined;
  for (const e of elozmenyek) {
    if (e.datum < ujDatum && (!elozo || e.datum > elozo.datum)) elozo = e;
  }
  if (!elozo) return undefined;
  if (elozo.szoveg !== undefined) return elozo.szoveg;
  if (elozo.sha) return olvasShabol(elozo.sha);
  return lemezrol();
}

/**
 * Bekerült-e a jogszabály egy mai állapota, ha a jogszabály `anomaliaDatum`
 * napú állapota terjedelem-anomáliára futott (undefined: nem futott).
 *
 * A napi delta dátum szerint növekvő sorrendben dolgozik, és az első anomália
 * után a jogszabály további mai állapotait kihagyja; az anomália ELŐTTI mai
 * állapotai viszont már commitolódtak. Ezeknek az indexbe, a felvételi naplóba
 * és a HEAD-helyreállításba is be kell kerülniük (#38) — a jogszabály egészét
 * kidobni ezért hiba.
 */
export function bekerultAllapot(datum: string, anomaliaDatum: string | undefined): boolean {
  return anomaliaDatum === undefined || datum < anomaliaDatum;
}

/**
 * Kell-e HEAD-helyreállítás: a jogszabály ma bekerült állapotai közül a
 * legújabb is régebbi a legutóbb ismert állapotánál, így a HEAD szövege a régi
 * szöveg lett. Ha ma semmi nem került be belőle, nincs mit helyreállítani.
 */
export function helyreallitasKell(maiDatumok: string[], utolsoDatum: string): boolean {
  if (maiDatumok.length === 0) return false;
  return maiDatumok.reduce((m, d) => (d > m ? d : m)) < utolsoDatum;
}

/**
 * A 2026. évi LXI. törvény 1–11. §-a és mind a négy melléklete kiürült
 * (https://njt.jog.gov.hu/jogszabaly/2026-61-00-00.2, 2–16. lábjegyzet).
 * Az 5%-os alsó határ változatlan. Csak a teljes, ellenőrzött Markdown
 * fogadható el erre az egy hatálynapra, bármely eltérésnél marad az őr.
 */
export function igazoltRovidules(id: string, verzio: number, nap: string, md: string): boolean {
  return id === "2026-61-00-00" && verzio === 2 && nap === "2026-10-23" &&
    createHash("sha256").update(md).digest("hex") ===
      "6f0491f0c727905b4d4062f2fd939e48446db29de2ddb05f1528a13c062ec102";
}

/** A terjedelem-őr hibája — a hívó ezt jogszabályonként kezeli, nem futás-szinten. */
export class TerjedelemAnomalia extends Error {}

/**
 * Terjedelem-őr: az új szöveg gyanús mértékű zsugorodása/duzzadása njt-törésre
 * utal (pl. üres vagy csonka oldal) — ilyenkor inkább hibázunk, mint commitolunk.
 *
 * A `zsugorodhat` jelzés (módosító törvény) MINDKÉT küszöböt elengedi, a teljes
 * eltűnés (5% alá) kivételével — a cím és a preambulum ugyanis a kiürült
 * módosító törvényekben is megmarad. A duzzadás azért nem gyanús: egy több
 * lépcsőben hatályba lépő módosító törvény szakaszai a hatálybalépésük napján
 * megjelennek a konszolidált szövegben, majd másnap, beépülve a módosított
 * törvénybe, kiürülnek. Valós eset (2026. évi XVIII.): 16 590 → 111 538 →
 * 17 225 karakter három egymást követő időállapotban — ez a normális
 * életciklus, 2026-08-26-tól mégis kilenc napra leállította a napi deltát.
 */
export function terjedelemEllenorzes(
  regiHossz: number,
  ujHossz: number,
  mi: string,
  opciok: { zsugorodhat?: boolean } = {},
): void {
  if (regiHossz < 10_000) return; // kis fájlnál a nagy relatív ugrás normális
  const arany = ujHossz / regiHossz;
  const also = opciok.zsugorodhat ? 0.05 : 0.5;
  const felso = opciok.zsugorodhat ? Infinity : 2.0;
  if (arany < also || arany > felso) {
    throw new TerjedelemAnomalia(
      `Terjedelem-anomália (${mi}): ${regiHossz} → ${ujHossz} kar (${(arany * 100).toFixed(0)}%) — nem commitolom`,
    );
  }
}
