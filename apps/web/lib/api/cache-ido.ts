// Szakasz-válasz cache-ideje (mp). Múltbeli datumra sem végleges a válasz: egy
// késve felvett, visszadátumozott időállapot (dokumentált működés, lásd
// packages/pipeline/src/felvetel.ts) megváltoztatja, melyik állapot hatályos
// az adott napon. Ezért a múltbeli datum is csak egy óráig friss; a mai vagy
// jövőbeli datumra a napi delta még módosíthat, ezért ugyanaz a rövid 15 perc,
// amit a valtozasok route is használ.

export function szakaszCacheMp(
  datum: string | undefined,
  ma: string = new Date().toISOString().slice(0, 10),
): number {
  if (!datum) return 3_600;
  return datum < ma ? 3_600 : 900;
}
