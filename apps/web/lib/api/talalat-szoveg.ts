// A kereses_api SQL a jogszabály-szintű találatra (a cím vagy a rövidítés illik)
// üres `szoveg`-et ad: nincs § (`szakasz` NULL), csak a `reszlet` (a cím kiemelve).
// Az agent idézhető szöveg nélküli találatot kapna, ezért ilyenkor a kiemelés
// nélküli részlet a szöveg.

/** a kiemelő vezérlőkarakterek (STX/ETX) nélküli részlet */
export function kiemelesNelkul(reszlet: string): string {
  return reszlet.replace(/[\u0002\u0003]/g, "");
}

export function talalatSzoveg(szoveg: string, reszlet: string): string {
  return szoveg !== "" ? szoveg : kiemelesNelkul(reszlet);
}
