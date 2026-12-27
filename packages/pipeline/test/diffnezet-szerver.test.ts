// Kapu (AGENTS.md Ne tedd #8): a DiffNezet és amit (közvetve is) importál, nem "use client" modul.
// A forrást a TypeScript elemzője olvassa, ezért a kommentek és a tördelés nem
// vezetik félre. A web forrását csak olvassa, nem importálja.
import { existsSync, realpathSync, statSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SyntaxKind, type Node, type SourceFile } from "typescript/unstable/ast";
import { API } from "typescript/unstable/sync";
import {
  isCallExpression,
  isExportDeclaration,
  isExpressionStatement,
  isImportDeclaration,
  isStringLiteral,
} from "typescript/unstable/ast/is";

const WEB = join(import.meta.dirname, "..", "..", "..", "apps", "web");
const NEZET = "components/DiffNezet.tsx";

/** A fájl elején álló direktívák között van-e a "use client". */
function kliensModul(sf: SourceFile): boolean {
  for (const s of sf.statements) {
    if (!isExpressionStatement(s) || !isStringLiteral(s.expression)) return false;
    if (s.expression.text === "use client") return true;
  }
  return false;
}

/** `import`, `export … from` és `import()` modulútvonalai. */
function importok(sf: SourceFile): string[] {
  const ki: string[] = [];
  const bejar = (n: Node): void => {
    const cel =
      isImportDeclaration(n) || isExportDeclaration(n)
        ? n.moduleSpecifier
        : isCallExpression(n) && n.expression.kind === SyntaxKind.ImportKeyword
          ? n.arguments[0]
          : undefined;
    if (cel && isStringLiteral(cel)) ki.push(cel.text);
    n.forEachChild(bejar);
  };
  bejar(sf);
  return ki;
}

/** A DiffNezet és saját (`@/` vagy relatív) importjai közül, tranzitívan, a kliensmodulok. */
function kliensModulok(web: string): string[] {
  const nezet = join(web, NEZET);
  if (!existsSync(nezet)) throw new Error(`${NEZET} nem található: ha átköltözött, frissítsd ezt a kaput.`);
  const api = new API({ cwd: web });
  try {
    const olvas = (fajl: string): SourceFile => {
      const sf = api.updateSnapshot({ openFiles: [fajl] }).getDefaultProjectForFile(fajl)?.program.getSourceFile(fajl);
      if (!sf) throw new Error(`Nem elemezhető: ${fajl}`);
      return sf;
    };
    // A halmaz bejárás közben bővül; ami már benne van, azt a körkörös import sem veszi fel újra.
    const fajlok = new Set([nezet]);
    const kliensek: string[] = [];
    for (const fajl of fajlok) {
      const sf = olvas(fajl);
      if (kliensModul(sf)) kliensek.push(relative(web, fajl));
      for (const hivatkozas of importok(sf)) {
        if (!hivatkozas.startsWith("@/") && !hivatkozas.startsWith(".")) continue;
        const ut = hivatkozas.startsWith("@/") ? join(web, hivatkozas.slice(2)) : resolve(dirname(fajl), hivatkozas);
        const talalt = [ut, `${ut}.ts`, `${ut}.tsx`, join(ut, "index.ts"), join(ut, "index.tsx")].find(
          (j) => existsSync(j) && statSync(j).isFile(),
        );
        if (!talalt) throw new Error(`${relative(web, fajl)} importja nem oldható fel: ${hivatkozas}`);
        if (/\.tsx?$/.test(talalt)) fajlok.add(talalt);
      }
    }
    return kliensek;
  } finally {
    api.close();
  }
}

/** Ideiglenes web-fa a kapu saját próbáihoz. */
async function probaFa(fajlok: Record<string, string>): Promise<string[]> {
  const web = realpathSync(await mkdtemp(join(tmpdir(), "diffnezet-")));
  try {
    for (const [ut, tartalom] of Object.entries(fajlok)) {
      await mkdir(dirname(join(web, ut)), { recursive: true });
      await writeFile(join(web, ut), tartalom);
    }
    return kliensModulok(web);
  } finally {
    await rm(web, { recursive: true, force: true });
  }
}

const GOMB = { "components/Gomb.tsx": '"use client";\nexport default function Gomb() { return null; }\n' };

// A 60 s-os korlát tartalék a terhelt gépre és a CI-ra: minden eset TypeScript-projektet tölt be.
describe("DiffNezet szerver-komponens kapu", { timeout: 60_000 }, () => {
  it("a DiffNezet és az importjai nem kliensmodulok", () => {
    expect(kliensModulok(WEB)).toEqual([]);
  });

  it.each([
    ["blokk-komment a direktíva előtt, egy sorban", { [NEZET]: '/* x */ "use client";\n' }, [NEZET]],
    [
      "a from és a modulútvonal külön sorban",
      { ...GOMB, [NEZET]: 'import Gomb from\n  "./Gomb";\nexport default Gomb;\n' },
      ["components/Gomb.tsx"],
    ],
    ["dinamikus import", { ...GOMB, [NEZET]: 'export const g = () => import("@/components/Gomb");\n' }, ["components/Gomb.tsx"]],
    [
      "köztes szervermodulon át",
      {
        ...GOMB,
        [NEZET]: 'import Kod from "./KodSor";\nexport default Kod;\n',
        "components/KodSor.tsx": 'import Gomb from "./Gomb";\nexport default Gomb;\n',
      },
      ["components/Gomb.tsx"],
    ],
    [
      "index.ts re-exporton át",
      {
        ...GOMB,
        [NEZET]: 'import { g } from "@/components/gombok";\nexport default g;\n',
        "components/gombok/index.ts": 'export { default as g } from "../Gomb";\n',
      },
      ["components/Gomb.tsx"],
    ],
    [
      "körkörös import",
      {
        [NEZET]: 'import { a } from "@/lib/a";\nexport default a;\n',
        "lib/a.ts": 'import { b } from "./b";\nexport const a = () => b;\n',
        "lib/b.ts": 'import { a } from "./a";\nexport const b = () => a;\n',
      },
      [],
    ],
    ["törölt importot említő komment", { [NEZET]: '// korábban: import x from "./Torolt";\nexport const a = 1;\n' }, []],
    ["direktíva blokk-kommentben", { [NEZET]: '/*\n"use client"\n*/\nexport const a = 1;\n' }, []],
  ])("%s", async (_nev, fajlok, vart) => {
    expect(await probaFa(fajlok)).toEqual(vart);
  });

  it("a fel nem oldható import hiba", async () => {
    await expect(probaFa({ [NEZET]: 'import x from "@/lib/nincs-ilyen";\nexport default x;\n' })).rejects.toThrow(
      "nem oldható fel",
    );
  });
});
