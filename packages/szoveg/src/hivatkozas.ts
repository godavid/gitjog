// Jogszabály-hivatkozás felismerése szabad szövegből: „Fftv. 18. §",
// „2013. évi CXXII. törvény", „Ptk. 6:272. §". Az agent egyetlen `kereses`
// hívást ad — ha a lekérdezés hivatkozásnak néz ki, az index oldja fel
// (pontos, olcsó), csak különben megy teljes szövegű keresésre.
//
// A parser csak JELÖLTET ad: a rövidítést a hívónak kell az index ellen
// ellenőriznie („Kérdés." is átmenne a mintán). Megjelölésnél a documentId-t
// építjük fel, mert az index kulcsa az, nem a szabadon írt megjelölés.

import { romaibolArab } from "./romai";
import { horgonyId, type Szakasz } from "./szakaszok";

export interface Hivatkozas {
  /** „2013-122-00-00" — csak megjelölés-alakból */
  documentId?: string;
  /** kanonikus alak: „2013. évi CXXII. törvény" */
  megjeloles?: string;
  /** a beírt rövidítés-jelölt, záró pont nélkül („Ptk", „Áfa tv") */
  rovidites?: string;
  /** kanonikus §-alak: „18. §", „6:272. §", „18/A. §" */
  paragrafus?: string;
}

// A római szám után szóhatár kell: „2012. évi igazságügyi változások” ne legyen
// „2012. évi I.” (az `i` az „igazságügyi” első betűje).
const MEGJELOLES = /^(\d{4})\.?\s*évi\s+([ivxlcdm]+)(?![\p{L}\d])\.?\s*(?:törvény|tv\.?)?/iu;
// korlátos számjegyek: a nyílt \d+ hosszú számsoron négyzetes (ReDoS)
const PARAGRAFUS = /(\d{1,5}(?::\d{1,5})?(?:\/[a-z])?)\.?\s*§/i;
// 1–2 szó, az első nagybetűs, max 12 karakter — „Ptk.", „Fftv.", „Áfa tv."
const ROVIDITES = /^([A-ZÁÉÍÓÖŐÚÜŰ][A-Za-záéíóöőúüű]{0,11}\.?(?:\s+tv\.?)?)$/;

/** évszám + római sorszám → documentId és kanonikus megjelölés; érvénytelen római számra `null` */
function megjelolesHivatkozas(ev: string, romai: string): Hivatkozas | null {
  let arab: number;
  try {
    arab = romaibolArab(romai);
  } catch {
    return null;
  }
  return { documentId: `${ev}-${arab}-00-00`, megjeloles: `${ev}. évi ${romai.toUpperCase()}. törvény` };
}

/** „Áfa  tv." → „Áfa tv": záró pont nélkül, egyszeres szóközzel */
function roviditesAlak(r: string): string {
  return r.replace(/\.$/, "").replace(/\s+/g, " ");
}

/** „18/a" → „18/A. §" */
function paragrafusAlak(szam: string): string {
  return `${szam.toUpperCase()}. §`;
}

export function hivatkozasParse(q: string): Hivatkozas | null {
  const szoveg = q.trim().replace(/\s+/g, " ");
  if (!szoveg) return null;

  const eredmeny: Hivatkozas = {};
  let maradek = szoveg;

  const p = PARAGRAFUS.exec(maradek);
  if (p) {
    eredmeny.paragrafus = paragrafusAlak(p[1]!);
    maradek = (maradek.slice(0, p.index) + maradek.slice(p.index + p[0].length)).trim();
  }

  const m = MEGJELOLES.exec(maradek);
  if (m) {
    const megjeloles = megjelolesHivatkozas(m[1]!, m[2]!);
    return megjeloles && { ...eredmeny, ...megjeloles };
  }

  // A § mögötti maradék rövidítés lehet; § nélkül csak rövid, nagybetűs alak számít.
  const r = ROVIDITES.exec(maradek.replace(/[,;]$/, ""));
  if (r) {
    eredmeny.rovidites = roviditesAlak(r[1]!);
    return eredmeny;
  }
  return null;
}

// ── Futó szöveg szkennelése ────────────────────────────────────────────────
// A fenti minták korlátos, globális változatai: egy sor 100 KB is lehet, és a
// szkenner minden jogszabály-renderelésnél fut, ezért minden kvantor korlátos,
// a §-onkénti környezetvizsgálat pedig legfeljebb ABLAK karaktert néz vissza.
//
// Pontosság a találati arány előtt: jogi szövegben a hamis link rosszabb a
// hiányzónál. Csupasz (csak `paragrafus`) találat ezért csak akkor születik, ha
// a § előtt nem áll más jogforrásra utaló szó.

const BETU = "A-Za-záéíóöőúüűÁÉÍÓÖŐÚÜŰ";
const NAGYBETU = "A-ZÁÉÍÓÖŐÚÜŰ";
const SZAM = String.raw`\d{1,5}(?::\d{1,5})?(?:\/[a-z])?`;
const ABLAK = 120;
const LANC_MAX = 60;

const MEGJELOLES_G =
  /(?<!\d)(\d{4})\.?\s{0,2}évi\s{1,2}([ivxlcdm]{1,12})\.?\s{0,2}(?:törvény|tv\b\.?)/gi;
const PARAGRAFUS_G = new RegExp(String.raw`(?<![\w:\/])(${SZAM})\.?\s{0,2}§`, "gi");
// „12., 13. és 14. §", „12–14. §": a § előtti felsorolás; a környezet a felsorolás elejénél dől el
const FELSOROLAS = new RegExp(
  String.raw`(?<![\d:/])${SZAM}\.?(?:,\s?|\s(?:és|vagy|valamint|illetve)\s|\s?[–-]\s?)(?:az?\s)?$`,
  "i",
);
// a § előtt álló rövidítés-jelölt: „Ptk.", „Áfa tv.", „(a továbbiakban: Ptk.)"
const ROVIDITES_VEG = new RegExp(
  String.raw`(?<![${BETU}\d])([${NAGYBETU}][${BETU}]{0,11}\.?(?:\s{1,2}tv\.?)?)\)?$`,
);
// mondatkezdő névelő és mutató szó nem rövidítés
const NEM_ROVIDITES = /^(?:A|Az|E|Ezen|Jelen)$/;
const E_TORVENY = new RegExp(String.raw`(?<![${BETU}])(?:e|ezen|jelen)\s{1,2}törvény$`, "i");
// más jogforrásra utaló szó közvetlenül a § előtt (ragozva is): a § nem a jelen törvényé
const MAS_JOGFORRAS = /törvény|rendelet|határozat|irányelv|^(?:tvr?|vhr)\.?$/i;
const ZAROJEL = /\s{1,2}\(a továbbiakban:\s{1,2}[^()]{1,40}\)$/i;
// két § közti kötés, amelyen át a környezet öröklődik: „§-a és a", „§ (1) bekezdése, ",
// „§ (1) bekezdés a) pontja és", „§ (1) és (2) bekezdése, valamint", „§–"
const TAGOLO = String.raw`(?:[–-]|,\s|\s(?:és|vagy)\s)`;
const LANC = new RegExp(
  String.raw`^(?:-[a-záéíóöőúüű]{1,8})?` +
    String.raw`(?:\s\(\d{1,3}\)(?:${TAGOLO}\(\d{1,3}\)){0,8}\s{1,2}bekezdés[a-záéíóöőúüű]{0,8})?` +
    String.raw`(?:\s[a-z]{1,2}\)(?:${TAGOLO}[a-z]{1,2}\)){0,8}\s{1,2}pont[a-záéíóöőúüű]{0,8})?` +
    String.raw`(?:,\s{1,2}(?:(?:és|vagy|valamint|illetve)\s{1,2})?|\s(?:és|vagy|valamint|illetve)\s{1,2}|\s?[–-]\s?)` +
    String.raw`(?:az?\s{1,2})?$`,
);
// mondathatár két § között: írásjel, szóköz, majd nagybetűs (vagy „(2) Nagybetűs") folytatás
const MONDATHATAR = new RegExp(String.raw`[.!?;]\s{1,2}(?:\(\d{1,3}\)\s)?[${NAGYBETU}]`);

export interface HivatkozasTalalat {
  /** a találat első karakterének indexe */
  kezdet: number;
  /** a találat utáni első karakter indexe; a rag („-a", „-ban") már kívül esik */
  veg: number;
  hivatkozas: Hivatkozas;
}

/**
 * Egy § környezete: `null` = más (fel nem ismert) jogforrásé, nincs találat;
 * üres objektum = a jelen törvény csupasz §-a; különben a hivatkozott törvény.
 */
type Kornyezet = Hivatkozas | null;

/**
 * Hivatkozások egy sor futó szövegben, növekvő sorrendben, átfedés nélkül:
 * megjelölés („2013. évi V. törvény", mögötte opcionális §), rövidítés + §
 * („Ptk. 6:272. §", `rovidites`-ként — a hívó oldja fel az index ellen) és
 * csupasz § („a 12. § (3) bekezdése", csak `paragrafus`).
 */
export function hivatkozasokKeres(szoveg: string): HivatkozasTalalat[] {
  const megjelolesek: HivatkozasTalalat[] = [];
  const megjelolesVeg = new Map<number, number>(); // veg → index a megjelolesek-ben
  for (const m of szoveg.matchAll(MEGJELOLES_G)) {
    const hivatkozas = megjelolesHivatkozas(m[1]!, m[2]!);
    if (!hivatkozas) continue;
    const veg = m.index + m[0].length;
    megjelolesVeg.set(veg, megjelolesek.length);
    megjelolesek.push({ kezdet: m.index, veg, hivatkozas });
  }

  const paragrafusok: HivatkozasTalalat[] = [];
  const beolvadt = new Set<number>(); // §-sal egy találattá olvadt megjelölések
  let elozo: { veg: number; kornyezet: Kornyezet } | undefined;

  for (const m of szoveg.matchAll(PARAGRAFUS_G)) {
    const k = m.index;
    const veg = k + m[0].length;
    // Visszafelé, egyesével: a hosszú felsorolás közepén nem kezdődhet saját §.
    let p = k;
    while (k - p < ABLAK) {
      const tag = FELSOROLAS.exec(szoveg.slice(Math.max(0, p - 32), p));
      if (!tag) break;
      p -= tag[0].length;
    }
    const elotte = szoveg.slice(Math.max(0, p - ABLAK), p).trimEnd();
    // A névelő csak akkor ugorható át, ha nem írásjel után áll: a „törvény, a 3. §"
    // új felsorolási tag, a § ott nem az előző jogforrásé.
    const neveloNelkul = elotte.replace(/(?<![,;:\s])\s{1,2}az?$/, "");
    const elotteVeg = elotte.length === 0 ? p : Math.max(0, p - ABLAK) + elotte.length;

    let kornyezet: Kornyezet;
    let kezdet = k;
    const zarojel = ZAROJEL.exec(elotte);
    const megjelolesIdx = elotteVeg < p ? megjelolesVeg.get(elotteVeg - (zarojel?.[0].length ?? 0)) : undefined;
    const rovidites = ROVIDITES_VEG.exec(elotte);
    if (k - p >= ABLAK) {
      kornyezet = null;
    } else if (megjelolesIdx !== undefined) {
      const megjeloles = megjelolesek[megjelolesIdx]!;
      kornyezet = megjeloles.hivatkozas;
      if (p === k && !zarojel) {
        kezdet = megjeloles.kezdet;
        beolvadt.add(megjelolesIdx);
      }
    } else if (rovidites && !NEM_ROVIDITES.test(rovidites[1]!)) {
      kornyezet = { rovidites: roviditesAlak(rovidites[1]!) };
      // zárójeles alaknál („(a továbbiakban: Ptk.) 6:272. §") a link csak a §-ra kerül
      if (p === k && !rovidites[0].endsWith(")")) kezdet = elotteVeg - rovidites[0].length;
    } else if (
      elozo &&
      p - elozo.veg >= 0 &&
      p - elozo.veg <= LANC_MAX &&
      LANC.test(szoveg.slice(elozo.veg, p))
    ) {
      kornyezet = elozo.kornyezet;
    } else if (E_TORVENY.test(neveloNelkul)) {
      kornyezet = {};
    } else if (
      MAS_JOGFORRAS.test(/\S{1,40}$/.exec(neveloNelkul)?.[0] ?? "") ||
      (neveloNelkul !== elotte && neveloNelkul.endsWith(".") && ROVIDITES_VEG.test(neveloNelkul))
    ) {
      kornyezet = null;
    } else if (
      elozo &&
      (elozo.kornyezet === null || elozo.kornyezet.documentId || elozo.kornyezet.rovidites) &&
      p - elozo.veg >= 0 &&
      (p - elozo.veg <= LANC_MAX || !MONDATHATAR.test(szoveg.slice(elozo.veg, p)))
    ) {
      // Az előző § más jogforrásé volt, és ez a § a közelében vagy ugyanabban a
      // mondatban áll, de a kötés nem ismerhető fel: nem tudjuk, kié — nincs link.
      kornyezet = null;
    } else {
      kornyezet = {};
    }

    elozo = { veg, kornyezet };
    if (kornyezet) {
      paragrafusok.push({
        kezdet,
        veg,
        hivatkozas: { ...kornyezet, paragrafus: paragrafusAlak(m[1]!) },
      });
    }
  }

  const osszes = [...megjelolesek.filter((_, i) => !beolvadt.has(i)), ...paragrafusok].sort(
    (a, b) => a.kezdet - b.kezdet,
  );
  // az átfedés-mentesség szerződés: ütközésnél a korábban kezdődő találat marad
  const eredmeny: HivatkozasTalalat[] = [];
  let utolsoVeg = 0;
  for (const t of osszes) {
    if (t.kezdet < utolsoVeg) continue;
    eredmeny.push(t);
    utolsoVeg = t.veg;
  }
  return eredmeny;
}

/** a § kanonikus alakjából a heading-horgony előtagja: „6:272. §" → „6-272-sz" */
export function paragrafusHorgony(paragrafus: string): string {
  return horgonyId(paragrafus);
}

/**
 * Egy § megkeresése a darabolt szakaszok között. A heading horgonya
 * „18-sz-elovasarlasi-jog" vagy csak „18-sz"; az ütközésfeloldó „-2" utótagú
 * másodpéldány is illeszkedik, de az első találat nyer.
 */
export function szakaszKeres(szakaszok: Szakasz[], paragrafus: string): Szakasz | undefined {
  const elotag = paragrafusHorgony(paragrafus);
  return szakaszok.find((s) => s.horgony === elotag || s.horgony.startsWith(`${elotag}-`));
}
