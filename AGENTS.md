# GitJog — belépő agenteknek

A magyar törvények szövege és változástörténete git-ben. Ez a kód-repo
(`godavid/gitjog`): crawler, normalizáló, pipeline, weboldal, REST API és
MCP-szerver. Az adat a külön publikus adat-repóban él (`godavid/magyar-jog`).
Ez a fájl az egyetlen belépési pont; a `CLAUDE.md` erre mutató symlink.

Ellenőrizve a kóddal: 2026-12-12.

## Olvasási sorrend

1. Ez a fájl: deploy, tilalmak, parancsok, invariánsok, szótár.
2. [PRODUCT.md](PRODUCT.md) — közönség, termékhatár, márkaszabály. Az
   `<!-- impeccable:product-schema 1 -->` jelölőt és a `##` címeket ne módosítsd.
3. [docs/uzemeltetes.md](docs/uzemeltetes.md) — az üzemeltetés igazságforrása:
   pipeline, parser-hiba, keresés, titkok, deploy, biztonsági scan, agent-felület,
   átnevezés. Pipeline-, SQL-, cache- vagy deploy-munka előtt olvasd el az érintett
   szakaszát.
4. [DESIGN.md](DESIGN.md) — csak UI-munkához.
5. [docs/superpowers/](docs/superpowers/) — leszállított munkák (keresés,
   agent-felület) lezárt tervei és specjei. Történeti rekordok, nem utasítások: a
   nyitott jelölőnégyzeteik és a deploy- vagy push-lépéseik érvénytelenek.

## Landolás és deploy

- A `main` védett (GitHub ruleset): csak PR, csak squash; kötelező a `biztonsag`,
  a `teszt` és a `kapuk` check és a CodeQL. Az admin megkerülheti, de az csak vészhelyzetre van.
- A `Teszt` workflow ([`teszt.yml`](.github/workflows/teszt.yml)) minden PR-en futtatja a
  `pnpm -r test`-et, a `szoveg` és a `pipeline` csomag `tsc`-jét és a web `next build`-jét;
  az összesítő check neve `teszt`. A `Kapuk` workflow
  ([`kapuk.yml`](.github/workflows/kapuk.yml)) grep-pel kényszeríti ki az importhatárt
  (Kódterületek), a márkaszó-tilalmat (Ne tedd #10, a PR címére is; a kivett fájlok
  listája: [docs/uzemeltetes.md](docs/uzemeltetes.md) CI-szakasz) és a keresési
  kiemelés STX/ETX-szabályát (Ne tedd #7), hetente pedig `cmp`-vel a `napi-delta.yml`
  két példányának byte-azonosságát (Ne tedd #3); összesítő check: `kapuk`. Egyik
  workflow-nak sem kell titok. 2026-11-09 óta a ruleset (23985520) a `biztonsag`, a `teszt` és a
  `kapuk` checket és a CodeQL-t követeli; a merge előtt is zöldnek kell lenniük.
- A napi delta (03:30 UTC) a `godavid/gitjog` main ágát futtatja írási joggal az
  adat-repóban: ami a main-re kerül, az ott kódként fut.
- A prod deploy CSAK a
  [`release-production.yml`](.github/workflows/release-production.yml)-ből megy.
  A main-re érkező push indítja, ha `apps/web/**`, `packages/szoveg/**`, a gyökér
  `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` vagy maga a workflow
  változott: a merge tehát élesít. A `packages/pipeline` változása nem deployol.
  Kézi indítás: `gh workflow run release-production.yml -R godavid/gitjog`.
- Szünet: `DEPLOY_HOLD=true` repo-változó
  (`gh variable set DEPLOY_HOLD --body true -R godavid/gitjog`; feloldás: `--body false`).
- A deploy után külön `smoke` job fut (Playwright, titok nélkül); a piros smoke issue-t
  nyit. A monitoring-sablon vendorolt másolat (`.github/actions/*`, `.monitoring/`):
  [docs/uzemeltetes.md](docs/uzemeltetes.md) deploy-szakasz.
- Adatváltozáshoz nem kell deploy: az adat-repo push-webhookja (`/api/revalidate`)
  frissíti a cache-t.

## Ne tedd (a legdrágább elöl)

`[kapu]` = gépi eszköz kikényszeríti; a többit csak ez a lista és a kódkomment őrzi.

| # | Ne tedd | Miért | Helyette |
|---|---|---|---|
| 1 | Helyi prod deploy (`vercel --prod`, `vercel deploy` az `apps/web`-ből) | 2026-10-06 óta tilos; az `apps/web`-ből a `workspace:*` függőség miatt el is hasal | merge a main-re, vagy `gh workflow run release-production.yml -R godavid/gitjog` |
| 2 | Közvetlen push a main-re `[kapu: ruleset]` | a napi delta a main kódját írási joggal futtatja | PR, squash, zöld `biztonsag`, `teszt`, `kapuk` + CodeQL |
| 3 | A `napi-delta.yml` egyik példányának módosítása `[kapu: heti cmp, kapuk.yml]` | az élő példány a `godavid/magyar-jog/.github/workflows/`-ban fut; a kettő byte-azonos | mindkettőt egy körben; ha az élőhöz nem nyúlhatsz, a PR-ben írd le, hogy frissíteni kell |
| 4 | A `02-kereses.sql` vagy `04-api-kereses.sql` önálló újrafuttatása | a `05-kereses-gyors.sql` mindkét függvényt (`kereses`, `kereses_api`) felülírja; az újrafuttatás a régi, lassú változatot állítja vissza (2026-09-16-án ez 500-at okozott) | módosítás a `05`-ben vagy új, magasabb sorszámú fájlban; teljes újraépítésnél kövesd a [keresőindex leírását](docs/uzemeltetes.md#keresés-neon-postgres-fts): a Neonon a `07` adja a szerepeket, a Supabase tartalékon a `03` és a `06` is kell |
| 5 | Mellékes változás a normalizálás kimenetében | a teljes history diffje „ugrik” egyet a következő delta-commitnál | kerüld; ha szándékos, a golden hasheket a teszt hibakimenetéből írd át, és írd le a PR-ben |
| 6 | Az `index/allapotok.json` lekérését `revalidate`-re állítani; a `CACHE_VERZIO` léptetését kihagyni | a Next adat-cache 2 MB-os limitje miatt némán elavult adat jön (2026-08-10) | `no-store` + `unstable_cache`; ha egy cache-elt eredmény tartalma változik, léptesd az `apps/web/lib/adat.ts` `CACHE_VERZIO`-ját |
| 7 | HTML (`<mark>`) a keresési kiemelésben, `dangerouslySetInnerHTML` a találatra `[kapu: kapuk.yml kiemelés-őr]` | a `ts_headline` nem escape-el: XSS | STX/ETX (`chr(2)`/`chr(3)`); a `<mark>`-ot a React építi (`apps/web/app/kereses/page.tsx`) |
| 8 | Kliens oldali diff (`"use client"` a `DiffNezet`-ben vagy abban, amit importál) `[kapu: teszt, diffnezet-szerver.test.ts]` (a kapu a saját importokat tranzitívan nézi, a csomag-importokat nem) | a Bing és az AI-crawlerek nem futtatnak JS-t: a diff-oldalak kiesnek az indexből | a `DiffNezet` szerver-komponens marad |
| 9 | Az adat-repo `AGENTS.md`-jének kézi szerkesztése `[kapu: a következő, új időállapotot felvevő delta-futás visszaírja]` | a módosítás elvész | a `packages/pipeline/src/sablonok.ts` `AGENTS_MD` sablonját módosítsd (angolul) |
| 10 | A régi márkanév szava új doksiban, commitban, UI-ban `[kapu: kapuk.yml márka-őr, PR-címre is]` | védjegyfelszólítás (2026-09-16), lásd [PRODUCT.md](PRODUCT.md) Brand Commitments | GitJog; a régi azonosítók maradnak (Szótár) |

## Parancsok

Node >= 24, pnpm 12; a repo gyökeréből, ha nincs más jelölve. A pnpm verzióját a
workflow-k rögzítik: minden `pnpm/action-setup` lépésen `version: 12` (a `teszt.yml`,
a `biztonsag.yml`, a `release-production.yml` és a `napi-delta.yml` másolata; a
`kapuk.yml` nem telepít pnpm-et). A gyökér `package.json`-ban szándékosan NINCS
`packageManager` mező: az lockfile-változást kényszerítene, és az action a kettő
együttes megadására hibát ad.

- Telepítés: `pnpm install --frozen-lockfile`
- Teszt csomagonként: `pnpm --filter @gitjog/szoveg test`, `pnpm --filter @gitjog/pipeline test`
  (vitest), `pnpm --filter @gitjog/web test` (`node --test`); mind: `pnpm test`. A 4
  golden-hash teszt a `packages/pipeline/test/fixtures/golden/` gzip-elt snapshotjaiból
  fut, lemez-cache és hálózat nélkül; hiányzó snapshot piros tesztet ad.
- Típusellenőrzés: `pnpm --filter @gitjog/szoveg exec tsc` és
  `pnpm --filter @gitjog/pipeline exec tsc --noEmit` (mindkettő tiszta; a `Teszt`
  workflow is futtatja). A web típusait a `next build` ellenőrzi: a `Teszt` workflow a
  PR-en, a release a merge után; típushibánál a deploy elbukik, és a prod a régi verzión
  marad.
- Delta helyben: `NYILT_ADAT_REPO_DIR=<adat-repo-klón> pnpm delta -- --no-push`; valós
  rövidülés egyszeri átengedése: `pnpm delta -- --anomalia-ok=<slug>[,<slug>]`.
- Backfill: `pnpm backfill` (`-- --push`; folytatás: `-- --folytat`). Előfeltételek: az
  üzemeltetési leírás „A pipeline” szakasza.
- Parser-próba (a `packages/pipeline`-ból):
  `pnpm exec tsx src/parse-proba.ts <documentId> <verzió> <kimenet.md>`
- Keresőindex újraépítése: `NYILT_DB_URL=… pnpm --filter @gitjog/pipeline kereso-feltoltes`
  (részleges: `-- --slugok=<slug>,<slug>`).

## Invariánsok és őreik

| Invariáns | Hol él | Mi őrzi |
|---|---|---|
| Determinizmus: azonos njt-bemenet → byte-azonos Markdown | `packages/pipeline/src/parse.ts`, `normalize.ts` | `packages/pipeline/test/normalize.test.ts` (mini fixture + 4 golden hash a `test/fixtures/golden/` snapshotokon; a `Teszt` workflow futtatja) |
| Horgony: a `szakaszokraBont()` horgonya bit szerint egyezik az `mdRender()`-ével (`-2`, `-3` utótagokkal) | `packages/szoveg/src/szakaszok.ts`, `apps/web/lib/md.ts` | `packages/szoveg/test/szakaszok.test.ts` |
| XSS: minden szövegcsomópont `esc()`-en megy át; a horgony-id `[a-z0-9-]`; csak a rögzített tag-készlet kerül ki | `apps/web/lib/md.ts` | `packages/szoveg/test/md-xss.test.ts` |
| Hivatkozás-link: a szövegbeli hivatkozás href-je csak `#<horgony>` vagy `/jogszabaly/<slug>`, `[a-z0-9-]` értékkel; a feloldó érvénytelen eredményéből nincs link, és feloldatlan megjelölés vagy rövidítés soha nem mutat a saját szövegre | `apps/web/lib/md.ts` (`mdRender(md, { feloldo })`), `apps/web/lib/hivatkozas-feloldas.ts`, `apps/web/app/jogszabaly/[slug]/page.tsx` | `packages/szoveg/test/md-xss.test.ts`, `apps/web/lib/hivatkozas-feloldas.test.ts` |
| A `modositok` túléli az index-újraépítést: az állapotlista minden újraépítése az `allapotTetel()`-en megy át, érték nélkül a kulcs hiányzik, az index `sha`-ja nem kerül a `meta.json`-ba | `packages/pipeline/src/commit.ts` (`allapotTetel()`, `indexEpites()`), `delta.ts` | `packages/pipeline/test/commit.test.ts` (a `backfill.ts` nem megy át rajta: [docs/uzemeltetes.md](docs/uzemeltetes.md) A pipeline → `labjegyzet.ts`) |
| Keresési kiemelés STX/ETX, nem HTML | `packages/pipeline/supabase/02-`, `04-`, `05-*.sql`; `apps/web/app/kereses/page.tsx` | `kapuk.yml` `kiemeles` job (grep az SQL-ekre és a `dangerouslySetInnerHTML`-re) |
| Rossz adat nem kerül az adat-repóba: szerkezeti hibánál a delta semmit nem commitol, terjedelem-anomáliánál a jogszabály anomáliás és aznapi későbbi állapotait kihagyja, a korábbiak bekerülnek az indexbe | `packages/pipeline/src/delta.ts`, `health.ts` | `packages/pipeline/test/health.test.ts` (terjedelem-őr, szétcsúszás-őr, parser-őrfeltételek, `bekerultAllapot()`, `helyreallitasKell()`, `elozmenySzoveg()`: a terjedelem-őr a dátum szerint közvetlenül megelőző állapothoz mér; a delta commit-elhagyó ága maga teszteletlen) |
| Az index-szinkron hibája nem buktatja a deltát | `delta.ts` `keresoIndexSzinkron()` | csak a kód |
| A lábjegyzet-lépés (módosítók) hibája nem buktatja a deltát: előzmény nélkül, üres eredménynél és bármilyen hibánál az időállapot `modositok` nélkül kerül be; az előzmény letöltése egy próba, legfeljebb 15 s, futásonként összesen 5 perc | `delta.ts` `modositokSzamitasa()`, `crawl.ts` `njtFetch()` (`jel` paraméter) | csak a kód (a tiszta részek: `packages/pipeline/test/labjegyzet.test.ts`) |
| A diff szerver oldalon renderel | `apps/web/components/DiffNezet.tsx` | `packages/pipeline/test/diffnezet-szerver.test.ts` (a `DiffNezet`-ben nincs `"use client"`, és a `@/` vagy relatív, saját importokat tranzitívan nézi, a csomag-importokat nem; a `teszt` check futtatja) |
| A `napi-delta.yml` két példánya byte-azonos | `packages/pipeline/adatrepo/napi-delta.yml` ↔ `godavid/magyar-jog` | `kapuk.yml` `napi-delta-masolat` job (heti `cmp` az élő példánnyal; PR-en nem fut) |
| A SHA-térkép csak állapot-commitot tartalmaz: az `allapotok.json` útvonala kizárva, a dátum nélküli üzenetű commit (Index frissítés, Enumerálás-térkép) kimarad | `packages/pipeline/src/commit.ts` `allapotShaTerkep()`, `shaTerkepParse()` | `packages/pipeline/test/commit.test.ts` |
| Az index SHA-i pusholt commitok: az állapot-commitok pusha az index előtt megy, és egy rebase után minden naplózott SHA a HEAD őse | `delta.ts` (a `pushRebase()` hívása az állapot-commitok és az index-commit után) | csak a kód (a rebase-ág teszteletlen) |
| A HEAD `szoveg.md`-je a legutolsó időállapot blobja; a késve bekerülő régebbi állapot után HEAD-helyreállítás jön | `packages/pipeline/src/index-ellenorzes-lib.ts`, `delta.ts`, `health.ts` `regebbiAllapot()` | `packages/pipeline/test/index-ellenorzes.test.ts`, `health.test.ts`; élesben a napi delta `Index-integritás` lépése (`napi-delta.yml`) |
| A `valtozasok` cursora veszteségmentes: `(felveve, slug, datum)` keyset, legrégebbi elöl, rés és duplikátum nélkül; nem lép túl olyan soron, amelynek a tételét nem tudta hiánytalanul összeállítani (503), kivéve az egy napnál régebbi, az adatból visszavont sort | `apps/web/lib/api/kurzor.ts`, `valtozasok.ts` | `apps/web/lib/api/kurzor.test.ts`, `apps/web/lib/api-valtozasok.test.ts` |
| Az előrejelzés (`index/frissesseg.json` `elorejelzes`) soha nem kerül a `valtozasok` naplójába vagy cursorába | `apps/web/lib/frissesseg.ts`, `lib/hatalybalepes.ts`, `lib/api/hatalybalepes.ts` | csak a kód (a `valtozasok.ts` nem olvassa a `frissesseg.json`-t) |
| A § történetének kéréskorlátja: egy hívás legfeljebb `KORLAT.tortenetMax` (24) időállapotot és egy korábbi összevetési alapot vizsgál (üres lapnál még a legutolsó időállapotot), a forrásszöveget legfeljebb 4 párhuzamos kéréssel tölti le, a § szövegét tartalomváltozatonként egyszer vágja ki | `apps/web/lib/api/szakasz-tortenet.ts`, `apps/web/lib/szakasz-tortenet.ts` (`ablakValaszt()`, `szovegForrasok()`), `apps/web/lib/api/kozos.ts` (`KORLAT`, `darabszam()`) | `apps/web/lib/szakasz-tortenet.test.ts` (ablak, szövegforrás); a `darabszam()` vágása és a párhuzam csak a kód |
| A `szakasz` válaszának, a jogszabály-oldalnak és a `szoveg.md`-nek a dátuma (és a válasz `sha`-ja) a szöveggel egy időállapoté: a szöveg a legutolsó állapotnál is az `sha` commitjáról jön, nem a HEAD-ről (az állapotlista cache-ből jöhet, a HEAD frissebb lehet) | `apps/web/lib/adat.ts` `getSzovegAllapotokkal()`, `apps/web/lib/api/szakasz.ts` | `apps/web/lib/api-pillanatkep.test.ts` (az oldalnál csak a közös függvény) |
| A `szakasz-tortenet` adat-cache bejegyzése legfeljebb 512 KiB (a nagyobbat cache nélkül adja vissza); a bejegyzések lejárat és `adat-repo` címke nélküliek, ezért csak a `CACHE_VERZIO` léptetése üríti őket | `apps/web/lib/api/szakasz-tortenet.ts` (`meretOr()`, `MAX_BEJEGYZES`) | csak a kód |
| `KIEMELT_SLUGOK` = a `JOGSZABALYOK` kiemelt slugjai | `packages/pipeline/src/torvenylista-generalas.ts`, `config.ts` | `packages/pipeline/test/kiemelt-slugok.test.ts` |
| A design-tokenek hex-másolatai (megosztókártya, favicon) a `globals.css` OKLCH-tokenjeivel egyeznek | `apps/web/app/globals.css`, `opengraph-image.tsx`, `icon.svg` | `apps/web/lib/szinek.test.ts` |
| Importszabályok (Kódterületek): a web és a szoveg nem importál a pipeline-ból, a szoveg tiszta, `packages/*/src` nem importál az `apps/` alól, nincs `NEXT_PUBLIC_SUPABASE` | a Kódterületek táblája | `kapuk.yml` `import-hatar` job |

## Kódterületek és importszabályok

| Terület | Cél | Importálhat | Nem importálhat | Import-stílus |
|---|---|---|---|---|
| `packages/szoveg/src` | tiszta, I/O nélküli szövegmodul (§-bontás, horgony, hivatkozás, §-diff); a pipeline és a web közös forrása | `diff`, saját fájlok | `node:*` I/O, `next`, `react`, pipeline, `apps/web` | relatív, kiterjesztés nélkül (Bundler) |
| `packages/pipeline/src` | njt-crawler, parser, normalizáló, commit-pipeline, delta/backfill, keresőindex-szinkron | `@gitjog/szoveg`, `cheerio`, `domhandler` (csak típus), `postgres`, `node:*` | `apps/web`, `next`, `@supabase/supabase-js` | relatív import `.js`-sel; tsconfig: Bundler-feloldás (a szoveg kiterjesztés nélküli importjai miatt) |
| `packages/pipeline/supabase` | a keresőindex SQL-je: kézzel, `psql`-lel futtatott, újrafuttatható szkriptek, nem migrációk | – | – | – |
| `packages/pipeline/adatrepo` | az élő adat-repo `napi-delta.yml`-jének forrása | – | – | byte-azonos az élővel |
| `apps/web` | Next 16 oldal; a `lib/api/*` a szolgáltatásréteg, az `app/api/v1/*` és az `app/api/mcp` csak ezt hívja | `@gitjog/szoveg`, `next`, `react`, `zod`, `mcp-handler`, `@vercel/analytics`, `postgres` és `node:*` (csak szerveren) | `packages/pipeline/**` (a változása nem deployolna), `NEXT_PUBLIC_` titok | `@/` alias, kiterjesztés nélkül |

Kivételek: a `node --test` alatt futó `apps/web/lib/**/*.test.ts` `.ts`-kiterjesztéssel
importál, és csak olyan modult tesztelhet, amely relatív importot nem használ (csomag-importot, pl. `postgres`, igen: a `kereso.ts` így tesztelhető). A `@gitjog/szoveg`-ből
viszont csak `import type` mehet, mert a csomag forrása kiterjesztés nélkül importál: ezért
típus-importos a `hivatkozas-feloldas.ts` és a `szakasz-tortenet.ts`. Ha a tesztnek a valódi
API-függvény kell (`@/` aliassal és relatív importokkal), a teszt elsőként a
`lib/teszt-feloldas.ts`-t importálja, a modult pedig `await import()`-tal tölti be; a betöltött
forrásban ilyenkor csak törölhető TS-szintaxis lehet (paraméter-property és `enum` nem). A `packages/szoveg/test` importálhatja
az `apps/web/lib/md.ts`-t (`md.js`-ként; horgony-egyezés és XSS-teszt), mást az `apps/web`
alól nem (`kapuk.yml`). Emiatt az `md.ts` maga csak a `@gitjog/szoveg`-ből importálhat, `@/`
aliast nem: a `HivatkozasCel` ezért két példányban él (`md.ts`, `hivatkozas-feloldas.ts`),
a kettőt együtt módosítsd.

Ne szerkeszd kézzel: `pnpm-lock.yaml`; `packages/pipeline/data-static/torvenyek.json`
(`torvenylista-generalas.ts` írja); `apps/web/next-env.d.ts`; az `apps/web/` alatti
`AGENTS.md` és `CLAUDE.md` (a `next dev` hozza létre, gitignore-olt: olvasható
Next-útmutató, de ne commitold); az `apps/web/public/` IndexNow-kulcsfájlját (ne nevezd át).

## Nyelv és kód

- Doksi, azonosító, komment, commit, PR és felhasználói szöveg: magyar. Angol csak a
  külső agenteknek szóló szöveg: `packages/pipeline/src/sablonok.ts` `AGENTS_MD`,
  `server.json`.
- Nincs `any` típus `[kapu: teszt, nincs-any.test.ts]`; adatalakhoz `interface` a fájl tetején.
- Commit: magyar, javításnál `fix(<terület>): …`; a squash-merge `(#szám)`-ot fűz hozzá.

## Szótár

- **kód-repo** = `godavid/gitjog` (ez); **adat-repo** = `godavid/magyar-jog`. Régi neve
  `magyar-jogtar`: a GitHub átirányítja, ezért azon a néven új repót ne hozz létre.
- Szándékosan megtartott régi azonosítók, NE nevezd át őket: Neon-projekt
  `nyilt-jogtar` (2026-11-19 előtt Supabase), DB-szerep `jogtar_szinkron`, env `NYILT_DB_URL`, `NYILT_ADAT_REPO_DIR`,
  `NYILT_CACHE_DIR`, `NYILT_CSAK`. A régi csomag-scope (`@nyilt-jogtar/*`) ma `@gitjog/*`.
- **időállapot** = egy jogszabály egy hatálybalépési napra érvényes szövege = egy commit.
  A commit dátuma a hatálybalépés napja, nem a bekerülésé; a bekerülést a **felvételi
  napló** (`index/felvetel/ÉÉÉÉ-HH.jsonl`) rögzíti. Az njt **verziószáma** nem monoton a
  dátummal: sorrendezéshez a dátumot használd.
- **documentId** = njt-azonosító (`ÉÉÉÉ-SZÁM-00-00`); **slug** = URL és könyvtárnév az
  adat-repóban; **megjelölés** = hivatalos név („2013. évi V. törvény”).
- **kiemelt** = a `packages/pipeline/src/config.ts` `JOGSZABALYOK` kézzel gondozott
  tétele; ütközésnél győz a generált lista felett. **réteg** = `aktiv` | `lezart` |
  `nincs-szoveg` (enumerálás, `enumeralas.ts`).
- **delta** = napi növekmény (Actions, az adat-repóban); **backfill** = egyszeri vagy
  folytatólagos visszatöltés (helyben).
- UI-terminológia (kötelező): *időállapot*, *megjelölés*, *hatályos szöveg*,
  *mi változott?*, *hatálybalépés*.

## Ütközés esetén

1. A kód, a workflow-k és a GitHub-ruleset az igazság.
2. Utána `docs/uzemeltetes.md` (üzemeltetés, deploy, titkok), majd `PRODUCT.md`
   (termékdöntések), majd `DESIGN.md` (UI).
3. Ez a fájl a Kódterületek és a Nyelv szakaszban hiteles; máshol összefoglaló, ott
   a 2. pont forrása győz.
4. A `docs/superpowers/` rekordjai történetiek: ha ellentmondanak, nem érvényesek.

Ellentmondást ugyanabban a PR-ben javíts, a kódhoz igazítva; ne válassz csendben.
