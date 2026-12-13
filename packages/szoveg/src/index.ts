// @gitjog/szoveg — a pipeline és a web közös szövegmodulja. Tiszta függvények,
// I/O nélkül: a §-darabolásnak bit szerint egyeznie kell a két oldalon, ezért
// egyetlen implementáció él, és mindkét csomag innen importál.

export { horgonyId, MAX_TORZS_HOSSZ, szakaszokraBont, type Szakasz } from "./szakaszok";
export { arabbolRomai, romaibolArab } from "./romai";
export { valtozasSzamitas, type Blokk, type BlokkTipus, type Valtozas } from "./sor-diff";
export {
  hivatkozasokKeres,
  hivatkozasParse,
  paragrafusHorgony,
  szakaszKeres,
  type Hivatkozas,
  type HivatkozasTalalat,
} from "./hivatkozas";
export {
  szakaszDiff,
  szakaszDiffOsszegzes,
  type SzakaszDiffOsszegzes,
  type SzakaszValtozas,
  type SzakaszValtozasTipus,
} from "./szakasz-diff";
export { paragrafusFutamok, paragrafusKivag, type ParagrafusReszlet } from "./paragrafus";
