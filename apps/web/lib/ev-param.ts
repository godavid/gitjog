/**
 * Az `/evek/[ev]` útvonal paramétere: csak a kanonikus négyjegyű év (`2013`).
 * A `Number()` a `2013.0`, `02013`, `0x7dd` és `2.013e3` alakot is 2013-ra
 * oldaná, így végtelen sok duplikált, indexelhető URL jönne létre.
 */
export function evParamSzam(param: string): number | null {
  return /^\d{4}$/.test(param) ? Number(param) : null;
}
