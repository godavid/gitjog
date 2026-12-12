import { Fragment } from "react";
import Link from "next/link";
import { hivatkozasParse } from "@gitjog/szoveg";
import type { JogszabalyTetel } from "@/lib/adat";
import { MODOSITO_CIMKE } from "@/lib/modositok";

/**
 * „Módosította: A, B" sor egy időállapothoz vagy egy diffhez. Az indexben szereplő
 * módosító törvény a saját oldalára mutat, a többi sima szöveg. Módosító nélkül
 * semmit nem renderel: a mező nélküli (régi) bejegyzések oldala változatlan marad.
 */
export default function Modositok({
  lista,
  jogszabalyok,
}: {
  lista: string[] | null | undefined;
  jogszabalyok: JogszabalyTetel[];
}) {
  if (!lista?.length) return null;
  return (
    <span className="modosito">
      {MODOSITO_CIMKE}{" "}
      {lista.map((megjeloles, i) => {
        const documentId = hivatkozasParse(megjeloles)?.documentId;
        const tetel = documentId ? jogszabalyok.find((j) => j.documentId === documentId) : undefined;
        return (
          <Fragment key={megjeloles}>
            {i > 0 ? ", " : null}
            {tetel ? <Link href={`/jogszabaly/${tetel.slug}`}>{megjeloles}</Link> : megjeloles}
          </Fragment>
        );
      })}
    </span>
  );
}
