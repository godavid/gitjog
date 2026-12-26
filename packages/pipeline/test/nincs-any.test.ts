// Kapu (AGENTS.md Nyelv és kód): a követett TypeScript-fájlokban nincs `any` típus.
// A forrást a TypeScript elemzője olvassa, ezért csak a típushelyzetű `any` számít:
// a komment, a sablonszöveg és az `any` nevű változó nem.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SyntaxKind, type Node } from "typescript/unstable/ast";
import { API } from "typescript/unstable/sync";

const GYOKER = join(import.meta.dirname, "..", "..", "..");

/** `fájl:sor` minden `any` típusra. */
function anyHelyek(gyoker: string, fajlok: string[]): string[] {
  const api = new API({ cwd: gyoker });
  try {
    const teljes = fajlok.map((f) => join(gyoker, f));
    const snapshot = api.updateSnapshot({ openFiles: teljes });
    return fajlok.flatMap((f, i) => {
      const sf = snapshot.getDefaultProjectForFile(teljes[i]!)?.program.getSourceFile(teljes[i]!);
      if (!sf) throw new Error(`Nem elemezhető: ${f}`);
      const talalatok: string[] = [];
      const bejar = (n: Node): void => {
        if (n.kind === SyntaxKind.AnyKeyword) talalatok.push(`${f}:${sf.text.slice(0, n.end).split("\n").length}`);
        n.forEachChild(bejar);
      };
      bejar(sf);
      return talalatok;
    });
  } finally {
    api.close();
  }
}

/** Egy ideiglenes fájl a kapu saját próbáihoz. */
async function proba(forras: string): Promise<string[]> {
  const mappa = realpathSync(await mkdtemp(join(tmpdir(), "nincs-any-")));
  try {
    await writeFile(join(mappa, "proba.ts"), forras);
    return anyHelyek(mappa, ["proba.ts"]);
  } finally {
    await rm(mappa, { recursive: true, force: true });
  }
}

// A 60 s-os korlát tartalék a terhelt gépre és a CI-ra: minden eset TypeScript-folyamatot indít.
describe("nincs any kapu", { timeout: 60_000 }, () => {
  it("a követett TypeScript-fájlokban nincs any típus", () => {
    const fajlok = execFileSync("git", ["ls-files", "-z", "--", "*.ts", "*.tsx", "*.mts", "*.cts"], {
      cwd: GYOKER,
      encoding: "utf8",
    })
      .split("\0")
      .filter(Boolean);
    expect(fajlok.length).toBeGreaterThan(100); // üres lista ne adjon zöldet
    expect(anyHelyek(GYOKER, fajlok), "Nincs any típus: használj unknown-t vagy interface-t.").toEqual([]);
  });

  it.each([
    ["zárójeles", "let a: (any)[];"],
    ["sortörés az = után", "type A =\n  any;"],
    ["komment az = után", "type A = /* c */ any;"],
    ["típusargumentum", "let a: Record<string, any>;"],
    ["as any", "const a = 1 as any;"],
  ])("elutasítja: %s", async (_nev, forras) => {
    expect(await proba(forras)).toHaveLength(1);
  });

  it.each([
    ["sablonszöveg", "export const s = `Type: any`;"],
    ["any nevű változó", "const any = 1;\nexport const b = { x: any };"],
    ["komment", "// x: any\n/* as any */\nexport const c = 1;"],
  ])("elfogadja: %s", async (_nev, forras) => {
    expect(await proba(forras)).toEqual([]);
  });
});
