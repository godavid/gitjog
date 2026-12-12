// A módosító jogszabályok („Módosította: …") tiszta segédfüggvényei. A modul
// futásidejű import nélküli, ezért node:test-tel közvetlenül tesztelhető.

/** az `Allapot` itt használt része (`lib/adat.ts`) */
export interface ModositottAllapot {
  datum: string;
  modositok?: string[];
}

export const MODOSITO_CIMKE = "Módosította:";

/**
 * A `tol < datum <= ig` időállapotok módosítóinak uniója, az állapotok
 * sorrendjében, ismétlődés nélkül; `null`, ha egyik állapot sem nevez meg módosítót.
 */
export function modositokKozott(
  allapotok: ModositottAllapot[],
  tol: string,
  ig: string,
): string[] | null {
  const unio = new Set<string>();
  for (const a of allapotok) {
    if (a.datum > tol && a.datum <= ig) for (const m of a.modositok ?? []) unio.add(m);
  }
  return unio.size > 0 ? [...unio] : null;
}

/** „Módosította: A, B" */
export function modositoSzoveg(lista: string[]): string {
  return `${MODOSITO_CIMKE} ${lista.join(", ")}`;
}
