import { Analytics } from "@vercel/analytics/next";
import type { Metadata } from "next";
import Link from "next/link";
import { jsonLdSzoveg } from "@/lib/jsonld";
import { OLDAL_URL } from "@/lib/sitemap";
import "./globals.css";

const LEIRAS =
  "A magyar törvények teljes szövege és változástörténete. Minden módosításnál látható, mi került bele a szövegbe és mi került ki belőle. Nem hiteles jogforrás.";

export const metadata: Metadata = {
  title: {
    default: "GitJog",
    template: "%s · GitJog",
  },
  description: LEIRAS,
  metadataBase: new URL(OLDAL_URL),
  alternates: {
    types: { "application/rss+xml": "/valtozasok.xml" },
  },
  // description szándékosan nincs itt: különben minden aloldal megosztásán ez
  // az általános szöveg jelenne meg az oldalspecifikus leírás helyett
  openGraph: {
    type: "website",
    locale: "hu_HU",
    siteName: "GitJog",
  },
  twitter: { card: "summary_large_image" },
  // A tulajdonjog-igazolás tokenjei környezeti változóból jönnek: így a
  // Search Console / Bing bekötése nem igényel kódmódosítást, és a token nem
  // kerül a repóba. Ha nincs beállítva, a meta egyszerűen kimarad.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION
      ? { google: process.env.GOOGLE_SITE_VERIFICATION }
      : {}),
    ...(process.env.BING_SITE_VERIFICATION
      ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } }
      : {}),
  },
};

// Az oldal azonossága a keresőknek és az AI-válaszmotoroknak. SearchAction
// (sitelinks-keresődoboz) SZÁNDÉKOSAN nincs benne: a /kereses a robots.txt-ben
// tiltott, egy oda mutató kereső-akciót deklarálni ellentmondásos jelzés lenne.
const OLDAL_JSONLD = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "GitJog",
  alternateName: "A magyar törvények szövege és változástörténete",
  url: OLDAL_URL,
  inLanguage: "hu",
  isAccessibleForFree: true,
};

export default function GyokerElrendezes({ children }: { children: React.ReactNode }) {
  // data-scroll-behavior: Next 16-tól a globális `scroll-behavior: smooth`-t
  // navigációkor csak ezzel a jelzéssel írja felül — enélkül minden oldalváltás
  // lassú „simán görgetés a tetejére" lenne.
  return (
    <html lang="hu" data-scroll-behavior="smooth">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdSzoveg(OLDAL_JSONLD) }}
        />
        {/* Gépi belépési pontok minden oldalon. A React a <link>-et a <head>-be
            emeli; a lapszintű `alternates` ezeket nem írja felül. A service-desc
            az RFC 8631 szerinti API-leírás-hivatkozás. */}
        <link rel="service-desc" type="application/vnd.oai.openapi+json" href="/api/v1/openapi.json" />
        <link rel="help" type="text/plain" href="/llms.txt" title="llms.txt — belépési pont AI-agenteknek" />
        <a className="ugras-tartalomra" href="#tartalom">
          Ugrás a tartalomra
        </a>
        <header className="fejlec">
          <div className="fejlec-belso">
            <Link href="/" className="wordmark">
              <span className="pecsetjel">§</span>GitJog
            </Link>
            <nav className="fejlec-nav" aria-label="Fő navigáció">
              <Link href="/valtozasok">Változások</Link>
              <Link href="/hatalybalepes">Hatálybalépés</Link>
              <Link href="/agenteknek">Agenteknek</Link>
              <Link href="/adatok">Adatok</Link>
            </nav>
            <form className="fejlec-kereso" action="/kereses" role="search">
              <input
                type="search"
                name="q"
                placeholder="Keresés a jogszabályokban…"
                aria-label="Keresés a jogszabályok teljes szövegében"
              />
              <button className="gomb" type="submit">
                Keresés
              </button>
            </form>
          </div>
        </header>
        <div id="tartalom">{children}</div>
        <footer className="lablec">
          <div className="lablec-belso">
            <span>
              Nem hiteles jogforrás, tájékozódási célra. Hiteles szöveg:{" "}
              <a href="https://njt.jog.gov.hu" rel="noopener">
                njt.jog.gov.hu
              </a>
            </span>
            <span>
              <Link href="/adatok">Az adatokról</Link>
              {" · "}
              <Link href="/valtozasok">Változások</Link>
              {" · "}
              <Link href="/hatalybalepes">Hatálybalépési naptár</Link>
              {" · "}
              <Link href="/agenteknek">MCP és API</Link>
              {" · "}
              <a href="https://github.com/godavid/magyar-jog" rel="noopener">
                Adat-repo (git)
              </a>
              {" · "}
              <a href="https://github.com/godavid/gitjog" rel="noopener">
                Kód
              </a>
            </span>
          </div>
        </footer>
        {/* Vercel Web Analytics: süti nélküli, oldalszintű mérés — a látogató
            nem azonosítható, ezért nem kell hozzá süti-banner. */}
        <Analytics />
      </body>
    </html>
  );
}
