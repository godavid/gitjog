// Hatálybalépési naptár: a már kihirdetett, de még nem hatályos időállapotok a
// napi delta előrejelzéséből. Az előrejelzés ideiglenes, ezért ez a lap nem a
// `valtozasok` része: ott csak hatályba lépett időállapot szerepel.

import type { Metadata } from "next";
import Link from "next/link";
import { hatalybalepesNaptar, njtUrl } from "@/lib/api/hatalybalepes";
import { datumSzoveg } from "@/lib/datum";
import { hatarozatlan, naponkent, type NaptarTetel } from "@/lib/hatalybalepes";

export const revalidate = 21600;

export const metadata: Metadata = {
  title: "Hatálybalépési naptár",
  description:
    "Mely kihirdetett törvénymódosítások lépnek hatályba a következő hónapokban, és mikor? Napokra bontott naptár a napi ellenőrzés előrejelzéséből. A dátumok ideiglenesek.",
  alternates: {
    canonical: "/hatalybalepes",
    types: { "application/rss+xml": "/hatalybalepes.xml" },
  },
};

function TetelLista({ tetelek }: { tetelek: NaptarTetel[] }) {
  return (
    <ul className="valtozas-nap">
      {tetelek.map((t) => (
        <li key={`${t.documentId}-${t.datum}-${t.verzio}`}>
          <span className="valtozas-tetel">
            {t.slug ? (
              <Link href={`/jogszabaly/${t.slug}`}>{t.rovidites ?? t.megjeloles}</Link>
            ) : (
              t.megjeloles
            )}
            {t.cim ? (
              <>
                {" "}
                <span className="valtozas-cim">{t.cim}</span>
              </>
            ) : null}
          </span>
          <a href={njtUrl(t.documentId, t.verzio)} rel="noopener" className="valtozas-diff">
            szöveg az njt-n
          </a>
        </li>
      ))}
    </ul>
  );
}

export default async function HatalybalepesOldal() {
  const { nap, tetelek } = await hatalybalepesNaptar();
  const napok = naponkent(tetelek.filter((t) => !hatarozatlan(t.datum)));
  const napNelkul = tetelek.filter((t) => hatarozatlan(t.datum));

  return (
    <main className="lap lap-szukebb">
      <h1>Hatálybalépési naptár</h1>
      <p className="alcim-sor">
        A már kihirdetett, de még nem hatályos időállapotok, a várt hatálybalépés napja
        szerint. A dátumok ideiglenesek: a hatálybalépésig elmozdulhatnak vagy eltűnhetnek. A
        naptár csak a naponta ellenőrzött törvényeket fedi, nem teljes jogalkotási naptár.
        {nap ? ` Utolsó ellenőrzés: ${datumSzoveg(nap)}` : null} Feedben is olvasható:{" "}
        <a href="/hatalybalepes.xml">/hatalybalepes.xml</a>.
      </p>

      {tetelek.length === 0 ? (
        <p className="ures-allapot">
          A napi ellenőrzés most nem jelez előre hatálybalépést. A már hatályba lépett
          módosítások a <Link href="/valtozasok">változások</Link> között vannak.
        </p>
      ) : null}

      {napok.length > 0 ? (
        <ol className="idovonal">
          {napok.map((n) => (
            <li key={n.datum}>
              <span className="datum">{datumSzoveg(n.datum)}</span>
              <TetelLista tetelek={n.tetelek} />
            </li>
          ))}
        </ol>
      ) : null}

      {napNelkul.length > 0 ? (
        <section className="fo-szekcio">
          <h2>3000. évi dátummal szereplő időállapotok</h2>
          <p className="szekcio-lab">
            Ezeknél az időállapotoknál az njt 3000. évi dátumot ad meg hatálybalépési napként. Ezt
            nem valódi naptári napnak, hanem még meg nem határozott hatálybalépésnek tekintjük. Ez
            a GitJog értelmezése, nem az njt közlése.
          </p>
          <TetelLista tetelek={napNelkul} />
        </section>
      ) : null}
    </main>
  );
}
