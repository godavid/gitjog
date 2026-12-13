/**
 * „1820-as évek” alakú címke. A -es toldalék a 10, 40, 50, 70 és 90 végű
 * évtizedeket illeti (tízes, negyvenes, ötvenes, hetvenes, kilencvenes), és a
 * ezres fordulókat (2000: kétezres); a többi -as (húszas, harmincas, hatvanas,
 * nyolcvanas, és az 1800-as, 1900-as évek: ezerkilencszázas).
 */
export function evtizedCimke(evtized: number): string {
  const ketjegy = evtized % 100;
  const rag = [10, 40, 50, 70, 90].includes(ketjegy) || evtized % 1000 === 0 ? "es" : "as";
  return `${evtized}-${rag} évek`;
}
