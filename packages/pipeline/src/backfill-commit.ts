// A backfill napi commitjának címe és törzse. Csak a ténylegesen felírt
// jogszabályok szerepelnek benne: az újraindításkor (`--folytat`) átugrott, már
// kész állapot fájlja nincs a commitban, a neve ezért a címben sem állhat.

export interface FelirtTetel {
  /** a jogszabály rövid neve (rövidítés vagy megjelölés) */
  nev: string;
  /** a „Forrás (njt)" lista egy sora, `-` jel nélkül */
  sor: string;
}

/** Az üzenet 60 000 karakter fölött csak a címre rövidül. */
const UZENET_MAX = 60_000;

export function napiCommitUzenet(datum: string, felirtak: FelirtTetel[]): string {
  const nevek = felirtak.map((f) => f.nev);
  const cim =
    nevek.length === 1
      ? `${nevek[0]} — időállapot ${datum}`
      : `Időállapotok ${datum}: ${nevek.join(", ")}`;
  const uzenet = `${cim}\n\nForrás (njt):\n${felirtak.map((f) => `- ${f.sor}`).join("\n")}`;
  return uzenet.length > UZENET_MAX ? cim : uzenet;
}
