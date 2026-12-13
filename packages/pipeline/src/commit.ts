// Git commit-pipeline az adat-repóhoz: dátumhelyes commit-stream építése.
// Egy commit = egy hatálybalépési nap, benne az aznap változott összes fájl;
// az authored + committer date a hatálybalépés napja.

import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { ADAT_REPO_URL, NJT_BASE, type Jogszabaly } from "./config.js";

const execFileP = promisify(execFile);
const GYOKER = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const ADAT_REPO_DIR = process.env.NYILT_ADAT_REPO_DIR ?? join(GYOKER, "data", "repo");

/** a commit-szerző az adat-repóban */
const BOT_NEV = "GitJog";
const BOT_EMAIL = "info@remenyfarm.hu";

/**
 * A commit-dátum env-változói. A git nem tud 1970 előtti (negatív epoch)
 * commit-dátumot tárolni, ezért a történeti (pl. 1902-es) hatálybalépések a
 * korszakhatárra kerülnek — a valós dátum a commit-üzenetben és a meta.json
 * allapotok-listájában él. Dél, magyar idő szerint: így a nap minden
 * időzónában stabil. Dátum nélkül nem ad dátum-kulcsot (a git az órát veszi).
 */
export function datumEnv(datum?: string): Record<string, string> {
  if (!datum) return {};
  const clampelt = datum < "1970-01-01" ? "1970-01-01" : datum;
  const stamp = `${clampelt}T12:00:00+01:00`;
  return { GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp };
}

export async function git(
  args: string[],
  opts: { datum?: string; cwd?: string; bemenet?: string } = {},
): Promise<string> {
  const env = { ...process.env, ...datumEnv(opts.datum) };
  env.GIT_AUTHOR_NAME = BOT_NEV;
  env.GIT_AUTHOR_EMAIL = BOT_EMAIL;
  env.GIT_COMMITTER_NAME = BOT_NEV;
  env.GIT_COMMITTER_EMAIL = BOT_EMAIL;
  const folyamat = execFileP("git", ["-C", opts.cwd ?? ADAT_REPO_DIR, ...args], {
    env,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (opts.bemenet !== undefined && folyamat.child.stdin) {
    await Promise.all([folyamat, pipeline([opts.bemenet], folyamat.child.stdin)]);
  }
  return (await folyamat).stdout;
}

export async function repoInit(): Promise<void> {
  await mkdir(ADAT_REPO_DIR, { recursive: true });
  await execFileP("git", ["init", "-b", "main", ADAT_REPO_DIR]);
  await git(["remote", "add", "origin", ADAT_REPO_URL]);
}

export async function fajlIras(relUt: string, tartalom: string): Promise<void> {
  const teljes = join(ADAT_REPO_DIR, relUt);
  await mkdir(dirname(teljes), { recursive: true });
  await writeFile(teljes, tartalom, "utf8");
}

/**
 * Stage + commit. Ha tartalmilag nincs változás (pl. crash utáni újrafutásnál a
 * determinisztikus kimenet már commitolva van), NEM commitol és false-t ad —
 * így a megszakadt backfill duplikáció nélkül folytatható.
 */
export async function commit(uzenet: string, datum?: string): Promise<boolean> {
  await git(["add", "-A"]);
  const allapot = await git(["status", "--porcelain"]);
  if (allapot.trim() === "") return false;
  // A módosítók listájával az üzenet túllépheti egy parancssori argumentum mérethatárát.
  await git(["commit", "-q", "-F", "-"], { datum, bemenet: uzenet });
  return true;
}

/**
 * Push a main-re, elutasításnál rebase és újrapróbálás. Igazat ad, ha rebase
 * történt.
 *
 * A remote előrébb járhat: átfedő Actions-futás (az ütemezett és egy kézi
 * indítás beleérhet egymás ablakába) vagy kézi push. Ilyenkor a napi delta nem
 * hasalhat el — 2026-08-08-án pontosan ez történt, non-fast-forward hibával és
 * riasztó issue-val, pedig az adat rendben volt.
 *
 * A rebase NEM átlátszó az indexnek: a `pull --rebase` MINDEN helyi commit
 * SHA-ját átírja (az author-dátum és az üzenet megmarad). Ezért a SHA-térképet
 * és a felvételi naplót csak már pusholt (végleges) állapot-commitokból szabad
 * számolni: a delta.ts előbb pusholja az állapot-commitokat, utána építi az
 * indexet, és ha a záró push rebase-elt, ellenőrzi, hogy minden naplózott SHA
 * a HEAD őse.
 */
export async function pushRebase(probak = 3): Promise<boolean> {
  let rebaselt = false;
  for (let proba = 1; ; proba++) {
    try {
      await git(["push", "origin", "main"]);
      return rebaselt;
    } catch (e) {
      if (proba >= probak) throw e;
      console.log(`Push elutasítva (${proba}. próba) — rebase és újrapróbálás.`);
      await git(["pull", "--rebase", "origin", "main"]);
      rebaselt = true;
    }
  }
}

export interface AllapotBejegyzes {
  datum: string;
  verzio: number;
  /** a módosító törvények megjelölései; hiányzik, ha nem ismert (lásd labjegyzet.ts) */
  modositok?: string[];
}

/** az allapotok.json egy tétele: állapot-bejegyzés a commitja SHA-jával */
export interface IndexBejegyzes extends AllapotBejegyzes {
  sha: string;
}

/**
 * Egy állapot-bejegyzés rögzített kulcssorrendű másolata a meta.json (sha
 * nélkül) és az allapotok.json (sha-val) listáihoz. Minden újraépítés ezen megy
 * át, így a `modositok` megmarad, a többi mező (pl. az index sha-ja a
 * meta.json felé) nem szivárog át. Érték nélkül a kulcs is kimarad: nincs null
 * és nincs üres tömb.
 */
export function allapotTetel(a: AllapotBejegyzes): AllapotBejegyzes;
export function allapotTetel(a: AllapotBejegyzes, sha: string): IndexBejegyzes;
export function allapotTetel(a: AllapotBejegyzes, sha?: string): AllapotBejegyzes {
  return {
    datum: a.datum,
    verzio: a.verzio,
    ...(sha === undefined ? {} : { sha }),
    ...(a.modositok?.length ? { modositok: a.modositok } : {}),
  };
}

export function metaJson(
  js: Jogszabaly,
  cim: string,
  allapotok: AllapotBejegyzes[],
): string {
  return (
    JSON.stringify(
      {
        documentId: js.documentId,
        megjeloles: js.megjeloles,
        cim,
        rovidites: js.rovidites ?? null,
        slug: js.slug,
        forras: `${NJT_BASE}/jogszabaly/${js.documentId}`,
        megjegyzes: "Nem hiteles szöveg — hiteles forrás: njt.jog.gov.hu és a Magyar Közlöny.",
        allapotok,
      },
      null,
      2,
    ) + "\n"
  );
}

/**
 * A HEAD-helyreállításnál a `szoveg.md` a legutóbbi állapot commitjából tér
 * vissza; a `meta.json` címének is a legutóbbi állapotéhoz kell tartoznia (az
 * index ezt a címet viszi a jogszabalyok.json-ba). Csak a `cim` cserélődik: az
 * `allapotok` lista a mostani, a késve bekerült állapottal együtt marad.
 * @param mostani a lemezen lévő meta.json szövege
 * @param utolsoMeta a legutóbbi állapot commitjában lévő meta.json szövege
 */
export function metaCimVisszaallitas(mostani: string, utolsoMeta: string): string {
  const cim = (JSON.parse(utolsoMeta) as { cim?: unknown }).cim;
  if (typeof cim !== "string" || cim === "") return mostani;
  return JSON.stringify({ ...(JSON.parse(mostani) as object), cim }, null, 2) + "\n";
}

/**
 * Egységes index-építés a repóban lévő meta.json-okból: index/jogszabalyok.json,
 * index/allapotok.json ÉS jogszabalyonként allapotok.json (a weboldal a kicsit
 * olvassa a több MB-os központi helyett). A meta nélküli (ki nem játszott)
 * jogszabályokat átugorja. Idempotens; a hívó commitol utána.
 */
export async function indexEpites(jogszabalyok: Jogszabaly[]): Promise<void> {
  const { readFile } = await import("node:fs/promises");
  const lista: { slug: string; documentId: string; megjeloles: string; cim: string; rovidites: string | null }[] = [];
  const allapotIndex: Record<string, IndexBejegyzes[]> = {};
  for (const js of jogszabalyok) {
    let meta: { cim: string; rovidites: string | null; allapotok: AllapotBejegyzes[] };
    try {
      meta = JSON.parse(
        await readFile(join(ADAT_REPO_DIR, "jogszabalyok", js.slug, "meta.json"), "utf8"),
      );
    } catch {
      continue; // ehhez a jogszabályhoz (még) nincs adat
    }
    lista.push({
      slug: js.slug,
      documentId: js.documentId,
      megjeloles: js.megjeloles,
      cim: meta.cim || js.cim,
      rovidites: meta.rovidites ?? js.rovidites ?? null,
    });
    const shak = await allapotShaTerkep(js.slug);
    const sajat = meta.allapotok
      .map((a) => allapotTetel(a, shak.get(a.datum) ?? ""))
      .filter((a) => a.sha !== "");
    allapotIndex[js.slug] = sajat;
    await fajlIras(`jogszabalyok/${js.slug}/allapotok.json`, JSON.stringify(sajat, null, 2) + "\n");
  }
  lista.sort((a, b) => a.slug.localeCompare(b.slug));
  await fajlIras("index/jogszabalyok.json", JSON.stringify(lista, null, 2) + "\n");
  await fajlIras("index/allapotok.json", JSON.stringify(allapotIndex, null, 2) + "\n");
}

/**
 * slug → (datum → commit SHA) térkép a jogszabály KÖNYVTÁRÁNAK history-jából.
 * Szándékosan a könyvtár és nem a szoveg.md: van olyan njt-verzió, ahol a
 * szöveg nem változik (csak lábjegyzet, amit kiszűrünk) — ilyenkor csak a
 * meta.json módosul, de az állapotnak akkor is szerepelnie kell az indexben,
 * különben a napi delta örökké "újként" látná (fantom-állapot hurok).
 *
 * A könyvtár allapotok.json-ját KIZÁRJUK: azt az Index-commit írja, és egy
 * aznapi hatálybalépésnél az Index-commit ugyanarra a napra esne, mint az
 * állapot-commit — 2026-11-ig 127 indexhivatkozás mutatott Index-commitra.
 * A `repoDir` csak teszthez (ideiglenes repo); alapból az adat-repo.
 */
export async function allapotShaTerkep(slug: string, repoDir?: string): Promise<Map<string, string>> {
  const ki = await git(
    [
      "log",
      "--reverse",
      "--format=%H|%cs|%s",
      "--",
      `jogszabalyok/${slug}/`,
      `:(exclude)jogszabalyok/${slug}/allapotok.json`,
    ],
    { cwd: repoDir },
  );
  return shaTerkepParse(ki);
}

/**
 * A `%H|%cs|%s` sorok feldolgozása. A kulcs NEM a commit dátuma lehet, mert az
 * 1970 előtti hatálybalépéseket a datumEnv() az epoch-határra csúsztatja (lásd
 * ott) — egy 1902-es időállapot commit-dátuma 1970-01-01, így a dátum szerinti
 * párosítás elvesztené. Az üzenet első sorában viszont MINDIG a valódi nap áll
 * ("… — időállapot 1902-09-21" / "Időállapotok 1902-09-21: …"), ezért az a
 * mérvadó. Dátum nélküli üzenet (Index frissítés, Index újraépítés,
 * Enumerálás-térkép) nem állapot-commit: kimarad, nincs commit-dátum fallback.
 */
export function shaTerkepParse(gitLogKimenet: string): Map<string, string> {
  const terkep = new Map<string, string>();
  for (const sor of gitLogKimenet.trim().split("\n")) {
    if (!sor) continue;
    const [sha, commitDatum, ...uzenetReszek] = sor.split("|");
    if (!sha || !commitDatum) continue;
    const uzenetDatum = uzenetReszek.join("|").match(/\d{4}-\d{2}-\d{2}/)?.[0];
    if (!uzenetDatum) continue;
    terkep.set(uzenetDatum, sha); // azonos napra az utolsó állapot-commit győz
  }
  return terkep;
}
