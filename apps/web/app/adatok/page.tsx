import type { Metadata } from "next";
import Link from "next/link";
import { ADAT_REPO, evOf, getAllomanyStatisztika, getJogszabalyok } from "@/lib/adat";
import { jsonLdSzoveg } from "@/lib/jsonld";
import { OLDAL_URL } from "@/lib/sitemap";

export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Adatok és git-repó — hogyan épül a GitJog",
  description:
    "Honnan jönnek a szövegek, milyen szerkezetben, milyen gyakran frissülnek, és hogyan használhatók fel újra. A teljes állomány egyetlen git repóból klónozható.",
  alternates: { canonical: "/adatok" },
};

export default async function AdatokOldal() {
  const [{ jogszabalySzam, allapotSzam }, jogszabalyok] = await Promise.all([
    getAllomanyStatisztika(),
    getJogszabalyok(),
  ]);
  const elsoEv = Math.min(...jogszabalyok.map(evOf));

  // Ez az oldal szó szerint egy adatkészletet ír le (repó, szerkezet, licenc),
  // ezért a Dataset a valóságnak megfelelő séma — nem díszítés.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "GitJog — a magyar törvények szövege és változástörténete",
    description:
      `${jogszabalySzam} magyar törvény konszolidált szövege ${allapotSzam} időállapottal, ` +
      "git-verziókövetésben: minden commit egy időállapot, a commit dátuma a hatálybalépés napja.",
    url: `${OLDAL_URL}/adatok`,
    inLanguage: "hu",
    isAccessibleForFree: true,
    temporalCoverage: `${elsoEv}/..`,
    license: "https://creativecommons.org/publicdomain/zero/1.0/",
    creator: { "@type": "Organization", name: "GitJog", url: OLDAL_URL },
    distribution: [
      {
        "@type": "DataDownload",
        name: "Adat-repó (git)",
        encodingFormat: "text/markdown",
        contentUrl: `https://github.com/${ADAT_REPO}`,
      },
      {
        "@type": "DataDownload",
        name: "Jogszabály-index (JSON)",
        encodingFormat: "application/json",
        contentUrl: `https://raw.githubusercontent.com/${ADAT_REPO}/main/index/jogszabalyok.json`,
      },
    ],
  };

  return (
    <main className="lap lap-szukebb">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdSzoveg(jsonLd) }} />
      <h1>Az adatokról</h1>
      <p className="alcim-sor">
        Ez az oldal egy git repót jelenít meg. Minden törvény egy Markdown-fájl, minden commit egy
        időállapot: a commit dátuma a hatálybalépés napja, a diff maga a törvénymódosítás.
      </p>

      <section className="szoveg-szekcio">
        <h2>Forrás</h2>
        <p>
          A szövegek a{" "}
          <a href="https://njt.jog.gov.hu" rel="noopener">
            Nemzeti Jogszabálytár
          </a>{" "}
          publikus felületéről származnak, automatikus feldolgozással. Jelenleg {jogszabalySzam}{" "}
          törvény szerepel, összesen {allapotSzam} időállapottal. Nem szerepel
          benne minden jogszabály: azok a tételek maradtak ki, amelyeknek nincs konszolidált
          szövegük az njt-n.
        </p>
      </section>

      <section className="szoveg-szekcio">
        <h2>Frissítés</h2>
        <p>
          Naponta egyszer, automatikusan. Az aznap hatályba lépő módosítások új commitként kerülnek
          be az adat-repóba, és néhány órán belül megjelennek ezen az oldalon is.
        </p>
      </section>

      <section className="szoveg-szekcio">
        <h2>Felhasználás</h2>
        <p>
          A jogszabályok szövege a szerzői jogi törvény 1. § (4)–(5) bekezdése szerint nem tárgya a
          szerzői jogi védelemnek. A feldolgozást és a repó szerkezetét korlátozás nélkül
          felhasználhatod — hivatkozás jólesik, de nem feltétel. (Ez tájékoztatás, nem jogi tanács.)
        </p>
      </section>

      <section className="szoveg-szekcio">
        <h2>Klónozás</h2>
        <pre className="kodblokk">
          <code>git clone https://github.com/{ADAT_REPO}</code>
        </pre>
        <p>Szerkezet:</p>
        <pre className="kodblokk">
          <code>
            {`jogszabalyok/<slug>/szoveg.md   a konszolidált szöveg (HEAD = hatályos)
jogszabalyok/<slug>/meta.json   azonosító, cím, forrás-URL, időállapotok
index/jogszabalyok.json         az összes jogszabály listája
index/allapotok.json            időállapot → commit SHA térkép`}
          </code>
        </pre>
        <p>
          Az újonnan felvett időállapotok bejegyzése az opcionális <code>modositok</code> kulcsban
          megnevezi a módosító jogszabályokat (például „2025. évi CXVII. törvény”), a commit üzenete
          pedig <code>Módosította:</code> blokkban sorolja fel őket. A korábban felvett
          időállapotoknál a kulcs hiányzik.
        </p>
        <p>Néhány dolog, amit a git önmagában megválaszol:</p>
        <pre className="kodblokk">
          <code>
            {`# Mit módosítottak a Ptk.-n 2024-ben?
git log --since=2024-01-01 --until=2025-01-01 -- jogszabalyok/2013-evi-v-torveny-ptk/

# Két időállapot összevetése
git diff 'main@{2023-01-01}' 'main@{2025-01-01}' -- jogszabalyok/2012-evi-c-torveny-btk/szoveg.md

# Melyik szakasz mikor változott utoljára?
git blame jogszabalyok/2013-evi-v-torveny-ptk/szoveg.md`}
          </code>
        </pre>
        <p>
          Egyetlen szöveg letöltéséhez nem kell klónozni: minden jogszabály-oldalon ott a „Nyers
          szöveg (.md)" link, ami közvetlenül a Markdown-fájlra mutat.
        </p>
      </section>

      <section className="szoveg-szekcio">
        <h2>Gépi felületek és értesítés</h2>
        <p>
          Az állomány gépi alakban is elérhető, süti és kulcs nélkül, ugyanarról a domainről: MCP-szerver
          AI-asszisztenseknek, REST API OpenAPI-leírással, RSS-feed az összes és minden egyes törvény
          módosításairól, valamint a nyers Markdown-szöveg. A címek, a kliensenkénti bekötés és a
          változásfigyelés receptje:{" "}
          <Link href="/agenteknek">MCP-szerver, API és értesítés</Link>. Ugyanez géppel olvasható
          alakban: <a href="/llms.txt">/llms.txt</a>.
        </p>
        <p>
          Felvételi napló: <code>index/felvetel/ÉÉÉÉ-HH.jsonl</code> a repóban — soronként mikor került be
          egy időállapot. A slug az index-fájlban szerepel, és megegyezik az adat-repó könyvtárnevével.
        </p>
      </section>

      <section className="szoveg-szekcio">
        <h2>Figyelmeztetés</h2>
        <p>
          Nem hiteles jogforrás. Tájékozódási és kutatási célra készült, automatikus feldolgozással.
          A hiteles szöveg az{" "}
          <a href="https://njt.jog.gov.hu" rel="noopener">
            njt.jog.gov.hu
          </a>
          -n és a Magyar Közlönyben található.
        </p>
      </section>
    </main>
  );
}
