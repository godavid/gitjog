// Egy lekérdezés-paraméter első értéke. A Next a többször megadott paramétert
// (`?q=a&q=b`) `string[]`-ként adja a `searchParams`-ban: erre nem hívható
// string-metódus (TypeError, 500).
export function elsoErtek(ertek: string | string[] | undefined): string | undefined {
  return Array.isArray(ertek) ? ertek[0] : ertek;
}
