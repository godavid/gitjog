import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { allapotShaTerkep, allapotTetel, datumEnv, metaCimVisszaallitas, shaTerkepParse } from "../src/commit.js";
import { modositoBlokk } from "../src/labjegyzet.js";

const execFileP = promisify(execFile);

describe("shaTerkepParse", () => {
  it("dátum nélküli üzenetet (Index frissítés) kihagy, nem esik vissza a commit dátumára", () => {
    const t = shaTerkepParse("aaa111|2024-01-01|Index frissítés (allapotok.json)");
    expect(t.size).toBe(0);
    expect(t.has("2024-01-01")).toBe(false);
  });

  it("az aznapi Index frissítés nem győzi le az állapot-commitot", () => {
    const t = shaTerkepParse(
      [
        "s1|2026-11-05|2013. évi V. törvény — időállapot 2026-11-05",
        "i1|2026-11-05|Index frissítés (allapotok.json, enumeralas.json, felvételi napló)",
      ].join("\n"),
    );
    expect(t.get("2026-11-05")).toBe("s1");
    expect(t.size).toBe(1);
  });

  it("1970 előtti időállapotot az ÜZENET dátumához köti, nem az epoch-clamphez", () => {
    // a datumEnv() 1970-01-01-re csúsztatja az 1902-es commit dátumát
    const t = shaTerkepParse("bbb222|1970-01-01|1902. évi XVIII. törvény — időállapot 1902-09-21");
    expect(t.get("1902-09-21")).toBe("bbb222");
    expect(t.has("1970-01-01")).toBe(false);
  });

  it("többes (napi csoportos) commit-címből is a dátumot veszi", () => {
    const t = shaTerkepParse("ccc333|1970-01-01|Időállapotok 1913-09-05: 1913. évi XLIII. törvény, 1913. évi XLVII. törvény");
    expect(t.get("1913-09-05")).toBe("ccc333");
  });

  it("1970 utáni állapotnál az üzenet és a commit dátuma egybeesik", () => {
    const t = shaTerkepParse("ddd444|2015-07-01|2015. évi LIII. törvény — időállapot 2015-07-01");
    expect(t.get("2015-07-01")).toBe("ddd444");
    expect(t.size).toBe(1);
  });

  it("azonos napra az utolsó commit győz (--reverse sorrendben)", () => {
    const t = shaTerkepParse(
      ["e1|2020-01-01|X — időállapot 2020-01-01", "e2|2020-01-01|Y — időállapot 2020-01-01"].join("\n"),
    );
    expect(t.get("2020-01-01")).toBe("e2");
  });

  it("üres kimenetre üres térkép", () => {
    expect(shaTerkepParse("").size).toBe(0);
    expect(shaTerkepParse("\n\n").size).toBe(0);
  });

  it("a '|' karaktert tartalmazó üzenet nem töri el a parse-t", () => {
    const t = shaTerkepParse("fff555|1970-01-01|1930. évi I. törvény — időállapot 1930-06-14 | megjegyzés");
    expect(t.get("1930-06-14")).toBe("fff555");
  });
});

describe("allapotTetel (az állapotlisták újraépítése)", () => {
  it("érték nélkül pontosan a korábbi alak: nincs modositok kulcs, null vagy üres tömb", () => {
    expect(JSON.stringify(allapotTetel({ datum: "2024-01-01", verzio: 7 }))).toBe(
      '{"datum":"2024-01-01","verzio":7}',
    );
    expect(JSON.stringify(allapotTetel({ datum: "2024-01-01", verzio: 7, modositok: undefined }, "abc"))).toBe(
      '{"datum":"2024-01-01","verzio":7,"sha":"abc"}',
    );
    expect(JSON.stringify(allapotTetel({ datum: "2024-01-01", verzio: 7, modositok: [] }, "abc"))).toBe(
      '{"datum":"2024-01-01","verzio":7,"sha":"abc"}',
    );
  });

  it("a meglévő modositok átmegy a meta.json- és az allapotok.json-alakba is", () => {
    const regi = { datum: "2026-01-01", verzio: 12, modositok: ["2025. évi LXVI. törvény"] };
    expect(JSON.stringify(allapotTetel(regi))).toBe(
      '{"datum":"2026-01-01","verzio":12,"modositok":["2025. évi LXVI. törvény"]}',
    );
    expect(JSON.stringify(allapotTetel(regi, "abc"))).toBe(
      '{"datum":"2026-01-01","verzio":12,"sha":"abc","modositok":["2025. évi LXVI. törvény"]}',
    );
  });

  it("az index sha-ja nem szivárog a meta.json-alakba, a modositok viszont megmarad", () => {
    const indexbol = { datum: "2026-01-01", verzio: 12, sha: "abc", modositok: ["2025. évi LXVI. törvény"] };
    expect(allapotTetel(indexbol)).toEqual({
      datum: "2026-01-01",
      verzio: 12,
      modositok: ["2025. évi LXVI. törvény"],
    });
  });

  it("egy teljes lista újraépítése a régi tételek értékét megtartja az új tétel mellett", () => {
    const ismert = [
      { datum: "2025-07-01", verzio: 10, sha: "a1", modositok: ["2025. évi XLIX. törvény"] },
      { datum: "2024-01-01", verzio: 9, sha: "a0" },
    ];
    const uj = { datum: "2026-01-01", verzio: 12, modositok: ["2025. évi LXVI. törvény"] };
    const meta = [...ismert, uj].map((a) => allapotTetel(a)).sort((a, b) => (a.datum < b.datum ? -1 : 1));
    expect(meta).toEqual([
      { datum: "2024-01-01", verzio: 9 },
      { datum: "2025-07-01", verzio: 10, modositok: ["2025. évi XLIX. törvény"] },
      { datum: "2026-01-01", verzio: 12, modositok: ["2025. évi LXVI. törvény"] },
    ]);
    const shak = new Map([["2024-01-01", "a0"], ["2025-07-01", "a1"], ["2026-01-01", "a2"]]);
    expect(meta.map((a) => allapotTetel(a, shak.get(a.datum) ?? ""))).toEqual([
      { datum: "2024-01-01", verzio: 9, sha: "a0" },
      { datum: "2025-07-01", verzio: 10, sha: "a1", modositok: ["2025. évi XLIX. törvény"] },
      { datum: "2026-01-01", verzio: 12, sha: "a2", modositok: ["2025. évi LXVI. törvény"] },
    ]);
  });
});

describe("állapot-commit üzenete a Módosította blokkal", () => {
  const targy = "Ptk. — időállapot 2026-01-01";
  const forras = "Forrás (njt):\n- Ptk.: https://njt.jog.gov.hu/jogszabaly/2013-5-00-00.99";

  it("a tárgysor változatlan, a blokk a Forrás blokk után, üres sorral elválasztva áll", () => {
    const uzenet = `${targy}\n\n${forras}${modositoBlokk([{ nev: "Ptk.", modositok: ["2025. évi LXVI. törvény"] }])}`;
    expect(uzenet.split("\n")).toEqual([
      targy,
      "",
      "Forrás (njt):",
      "- Ptk.: https://njt.jog.gov.hu/jogszabaly/2013-5-00-00.99",
      "",
      "Módosította:",
      "- Ptk.: 2025. évi LXVI. törvény",
    ]);
    expect(shaTerkepParse(`abc|2026-01-01|${uzenet.split("\n")[0]}`).get("2026-01-01")).toBe("abc");
  });

  it("érték nélkül az üzenet a korábbi: a Forrás blokkal zárul", () => {
    expect(`${targy}\n\n${forras}${modositoBlokk([{ nev: "Ptk." }])}`).toBe(`${targy}\n\n${forras}`);
  });
});

describe("datumEnv", () => {
  it("author- és committer-dátumot ad, délben, magyar idő szerint", () => {
    expect(datumEnv("2015-07-01")).toEqual({
      GIT_AUTHOR_DATE: "2015-07-01T12:00:00+01:00",
      GIT_COMMITTER_DATE: "2015-07-01T12:00:00+01:00",
    });
  });

  it("1970 előtti dátumot az epoch-határra csúsztat", () => {
    expect(datumEnv("1902-09-21").GIT_AUTHOR_DATE).toBe("1970-01-01T12:00:00+01:00");
    expect(datumEnv("1902-09-21").GIT_COMMITTER_DATE).toBe("1970-01-01T12:00:00+01:00");
  });

  it("dátum nélkül nincs dátum-kulcs", () => {
    expect(datumEnv()).toEqual({});
    expect(datumEnv(undefined)).not.toHaveProperty("GIT_AUTHOR_DATE");
  });
});

describe("allapotShaTerkep (ideiglenes repón)", () => {
  const slug = "2013-evi-v-torveny";
  let repo = "";
  let allapotSha = "";
  let indexSha = "";

  const g = (args: string[]) =>
    execFileP("git", ["-C", repo, ...args], {
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: "t",
        GIT_AUTHOR_EMAIL: "t@t",
        GIT_COMMITTER_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@t",
        GIT_AUTHOR_DATE: "2026-11-05T12:00:00+01:00",
        GIT_COMMITTER_DATE: "2026-11-05T12:00:00+01:00",
      },
    }).then((r) => r.stdout.trim());

  beforeAll(async () => {
    repo = await mkdtemp(join(tmpdir(), "gitjog-shaterkep-"));
    await g(["init", "-q", "-b", "main"]);
    const kony = join(repo, "jogszabalyok", slug);
    await mkdir(kony, { recursive: true });
    // állapot-commit: szoveg.md + meta.json, dátumos címmel
    await writeFile(join(kony, "szoveg.md"), "# Ptk.\n", "utf8");
    await writeFile(join(kony, "meta.json"), '{"allapotok":[{"datum":"2026-11-05","verzio":9}]}\n', "utf8");
    await g(["add", "-A"]);
    await g(["commit", "-q", "-m", "2013. évi V. törvény — időállapot 2026-11-05"]);
    allapotSha = await g(["rev-parse", "HEAD"]);
    // Index-commit ugyanazon a napon: csak a könyvtár allapotok.json-ját írja
    await writeFile(join(kony, "allapotok.json"), '[{"datum":"2026-11-05","verzio":9,"sha":"x"}]\n', "utf8");
    await g(["add", "-A"]);
    await g(["commit", "-q", "-m", "Index frissítés (allapotok.json, enumeralas.json, felvételi napló)"]);
    indexSha = await g(["rev-parse", "HEAD"]);
  });

  afterAll(async () => {
    if (repo) await rm(repo, { recursive: true, force: true });
  });

  it("az aznapi Index-commit nem győz: a térkép az állapot-commitra mutat", async () => {
    const t = await allapotShaTerkep(slug, repo);
    expect(t.get("2026-11-05")).toBe(allapotSha);
    expect(t.get("2026-11-05")).not.toBe(indexSha);
    expect(t.size).toBe(1);
  });
});

describe("metaCimVisszaallitas (HEAD-helyreállítás)", () => {
  const meta = (cim: string, allapotok: { datum: string }[]) =>
    JSON.stringify({ documentId: "2013-5-00-00", cim, slug: "x", allapotok }, null, 2) + "\n";

  it("a legutóbbi állapot címe tér vissza, az állapotlista a mostani marad", () => {
    const mostani = meta("régi cím", [{ datum: "2020-01-01" }, { datum: "2021-01-01" }, { datum: "2022-01-01" }]);
    const utolso = meta("a legutóbbi állapot címe", [{ datum: "2020-01-01" }, { datum: "2022-01-01" }]);
    const eredmeny = JSON.parse(metaCimVisszaallitas(mostani, utolso));
    expect(eredmeny.cim).toBe("a legutóbbi állapot címe");
    expect(eredmeny.allapotok).toHaveLength(3);
    expect(eredmeny.documentId).toBe("2013-5-00-00");
  });

  it("azonos formátumot ír (két szóköz, záró sortörés), és hiányzó címnél nem változtat", () => {
    const mostani = meta("a", [{ datum: "2020-01-01" }]);
    expect(metaCimVisszaallitas(mostani, meta("a", []))).toBe(mostani);
    expect(metaCimVisszaallitas(mostani, "{}")).toBe(mostani);
    expect(metaCimVisszaallitas(mostani, JSON.stringify({ cim: "" }))).toBe(mostani);
  });
});
