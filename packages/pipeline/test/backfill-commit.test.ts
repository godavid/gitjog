import { describe, expect, it } from "vitest";
import { napiCommitUzenet } from "../src/backfill-commit.js";

describe("napiCommitUzenet", () => {
  it("egy jogszabálynál egyszerű cím", () => {
    expect(napiCommitUzenet("2020-01-01", [{ nev: "Ptk.", sor: "Ptk.: https://njt/x.1" }])).toBe(
      "Ptk. — időállapot 2020-01-01\n\nForrás (njt):\n- Ptk.: https://njt/x.1",
    );
  });

  it("csak a felírt jogszabályokat nevezi meg a címben, a törzs sorai ugyanazok", () => {
    // a kész, átugrott jogszabály nincs a felirtak között, ezért a címben sincs
    const uzenet = napiCommitUzenet("2020-01-01", [
      { nev: "Btk.", sor: "Btk.: a" },
      { nev: "Mt.", sor: "Mt.: b" },
    ]);
    expect(uzenet.split("\n")[0]).toBe("Időállapotok 2020-01-01: Btk., Mt.");
    expect(uzenet).not.toContain("Ptk.");
    expect(uzenet.match(/^- /gm)).toHaveLength(2);
  });

  it("óriási napnál a hosszú törzs elmarad, a cím marad", () => {
    const sok = Array.from({ length: 3000 }, (_, i) => ({ nev: `T${i}`, sor: `T${i}: ${"x".repeat(30)}` }));
    const uzenet = napiCommitUzenet("2020-01-01", sok);
    expect(uzenet).toMatch(/^Időállapotok 2020-01-01: T0, T1/);
    expect(uzenet).not.toContain("Forrás (njt)");
  });
});
