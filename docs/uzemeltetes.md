# GitJog — üzemeltetési leírás

## Áttekintés

| Mi | Hol |
|---|---|
| Kód (crawler, parser, pipeline, weboldal) | `godavid/gitjog` (ez a repo) |
| Adat (jogszabályok + git-history) | `godavid/magyar-jog` (publikus) |
| Weboldal | `gitjog.remenyfarm.hu` (Vercel, projekt: `gitjog`, scope: `remenyfarm`) |
| Napi frissítés | GitHub Actions az adat-repóban (`.github/workflows/napi-delta.yml`), 03:30 UTC |
| Riasztás | GitHub Issue az adat-repóban, `parser-riasztas` címkével (a GitHub emailt küld) |
| IndexNow-bejelentés | Vercel cron, `/api/indexnow`, 06:00 UTC (a napi delta után) |
| Forgalommérés | Vercel Web Analytics (süti nélküli, oldalszintű) |

## Felfedezhetőség (2026-08-10)

- **Sitemap**: `/sitemap/0.xml` … `/sitemap/5.xml`, összesen ~31 700 URL (jogszabály-
  oldalak, idővonalak, minden szomszédos időállapot-pár diffje, évoldalak, havi
  változás-oldalak). A Next nem
  generál sitemap-indexet, ezért a `robots.txt` sorolja fel a hat shardot. A shardok
  számát a `lib/sitemap.ts` `SITEMAP_SHARDOK` konstansa adja — ha nő az állomány, ezt
  kell emelni (shardonként 50 000 URL a limit).
- **A diff szerver oldalon renderelődik.** Ha valaha visszakerülne kliensre, a
  22 592 diff-oldal azonnal kiesik az indexből: a Bing és az AI-crawlerek nem
  futtatnak JS-t.
- **IndexNow**: a `public/f2b522b792d5d8381a74992ca28abe51.txt` kulcsfájl igazolja a
  domaint (nem titok). A napi cron az elmúlt 3 napban a repóba FELVETT időállapotokat jelenti be (felvételi napló, `felveve`; a késve felvett, régi hatálybalépésű állapot is bekerül); a
  `CRON_SECRET` env védi. Kézi teljes újraküldés a sitemapokból bármikor lehetséges.
- **Oldaltípusok, amelyek a keresésre válaszolnak.** A címek és fejlécek a keresők
  nyelvét beszélik, nem a fejlesztőét: a törvényoldal címében ott a hivatalos
  megjelölés is (`Btk. – 2012. évi C. törvény hatályos szövege`), a diff-oldal címe
  `Btk. — mi változott? 2026. augusztus 7.` (a „Diff" szót senki nem keresi). A látható
  `<h1>` a lap tetején áll és tartalmazza a rövidítést + a teljes címet; a Markdown saját
  nyitó sora ezért `<h2 class="szoveg-fejcim">` (a `lib/md.ts` szint-1 ága). Ez a heading
  NEM kap horgonyt, így a `packages/szoveg/src/szakaszok.ts`-szel közös horgony-invariáns
  sértetlen marad.
- **Havi változás-oldalak**: `/valtozasok/{ev}-{ho}` (pl. `/valtozasok/2026-01`), jelenleg
  404 hónap 1902-től. Erre a keresletre („mi változott januárban?") ma csak kézzel írt
  újságcikkek válaszolnak. Az adat a `lib/adat.ts` `getHaviBontas()`-ából jön: ez a nagy
  állapot-térkép KOMPAKT származéka (~0,9 MB, a slugra indexszel hivatkozik), hogy mind a
  404 oldal EGYETLEN cache-bejegyzésből dolgozzon. Ha valaha 2 MB fölé nőne, a régi
  hónapokat kell kihagyni belőle — nem a revalidate-et emelni. Buildkor csak az utolsó
  12 hónap generálódik, a többi első kérésre (ISR).
- **Gépi felületek**: `/jogszabaly/{slug}/szoveg.md` (nyers Markdown azonos eredetről) és
  `/jogszabaly/{slug}/valtozasok.xml` (egy törvény változásainak RSS-e — a fizetős
  jogi adatbázisok „figyeltetés" funkciójának ingyenes megfelelője). 2026-09-16 óta
  **REST API és MCP-szerver** is — lásd a külön szakaszt lent.
- **Strukturált adat**: `Legislation` a törvényoldalon (`temporalCoverage` és
  `legislationDateVersion`; `legislationDate` SZÁNDÉKOSAN nincs: az első időállapot a
  hatálybalépés, nem a kihirdetés napja), `Dataset` az `/adatok`-on, `BreadcrumbList` az idővonal- és
  diff-oldalakon, `WebSite` a layoutban. A sitelinks-keresődoboz (`SearchAction`)
  SZÁNDÉKOSAN kimarad: a `/kereses` a robots.txt-ben tiltott.
- **A Search Console / Bing tokenje környezeti változóból jön**:
  `GOOGLE_SITE_VERIFICATION`, illetve `BING_SITE_VERIFICATION` (Vercel env, Production).
  Ha nincs beállítva, a meta kimarad — a bekötés tehát nem igényel kódmódosítást.
- **Megszakadt adatletöltés**: az `apps/web/lib/adat.ts` fájlban a `rawFetch`
  legfeljebb háromszor próbálkozik, ha a kapcsolat megszakad (`ECONNRESET`,
  `UND_ERR_SOCKET`), vagy 429-es, illetve 5xx választ kap. Az ismétlések előtt
  500, majd 1000 ms-ot vár. Az új `AbortSignal` miatt a Next nem használja fel
  újra a sikertelen kérést. A gyorsítótár beállításai nem változnak.
- **Cache-csapda**: az `index/allapotok.json` ~3,4 MB (2026-11-07; 2026-08-10-én 4,4 MB), nem fér a Next adat-cache 2 MB-os
  limitjébe. Ezért `cache: "no-store"`-ral jön, és a belőle számolt rövid eredményt
  `unstable_cache` tartja el. Ha ezt valaki visszaállítja `revalidate`-re, egy régi,
  kisebb válasz beragadhat és némán hetekig elavult adatot szolgál ki (2026-08-10-én
  pontosan ez történt: a sitemap 37 törvényből épült 4332 helyett).
- **A `CACHE_VERZIO` léptetése nem opcionális.** Az `unstable_cache` bejegyzései átélik a
  deployt: amikor a sitemap URL-halmaza a havi oldalakkal bővült, a régi bejegyzés a friss
  kód ellenére a régi listát szolgálta ki — ez lokális buildben is reprodukálódott, mielőtt
  élesre ment volna. Ha változik, hogy MI kerül egy cache-elt eredménybe, léptesd a
  `lib/adat.ts` `CACHE_VERZIO`-ját; különben a változás némán késik egy revalidate-ablakot.

## A pipeline (packages/pipeline)

- `config.ts` — a kiemelt (kézzel gondozott, rövidítéses) `JOGSZABALYOK` lista és az
  njt-konstansok (`NJT_BASE`, `USER_AGENT`, `RATE_LIMIT_MS`). A feldolgozott teljes lista a
  `teljesJogszabalyLista()`: `JOGSZABALYOK` + a generált `data-static/torvenyek.json`
  (documentId-ütközésnél a kiemelt győz). Új törvény: a lista újragenerálása
  (`torvenylista-generalas.ts`, lásd a karbantartó eszközöket lent), majd
  `pnpm backfill -- --folytat` a következő napi delta ELŐTT — backfill nélkül a delta
  szétcsúszás-őre leállítja a napi futást (lásd „Ha törik a parser”). Kiemelt sor
  felvételekor a slug egyezzen a már bent lévővel (ez az URL és az adat-repo
  könyvtárneve), és a `torvenylista-generalas.ts` `KIEMELT_SLUGOK`-jába is kerüljön be
  (a `packages/pipeline/test/kiemelt-slugok.test.ts` őrzi: a két lista slugjai egyeznek).
- `crawl.ts` — njt-letöltés. KRITIKUS tudás: csak a `njt.jog.gov.hu` host működik
  (a `njt.hu` TLS-szinten reseteli a nem böngésző klienseket); HTTP/1.1; azonosítható
  User-Agent. Verziólista: POST `/ajax/collectAllDocumentVersion.json` (form-encoded
  `documentId`). Snapshot: GET `/jogszabaly/{id}.{verzió}`. Nagy törvénynél a szöveg
  egy része lazy-blokk: POST `/ajax/njtGetBlock.json` (JSON, a `borderStart` elemek
  `data-show-order` értékeivel, egy batch-kérésben).
- `parse.ts` + `normalize.ts` — HTML → determinisztikus Markdown. A determinizmus
  szent: azonos bemenet = byte-azonos kimenet, mert a diff-minőség ezen áll.
- `backfill.ts` — egyszeri teljes visszatöltés (lokálisan futtatandó). `pnpm backfill`,
  push-sal: `pnpm backfill -- --push`. NEM létező `data/repo`-t vár (ha a könyvtár
  létezik, akár üresen is, hibával kilép; a helyét a `NYILT_ADAT_REPO_DIR` állítja, alapból
  `<repo-gyökér>/data/repo`); a letöltés `data/cache`-be (`NYILT_CACHE_DIR`) cache-elődik,
  így az újrafuttatás olcsó.
- `delta.ts` — napi növekmény, idempotens. Az Actions futtatja, de lokálisan is megy:
  `NYILT_ADAT_REPO_DIR=<adat-repo-klón> pnpm delta -- --no-push`.
  Megszakadt LOKÁLIS futás után mindig friss klónból futtasd újra (a részben
  commitolt napok + az elmaradt index-frissítés miatt); az Actions-futásnál ez
  nem gond, mert minden futás friss checkoutot kap. A futás rendje (2026-11-07 óta):
  - **Állapot-commitok, majd push, és CSAK UTÁNA az index.** A `pull --rebase` minden
    helyi commit SHA-ját átírja, az `index/allapotok.json` és a felvételi napló viszont
    SHA-kra hivatkozik; ezért a delta az állapot-commitokat előbb pusholja
    (`pushRebase()`), az indexet már a végleges SHA-kból építi, és ha a záró
    (index-commitos) push rebase-elt, ellenőrzi, hogy minden naplózott SHA a HEAD őse —
    ha nem, hibával leáll. Így egy rebase nem hagyhat árva index-SHA-t. Ára: a két push
    között elbukó futás után az adat-repóban index nélküli állapot-commitok maradnak (a
    webes index addig nem mutatja őket). Az elbukó futásban az `Index-integritás` lépés
    nem fut le (a hibás lépés után a job többi lépése kimarad, `if:` nincs rajta); a
    következő sikeres futásé jelez, ha a HEAD-blob addig sem igazodott. A következő
    futás, amelyben a jogszabály esedékes, újként látja őket: egyetlen állapotnál a
    változatlan szöveg nem ad új commitot, és az index a már pusholt commitokból épül;
    több mai állapotnál a régebbi szövege újra commitolódik a HEAD fölé, majd a legújabb
    utána, a felvételi naplóba pedig ismét bekerülnek.
  - **HEAD-helyreállítás.** Ha egy jogszabálynak ma csak a legutóbb ismert állapotánál
    RÉGEBBI állapota kerül be (a `health.ts` `regebbiAllapot()`-ja dönti el), a HEAD
    `szoveg.md`-je a régi szöveg lenne — így tört el az `1930-evi-xxxvii-torveny`, ahol
    egy 1930-as állapot a 2017-es után került commitra. A delta ezért a régi állapot
    után a legutóbbi ismert állapot szövegét a saját commitjából (`git show <sha>:…`)
    visszaírja és a saját dátumával újra commitolja („… (HEAD-helyreállítás)” üzenettel).
    Ha az indexben nincs `sha` az utolsó állapothoz, vagy az nem teljes hex
    commit-azonosító (`ERVENYES_SHA`, `index-ellenorzes-lib.ts`), a delta hibával leáll, még az első
    push előtt: semmi nem kerül az adat-repóba, kézi javítás kell (index-újraépítés).
  - **`index/kihagyottak.json` tisztítása.** A backfill kihagyási listájából a delta
    kiveszi az azóta bekerült jogszabályokat (`kihagyottak.ts`); csak akkor ír, ha
    változott, az index-commit része.
- `labjegyzet.ts` — a módosító jogszabályok rögzítése (2026-12). A delta minden újonnan
  felvett időállapotnál (`modositokSzamitasa()`, a terjedelem-őr után) a dátum szerint
  megelőző állapot njt-alapoldalát is beolvassa. A `getSnapshotHtml` a lemezen nem
  talált előzményre egy kérést indít, legfeljebb 15 másodperces határidővel. Az
  előzmények letöltésére futásonként összesen öt perc jut. A delta ellenőrzi az előzmény
  azonosítóját, megjelölését és hatálynapját, majd a két oldal lábjegyzeteinek
  különbségéből kiolvassa az újonnan megjelent módosító törvények megjelölését.
  - **Hol jelenik meg.** Az időállapot-bejegyzés opcionális `modositok: string[]` kulcsa
    a `meta.json`-ban, a jogszabály `allapotok.json`-jában és az `index/allapotok.json`-ban;
    a commit-üzenetben a `Forrás (njt):` rész után `Módosította:` blokk, jogszabályonként
    egy `- <név>: <megjelölés>, <megjelölés>` sorral. A commit tárgysora nem változik. Érték
    nélkül a kulcs és a blokk is hiányzik (nincs `null`, nincs üres tömb).
  - **Hiba nem buktat.** Előző állapot hiánya, üres eredmény vagy bármilyen hiba
    (letöltés, érvénytelen `verzio` az indexben) `console.warn`-t ad, és az időállapot
    `modositok` nélkül kerül be; új hibaág a deltában nincs.
  - **Az index-újraépítés megőrzi.** A lista minden újraépítése (`delta.ts` két helyen,
    `commit.ts` `indexEpites()`) az `allapotTetel()`-en megy át, amely a meglévő értéket
    átviszi; az index `sha`-ja továbbra sem kerül a `meta.json`-ba
    (`packages/pipeline/test/commit.test.ts`).
  - **Nincs visszatöltés.** A korábban felvett időállapotoknak nincs `modositok`
    értéke, és a backfill sem állítja elő. A `--folytat` kihagyja a már indexelt
    jogszabályokat. Ha egy részben felvett törvény még hiányzik az indexből, de a
    `meta.json` már tartalmaz módosítókat, előbb állítsd helyre az indexet. A backfill
    új időállapot írásakor az ilyen törvény korábbi listáját is `{datum, verzio}`
    alakban építi újra. A web a módosítók térképét évenként külön tárolja, az RSS
    közvetlenül az utolsó 50 változásból olvassa a módosítókat.
- `frissesseg.ts` — a napi futás az [NJT sitemapját](https://njt.jog.gov.hu/sitemap.xml)
  egyesíti az alaplistával és az adat-repóban már látott azonosítókkal. A sitemap
  nem teljes történeti lista. 2026-12-12-én 50 új törvény szerepelt benne, de
  1247 régi azonosító hiányzott. A csonka XML-t vagy 4000-nél kevesebb ismert
  törvényt tartalmazó listát a delta újrakéri. Tartós hibánál tovább ellenőrzi a
  már ismert törvényeket, és jelzi a hiányt. Az alaplista hibája leállítja a futást.
  - **Pótlás.** A szétcsúszás-őr 50-es keretéből a már figyelt törvények után
    megmaradó helyre kerülnek az újonnan felfedezett törvények, a legújabbaktól
    kezdve. Egy törvény összes esedékes állapota együtt kerül sorra. A maradék
    a következő futásban újra esedékes, lezárt törvénynél is. Ha egyetlen új
    törvény önmagában túllépi a keretet, kézi pótlás szükséges (lásd alább).
  - **Verziólista.** A váratlan üres vagy hibás választ a delta egyszer frissen
    újrakéri a crawler HTTP-újrapróbálkozásain felül. Csak az ismerten szöveg
    nélküli törvénynél elfogadott az üres lista vagy az üres objektum. Sikertelen
    lekérés miatt a réteg nem változik. Már egy tartós hiba is riasztást ad.
    A 21. sikertelen tételnél a delta mentés előtt leáll.
  - **Ellenőrzés.** Az adat-repó `index/frissesseg.json` fájlja az indexszel
    együtt frissül, változatlan joganyagnál is. A `nap` a budapesti ellenőrzési
    nap, az `esedekes` a lekérdezendő törvények száma. Nézd meg, hogy a várt
    futási nap szerepel-e benne. A `sitemapRendben` legyen igaz, a `sikertelen`,
    `potlando`, `anomaliak` és `eltunt` listák legyenek üresek. Ellenkező esetben
    hiányos a kép. Az Actions naplója és a nyitott riasztás jelzi a problémát.
    A riasztás címenként egyszer nyílik, a legfrissebb részleteket a JSON adja.
    A következő futás a felsorolt tételeket ismét ellenőrzi. Ha nincs friss
    jelentés, ellenőrizd a napi workflow állapotát és utolsó futását.
  - **Előrejelzés.** Az `elorejelzes` a már látott jövőbeli állapotokat adja
    documentId szerint. A `datum` a várt hatálynap, a `verzio` az NJT-verzió,
    az `elsoEszleles` a páros első megfigyelése a folyamatosan követett listán.
    Hibás lekérésnél a korábbi előrejelzés marad, a törvény a `sikertelen`
    listán is szerepel. A hatálynapon a friss NJT-válasz dönt. A két kérésből is
    hiányzó esedékes állapotot az `eltunt` jelzi (`documentId@nap`). A jelzés a
    megérkezésig fennmarad. Igazolt visszavonásnál az érintett tételt a
    forrás ellenőrzése után töröld az `eltunt` listából az adat-repóban. A többi
    érvényes állapot feldolgozása folytatódik. A jövőbeli állapot önmagában
    nem módosítja a hatályos szöveget, az időállapotindexet vagy a felvételi naplót.
    A web ezt a részt olvassa a hatálybalépési naptárhoz (`/hatalybalepes`,
    `/hatalybalepes.xml`, `GET /api/v1/hatalybalepes`; lásd Agent-felület → Előrejelzés
    a weben): a fájl alakjának változása a weboldalt is érinti.
  - **Utólagos felvétel.** A futás figyelmeztet a korábbi hatálynapú tételekre.
    A havi naplóban a `felveve` UTC-időpontja mutatja a bekerülést. A hatálynap
    és a felvétel különbségéből nem következik az NJT-közzététel időpontja.
    A [#83-as hibajegy](https://github.com/godavid/gitjog/issues/83#issuecomment-7656945415)
    tartalmazza a novemberi visszaellenőrzés parancsát és forrásait.
- `enumeralas.ts` — réteges enumerálás: melyik jogszabályt kell MA lekérdezni.
  Az eredeti 5586-os listát végigkérdezni naponta ~51 perc lenne (550 ms rate limit),
  ezért három réteg van (az adat-repo `index/enumeralas.json`-jában):
  `aktiv` (van hatályos vagy jövőbeli állapota) minden nap, `lezart` és
  `nincs-szoveg` heti körforgásban. A körforgás állapotmentes: a documentId
  hash-e dönti el, melyik napon esedékes — nincs "utoljára ellenőrizve" mező,
  és a napi terhelés egyenletes. A delta minden lekérdezésnél frissíti a réteget.
  Jelenlegi arány: 2043 aktív / 2296 lezárt / 1247 szöveg nélküli → ~2550 kérés
  és ~23 perc naponta az 5586 helyett.
  A térkép első feltöltése a lemez-cache-ből: `pnpm --filter @gitjog/pipeline
  enumeralas-init [-- --push]` (a backfill után; utána a delta tartja karban).
  Ha a fájl hiányzik vagy sérült, a delta a teljes végigjárásra esik vissza —
  lassabb, de nem hagy ki adatot.
- A §-szintű bontás NEM itt él: `@gitjog/szoveg` `szakaszokraBont()`
  (`packages/szoveg/src/szakaszok.ts`) — markdown → §-szintű szakaszok a keresőindexhez;
  a pipeline `kereso-index.ts`-e innen importál. A horgony-generálás az
  `apps/web/lib/md.ts` `mdRender()`-ével bit szerint egyezik (lásd a Keresés szakasz
  horgony-invariánsát).
- `kereso-index.ts` + `kereso-feltoltes.ts` — a keresőindex szinkronja és teljes
  újraépítése (lásd a Keresés szakaszt).
- `health.ts` — riasztás (Issue) + terjedelem-anomália-őr. A riasztás CÍM szerint
  dedupol: azonos című nyitott issue mellett nem nyit újat, más hibafajta viszont
  saját issue-t kap.
- `commit.ts` — dátumhelyes commit-stream (egy commit = egy hatálybalépési nap), itt
  dől el az adat-repo helye (`NYILT_ADAT_REPO_DIR`). A commit-dátumot a `datumEnv()`
  adja (1970 előtti nap → 1970-01-01; a valódi nap a commit-üzenetben). A SHA-térkép
  (`allapotShaTerkep()`, `shaTerkepParse()`) a commit-üzenet első sorának dátumát
  használja kulcsnak; a `jogszabalyok/<slug>/allapotok.json` útvonalát KIZÁRJA a `git
  log`-ból, és a dátum nélküli üzenetű commitot (Index frissítés, Index újraépítés,
  Enumerálás-térkép) kihagyja — nincs commit-dátum fallback. (2026-11 előtt 127
  index-hivatkozás mutatott Index-commitra, mert az aznapi Index-commit ugyanarra a napra
  esett, mint az állapot-commit.) `felvetel.ts` — a felvételi napló (lásd Agent-felület).
- Karbantartó eszközök (a `packages/pipeline` könyvtárból,
  `NYILT_ADAT_REPO_DIR=<az adat-repo-klón abszolút útja>`-val):
  - `pnpm index-ellenorzes` — az index-fájlok és a per-jogszabály fájlok összevetése,
    plusz a **HEAD-blob ellenőrzés** (`index-ellenorzes-lib.ts`): egyetlen csak olvasó
    `git cat-file --batch-check` folyamattal összeveti a HEAD `szoveg.md`-jét az index
    szerinti legutolsó időállapot commitjának blobjával. Csak olvas, hálózatra nem megy,
    titok nem kell (git kell). Eltérésnél 1-gyel lép ki, és megmondja, mi a javítás:
    index-eltérésnél az index újraépítése (lent), HEAD-blob eltérésnél NEM az — ott a
    legutolsó időállapotot kell a pipeline-on át újra commitolni (a delta
    HEAD-helyreállítása a jövőbeli eseteket magától kezeli). Élesben a napi delta
    `Index-integritás` lépése futtatja (`napi-delta.yml`, a delta után, titok nélkül).
  - `pnpm exec tsx src/index-ujraepites.ts` — a teljes index újraépítése a
    `meta.json`-okból és a git-történetből; ÍR és COMMITOL az adat-repóba (pusholni kézzel
    kell). Index-séma változás után ezt használd, ne kézi szerkesztést.
  - **Egyszeri adatjavítás (owner/orchestrator eljárás, a kódváltozás UTÁN):** az élő
    indexben lévő Index-commitra mutató SHA-k és az `1930-evi-xxxvii-torveny` HEAD-je
    (magyar-jog #9/14, #9/15). Lépések: (1) a delta szüneteltetése:
    `gh workflow disable napi-delta.yml -R godavid/magyar-jog`; (2) friss klón az
    adat-repóról (`fetch-depth` nélkül, teljes history); (3) `pnpm exec tsx
    src/index-ujraepites.ts` a javított `commit.ts`-szel, majd `pnpm index-ellenorzes`;
    (4) a HEAD-blob eltéréseket forward-fix-szel javítsd: a legutolsó időállapot
    szövegét a saját SHA-jából írd vissza és commitold a saját dátumával (ugyanaz, amit a
    delta HEAD-helyreállítása tesz), SOHA ne force-push-sal vagy history-átírással;
    (5) push, `gh workflow enable napi-delta.yml -R godavid/magyar-jog`.
  - `pnpm exec tsx src/torvenylista-generalas.ts <sitemap.xml> data-static/torvenyek.json`
    — a generátort csak a régi és az új URL-ek egyesített listáján futtasd.
    A friss sitemap önmagában korábbi törvényeket hagyna ki. A `torvenyek.json`-t
    kézzel ne szerkeszd. A napi felfedezéshez nem kell újragenerálni.
  - `src/osztaly-leltar.ts` (a kiemeltek aktuális snapshotjainak ismeretlen njt-osztályai)
    és `src/crawl-teszt.ts` (a Ptk./Btk./Mt. múltbeli állapotainak letöltése cache-be) —
    egyszeri felderítő eszközök, hálózatot használnak.
- A napi-delta.yml két példányban él: az élő az adat-repo `.github/workflows/`-ában,
  a forrás itt a `packages/pipeline/adatrepo/`-ban — módosításnál MINDKETTŐT frissítsd,
  egy körben. Ha az élőhöz a PR nem nyúlhat, a PR-ben írd le, hogy frissíteni kell. A
  `kapuk.yml` `napi-delta-masolat` jobja hetente (hétfő 05:23 UTC) és kézi indításra
  `cmp`-vel veti össze a kettőt; PR-en nem fut, tehát az eltérés legfeljebb egy hét
  múlva derül ki. A fejléc-komment szerint a futás egyetlen titka az opcionális
  `NYILT_DB_URL` (nélküle a keresőindex-szinkron kimarad), és a delta után az
  `Index-integritás` lépés futtatja az `index-ellenorzes`-t az `adat` checkouton.

## Ha törik a parser (njt-átdizájn)

Tünet: piros napi delta futás + `parser-riasztas` issue. Szerkezeti hibánál (cím-,
hatálydátum-eltérés, ismeretlen osztály, splicing) a delta SEMMIT nem commitol —
rossz adat nem kerülhet a repóba. A terjedelem-anomália ezzel szemben
JOGSZABÁLYONKÉNTI: az anomáliás állapotot (és a jogszabály aznapi további állapotait)
kihagyja, a korábbi mai állapotait és a többi jogszabályt normálisan commitolja és
indexeli, a végén külön issue-val riaszt, és a kihagyott állapotokat a következő
futások újra megpróbálják. (2026-08-26-tól kilenc napig
egyetlen módosító törvény duzzadása miatt 37 más törvény állapota sem került be —
ez volt a tanulság.)

1. Nézd meg a hibát az Actions logban (melyik jogszabály, melyik osztály/feltevés).
2. Lokálisan reprodukáld (a `packages/pipeline` könyvtárból):
   `pnpm exec tsx src/parse-proba.ts <documentId> <verzió> /tmp/ki.md`
3. Tipikus törések és javításuk:
   - **Új elem-osztály** (`Ismeretlen njt-osztályok` hiba): vedd fel a
     `parse.ts` `ISMERT_OSZTALYOK` halmazába ÉS a `normalize.ts` leképezésébe
     (heading / bekezdés / lista). Minta: nézd meg az osztály HTML-jét a cache-ben.
   - **Splicing-feltevés megdőlt** (renderelt elem border után): az njt megváltoztatta
     a lazy-load rendjét — a `parse.ts` összefésülő logikáját kell igazítani.
   - **Üres verziólista / 4xx**: URL-séma változott — a `crawl.ts` végpontjait
     kell újra felderíteni (böngésző devtools a njt.jog.gov.hu-n).
   - **Terjedelem-anomália** (`10212 → 3311 kar (32%) — nem commitolom`): NEM
     feltétlenül parser-törés. Előbb döntsd el, valós-e a rövidülés: kérd le az
     njt-ről az érintett verziót (`GET /jogszabaly/{id}.{verzió}`), és nézd meg,
     hogy (a) van-e benne `borderStart` (ha igen, lazy-blokk hiányzik → valódi
     parser-hiba), és (b) csökkent-e a `§` jelek száma. Ha a rövidülés valós — a
     módosító törvényeknél ez a normális életciklus —, a futás egyszer
     átengedhető, lokálisan, friss adat-repo-klónból (a workflow kézi indításának
     nincs ilyen paramétere):
     `NYILT_ADAT_REPO_DIR=<a klón abszolút útja> NYILT_DB_URL=<a jogtar_szinkron pooler-stringje> pnpm delta -- --anomalia-ok=<slug>`
     (vesszővel több is; alapból pushol az adat-repóba). `NYILT_DB_URL` nélkül ezek
     keresőindexe kimarad, és a későbbi futások sem pótolják (azok csak a saját
     változásaikat szinkronizálják) — akkor utána:
     `NYILT_DB_URL=... NYILT_ADAT_REPO_DIR=<klón> pnpm --filter @gitjog/pipeline kereso-feltoltes -- --slugok=<slug>`.
     A „…módosításáról" végű című törvényeket az őr 2026-08-15 óta magától
     engedékenyebben kezeli (`modositoTorveny()` a `health.ts`-ben): náluk csak az
     5% alatti maradék számít anomáliának, a duzzadás NEM. A módosító törvény
     szakaszai ugyanis a hatálybalépésük napján megjelennek a konszolidált
     szövegben, másnap beépülve kiürülnek — a 2026. évi XVIII. például
     16 590 → 111 538 → 17 225 karakter volt három egymást követő napon, és a régi
     2× felső küszöb ezen akadt el.
     2026-09-30 óta ugyanez a kivétel jár akkor is, ha a változást egy beágyazott
     módosító blokk magyarázza (`modositoBlokkValtozas()`): a „…szövegrész helyébe
     … lép” fordulatok száma a hosszal egy irányba ugrik (≥ 20 db, és ≥ 1 db /
     1000 kar változás). Így a nem „…módosításáról” című, de más törvényeket
     módosító fejezetet tartalmazó törvényeket is átengedi — a 2026. évi XXXIV.
     79 748 → 233 444 → 94 755 kar volt (0 → 718 → 1 „helyébe”), és 2026-09-27-én
     emiatt kellett kézi futás.
     A „törvénymódosításokról” címvég is módosító törvényt jelöl (2026. évi XXXVII.).
     A [2026. évi LXI. törvény második időállapotánál](https://njt.jog.gov.hu/jogszabaly/2026-61-00-00.2)
     a 2–16. lábjegyzet igazolja az 1–11. § és a négy melléklet kiürülését. A
     47 929 → 1087 karakteres rövidülést csak az ellenőrzött, 2026-10-23-i Markdown
     pontos SHA-256-egyezésekor fogadja el (`igazoltRovidules`). Minden más szövegre
     az eredeti őr érvényes.
   - **„Gyanúsan sok (…) régi vagy előzmény nélküli új állapot — config/repo
     szétcsúszás? Nem commitolok.”** (`szetcsuszasGyanu()` a `health.ts`-ben, küszöb:
     `MAX_GYANUS_UJ` = 50 a `delta.ts`-ben): gyanús az az új állapot, amelynek
     jogszabályához még nincs ismert állapot (a lista bővült backfill nélkül), vagy amely
     30 napnál (`FRISS_NAPOK`) régebben lépett hatályba (sérült/hiányos index). A friss,
     előzménnyel bíró tömeges hatálybalépés (negyedévente; 2026-10-01: ~210 törvény) NEM
     számít. Az `--anomalia-ok` itt nem segít, az őrt ne lazítsd. Teendő: új
     jogszabályoknál ellenőrizd, hogy mind szerepelnek-e az alaplistában, szükség
     esetén generáld újra az egyesített listából, majd `pnpm backfill -- --folytat`.
     Gyanús indexnél
     `NYILT_ADAT_REPO_DIR=<klón> pnpm --filter @gitjog/pipeline index-ellenorzes`.
     <!-- INFERRED: verify -->
   - **„N verziólista-kérés hiúsult meg M-ből — njt-kimaradás vagy blokkolás? Nem
     commitolok.”** (`MAX_HALOZATI_HIBA` = 20 a `frissesseg.ts`-ben): njt-oldali gond; a futás
     semmit nem commitol, a következő újrapróbál. Ha tartós: host, User-Agent és végpontok
     a `crawl.ts`-ben (lásd fent).
   - **Nincs napi futás, és issue sincs:** a workflow lehet letiltva (hosszú backfill
     idejére szokás). Ellenőrzés:
     `gh api repos/godavid/magyar-jog/actions/workflows --jq '.workflows[] | {name, state}'`;
     `disabled_manually` esetén `gh workflow enable napi-delta.yml -R godavid/magyar-jog`.
4. Tesztek, csomagonként (a `Teszt` workflow a PR-en `pnpm -r test`-et futtat, lásd a
   CI-szakaszt; lokálisan a változott csomagét futtasd):
   `pnpm --filter @gitjog/pipeline test` (parser, normalizáló, őrök), a szövegmodulé
   `pnpm --filter @gitjog/szoveg test`; egy fájl:
   `pnpm --filter @gitjog/pipeline exec vitest run test/normalize.test.ts`. A
   `test/normalize.test.ts` mini fixture-je és a négy golden hash minden futásban
   ellenőrzi a byte-azonos kimenetet: a golden bemenetek a
   `test/fixtures/golden/` gzip-elt njt-snapshotjai (hiányzó fájl = piros teszt).
   Ha a normalizálás SZÁNDÉKOSAN változott, írd át a golden hasheket a teszt
   hibakimenetében kapott értékekre a `packages/pipeline/test/normalize.test.ts`-ben.
   Vigyázz: a golden-változás azt jelenti, hogy a teljes history diffje "ugrik" egyet
   a következő delta-commitnál — kerüld, ha csak lehet.
5. Kézi delta-futtatás ellenőrzésre, majd az issue lezárása.

## Skálázás a törvényekre — KÉSZ (2026-08-01)

A teljes törvényállomány betöltve: **4332 jogszabály, 5404 commit** az adat-repóban,
1254 tétel kihagyva (nincs konszolidált szöveg az njt-n). A lista a sitemapból
generálódik (`torvenylista-generalas.ts` → `data-static/torvenyek.json`, 5585 tétel).

- A backfill folytatható: `pnpm backfill -- --folytat` (meglévő adat-repo-klónban;
  indításkor `git checkout -- .` + `git clean -fdq` fut a klónban — MINDEN commitolatlan
  változást eldob —, a már commitolt (jogszabály, dátum) párokat parse nélkül átugorja,
  500 commitonként és a végén pushol).
- A napi delta ehhez a mérethez a réteges enumerálással igazodik (lásd fentebb).

Ami még hátravan: rendeletek, határozatok (a lista jelenleg csak törvény).

## Keresés (Neon Postgres FTS)

A weboldal keresője a `nyilt-jogtar` Neon-projekt Postgres FTS-ét használja
(Postgres 18, aws-eu-central-1, a Vercel-Marketplace-integrációval a Vercel `remeny-farm`
csapatában; a projekt azonosítója `delicate-bar-69754179`, az endpoint 0,25–1 CU között
skáláz, 300 s tétlenség után alvó módba kerül, ezért az első kérés hidegindítású). A web
`postgres` (postgres.js) klienssel, közvetlenül SQL-lel hívja a `kereses()` és a
`kereses_api()` függvényt (`apps/web/lib/kereso.ts`). 2026-11-19-ig a keresés a Supabase-projekten
futott (PostgREST, `anon` kulcs); az a projekt visszaállási tartaléknak megmaradt,
lásd „Költözés a Neonra". A korábbi
memóriabeli MiniSearch-index ~200 törvényig bírta, ezért volt a keresés a
kiemeltekre szűkítve; ez megszűnt.

- **Séma és lekérdezés:** `packages/pipeline/supabase/` — `01-sema.sql` (táblák, GIN
  index, RLS), `02-kereses.sql` (`kereses()`), `03-szinkron-szerep.sql`
  (`jogtar_szinkron` szerep + írási policyk), `04-api-kereses.sql` (`kereses_api()`),
  `05-kereses-gyors.sql` (a `kereses()` és a `kereses_api()` ÉLŐ, gyors változata:
  felülírja a 02-t és a 04-et), `06-anon-idokorlat.sql` (csak a Supabase `anon` szerepé),
  `07-neon-szerepek.sql` (a Neon szerepei: a web csak olvasó `gitjog_olvaso` szerepe és a
  `jogtar_szinkron` jogosultságai; a Neonon nincs `anon`, ezért a 05 `grant ... to anon`
  sorai ott nem futnak). A keresőfüggvényeket sorrendben kell alkalmazni (02, 04, 05): a 02
  vagy a 04 önálló újrafuttatása visszahozza a lassú kiemelést, és a webes kereső
  500-zal esik el. Függvényt a 05-ben (vagy egy új, magasabb sorszámú fájlban) módosíts.
  Ezek nem migrációk: a commit önmagában semmit nem változtat a prod DB-n, kézzel kell
  alkalmazni, a tulajdonos (Neonon `neondb_owner`) stringjével (a `NYILT_DB_URL` a
  `jogtar_szinkron` szerepé, annak nincs joga a sémához):
  Neonon a közvetlen `neondb_owner` kapcsolati címet használd, a Supabase tartalékon a tulajdonos pooler-címét.
  `psql "<tulajdonosi kapcsolati cím>" -v ON_ERROR_STOP=1 -f <fájl>` (`ON_ERROR_STOP`
  nélkül a psql hibánál is 0-val lép ki). A Supabase tartalékon a 03-hoz `-v szinkron_jelszo="'...'"` is kell —
  új jelszóval újrafuttatva a `NYILT_DB_URL` secretet is cserélni kell (lásd Titkok).
- **Magyar szótövezés:** `to_tsvector('hungarian', …)` — ettől talál a
  „szerződést" a „szerződés" szóra. A generált oszlop csak a KÉTARGUMENTUMOS
  alakot fogadja el (az egyargumentumos nem immutable).
- **Az index származtatott adat.** Bármikor eldobható és újraépíthető: a Neonon futtasd a 01, 02, 04, 05, majd a 07 SQL-fájlt. A 07
  a 03 helyett állítja be a szerepeket, és az olvasó és a szinkronizáló szerep jelszavát
  is kéri (a paramétereket lásd a `07-neon-szerepek.sql` elején). A Supabase tartalékon
  a 01–06 fájlokat futtasd sorrendben. A 06 az `anon` szerep időkorlátját állítja be
  (lásd Agent-felület → SQL). Ezután mindkét esetben:
  `NYILT_DB_URL=... NYILT_ADAT_REPO_DIR=<az adat-repo-klón abszolút útja> pnpm --filter @gitjog/pipeline kereso-feltoltes`
  (~4332 jogszabály, teljes újraépítés kb. háromnegyed óra Frankfurtba; célzott pótlás:
  `-- --slugok=<slug>,<slug>`). `NYILT_ADAT_REPO_DIR` nélkül a
  `<repo-gyökér>/data/repo`-t olvassa (az `index/jogszabalyok.json`-t és az
  `index/enumeralas.json`-t).
- **Napi szinkron:** a delta a push után frissíti a változott jogszabályokat.
  KÜLÖN hibaágon: ha a szinkron elhasal, riasztó issue-t nyit, de a delta
  kilépési kódját nem rontja el — az adat-repo integritása előbbre való.
- **Kiemelés-invariáns:** a `kereses()` a találatot vezérlőkarakterekkel jelöli
  (STX/ETX), nem HTML-lel, mert a `ts_headline` nem escape-eli a bemenetét. A
  `<mark>` elemet a React építi. Ezt ne írd vissza nyers HTML-re.
- **Heading nélküli törzs:** 1924 törvény szövegében (ebből 1025 hatályos) nincs
  egyetlen `##`–`####` heading sem — a teljes tartalom heading nélküli törzs
  (jellemzően kihirdető és nemzetközi szerződést becikkelyező törvények). Ezeket
  a bontó 2500 karakteres darabokra vágja bekezdéshatáron, üres `cim` és
  `horgony` mezővel (a találat a jogszabály nevét mutatja, és az oldal tetejére
  linkel). Darabolni KELL: egy 443 KB-os szakasz a hossznormalizált relevanciát
  és a `ts_headline` kiemelést is elrontaná. A headinges szakaszokat viszont nem
  daraboljuk, hogy a mélylink egy §-ra mutasson.
- **Horgony-invariáns:** a `packages/szoveg/src/szakaszok.ts` `szakaszokraBont()`-ja
  ugyanazt a horgony-id-t adja, mint az `apps/web/lib/md.ts` `mdRender()`-e (az
  ismétlődő címek `-2`, `-3` utótagjával együtt). A `horgonyId()` közös
  (`@gitjog/szoveg`), az ütközésfeloldás viszont két helyen él, ezért a
  `packages/szoveg/test/szakaszok.test.ts` mindkettőt futtatja és összeveti — ha ez
  elromlik, a találatok mélylinkje rossz §-ra visz. A tesztet ne töröld.

## Költözés a Neonra (2026-11-19)

A keresőindex Supabase-ről (`altrtxymjufyjdfdlgpj`, eu-central-1) Neonra költözött
(`delicate-bar-69754179`, a Vercel Marketplace-en át létrehozva). Az adat származtatott: a
költözés `pg_dump -Fc -n public` + `pg_restore --no-owner --no-acl` volt, utána a
`07-neon-szerepek.sql`. Ellenőrzés: a két tábla sorszáma (`jogszabaly` 4333, `szakasz`
71679) és hat keresés (`kereses`, `kereses_api`, `mind` igen/nem) teljes eredményének
md5-je egyezett a két adatbázison. A régi Supabase-projekt érintetlen: a visszaállás
tartaléka, az owner később törli.

Visszaállás (ha a Neon hibázik):

1. Vercel: `vercel rollback` (vagy a korábbi production deploy promótálása) — a régi
   deploy a `SUPABASE_URL` és `SUPABASE_ANON_KEY` env-ekkel fut, amelyek megmaradtak.
2. Az adat-repo `NYILT_DB_URL` secretjét a Supabase session pooler stringjére
   visszaállítani (`jogtar_szinkron` szerep; ismeretlen jelszónál a `03-szinkron-szerep.sql`
   új jelszóval, a Supabase superuser stringjével).
3. A Neonra költözés óta lefutott deltákat a Supabase nem látta: pótlás
   `kereso-feltoltes`-sel (lásd „Az index származtatott adat").

## Titkok

Az adat-repóban egy GitHub secret van: **`NYILT_DB_URL`** — a Neon direkt
(unpooled) connection stringje a keresőindex-szinkronhoz (a Neon hostja IPv4-en is
elérhető, a GitHub-runnerek is eltalálják). A napi delta ezen kívül a beépített
`GITHUB_TOKEN`-nel fut (contents+issues write).

A secret NEM a tulajdonos (superuser) stringje, hanem a **`jogtar_szinkron`**
szerepé (`03-szinkron-szerep.sql`), amely kizárólag a `jogszabaly` és `szakasz`
táblára írhat — sémát módosítani, más adathoz nyúlni nem tud. Ez azért fontos,
mert a titok jelen van a környezetben, amikor a CI-ben harmadik féltől származó
npm-csomagok kódja fut: egy kiszivárgás így a keresőindexre korlátozódik, ami
amúgy is bármikor újraépíthető. Jelszócserénél futtasd újra a 03-as SQL-t új
jelszóval, és frissítsd a secretet.

A Vercel oldalon `KERESO_DB_URL` él (Production): a Neon `gitjog_olvaso` szerepének
POOLED connection stringje (`-pooler` host, `?sslmode=verify-full` végű: a web ellenőrzi a szerver TLS-tanúsítványát; a `channel_binding` paramétert a postgres.js nem érti, ne tedd bele). A web csak OLVAS: a szerep a két táblán
csak `select`-et és a két keresőfüggvényen `execute`-ot kap, 8 s `statement_timeout`-tal.
A string szándékosan nem `NEXT_PUBLIC_` előtagú — a keresés szerver oldalon fut, így
semmi nem kerül belőle a kliens bundle-be. (A korábbi `SUPABASE_URL` és
`SUPABASE_ANON_KEY` a visszaállás idejére a Vercelben megmarad, a kód már nem olvassa.)
A `NYILT_DB_URL` a Neon `jogtar_szinkron` szerepének DIREKT (nem pooled) stringje.

A Vercel oldalon él még a `GITHUB_WEBHOOK_SECRET` (Production): az adat-repo
push-webhookjának HMAC-titka (`/api/revalidate`). Ugyanez a titok a
`godavid/magyar-jog` repo webhook-beállításában; cserénél mindkét helyen.

A prod deploy **csak a `.github/workflows/release-production.yml`-ből** megy (2026-10-06
óta; helyi gépről a prod deploy tiltott): a main-re érkező, webet érintő push
automatikusan deployol, kézzel `gh workflow run release-production.yml`. Szünet:
`DEPLOY_HOLD=true` repo-változó — `gh variable set DEPLOY_HOLD --body true -R godavid/gitjog`;
folytatás: `gh variable set DEPLOY_HOLD --body false -R godavid/gitjog`, majd
`gh workflow run release-production.yml -R godavid/gitjog` (így megy ki a függőben lévő
main). Claude-ban ugyanez a `/deploy hold|resume` (globális skill, nem ennek a repónak
a része). A workflow-hoz kell a `VERCEL_TOKEN` repo-secret — a `gitjog` projektre
szűkített Vercel-token; a Vercel CLI nem tud ilyet
kiadni (403), a dashboardon kell létrehozni. Git-integráció nincs: a Vercel
GitHub-appja csak a Remeny-Farm orgot látja, a `godavid` fiókot nem.

**Deploy utáni smoke (2026-11-25).** A `release` job után külön `smoke` job fut, titok
nélkül (a `VERCEL_TOKEN` a `release` job env-je), GitHub-hosted runneren. Playwright
nézi a `.monitoring/smoke.json` oldalait (`/`, `/agenteknek`, `/api/v1/openapi.json`)
mobil és asztali nézetben; a beépített prod-guard minden nem GET/HEAD kérést és az
analitikát megszakítja. Piros smoke: a release-futás piros, és a `post-deploy smoke:
godavid/gitjog` issue nyílik (`prod-incident`, `sev:high`, `routine`, `triaged`) vagy
kommentet kap; a következő zöld smoke lezárja. Kikapcsolás: `MONITORING_SMOKE=off`
repo-változó.

**Monitoring-sablon.** A `Remeny-Farm/ci-workflows` (v1.2.3) belső repó, a publikus gitjog
nem hívhatja, ezért vendorolt másolat van: `.github/actions/smoke`, `web-quality`,
`security-baseline`, és a `post-deploy-smoke.yml`, `red-issue.yml` workflow. A
vendorolt fájlok első két sora a kiadott fejléc (`ci-workflows template <név> v1.2.3
sha256:…` és `Vendored from …@<sha>`), az actionök többi fájlja a `vendored.sha256`-ban.
Kézzel nem szerkeszthetők; a `kapuk` workflow `vendor-sync check`-je ezt őrzi. Frissítés
egy ci-workflows kiadásról, annak tiszta checkoutjából:
`python3 .github/scripts/vendor-sync copy --from <checkout> --to .`, majd a
`.github/scripts/vendor-sync` is a kiadásból. **Dependabot-PR a vendorolt workflow-n:**
a `.github/dependabot.yml` egy csoportban lépteti az actionöket, ezért egy bump a vendorolt
`post-deploy-smoke.yml` külső pinjét (`actions/checkout`) is szerkesztheti, és a `kapuk`
workflow `vendor-sync` jobja pirosra vált (`edited after the copy`). A `red-issue.yml`-ban
ma nincs külső `uses:`, de ugyanez érvényes rá, ha egy kiadás pinelt actiont hoz. Ilyenkor a
vendorolt fájl hunkját ki kell venni a PR-ből (vagy a PR-t le kell zárni), a többi workflow
bumpja mehet; a vendorolt fájl frissítése a következő ci-workflows kiadásból másolással jön.
A sablonmásolatok (`monitoring-proof.yml`,
`.monitoring/*`) a kiadott fejlécet tartják, újraszámolt hash nélkül. A smoke-action
infrastruktúra-hibája (setup-node, `npm ci`, Chromium) `result=tool-error`: zöld lépés
figyelmeztetéssel, incidens-issue nélkül. További
workflow-k: `security-baseline.yml` (actionlint + zizmor, csak új találat buktat; kivétel
indoklással a `.monitoring/security-baseline-allow.yml`-ben), `web-quality.yml` (a11y és
vizuális snapshot helyi buildre, `.monitoring/quality.json`; kikapcsolás
`MONITORING_A11Y=off`, `MONITORING_VISUAL=off`), `monitoring-proof.yml` (kontrollált hiba
`workflow_dispatch`-csel, a `https://monitoring-proof.invalid` címre; a `base-url`-be soha nem
kerül titok, mert a futás oldala a dispatch-bemeneteket mutatja). Egyik sem kötelező
check. A vizuális baseline-t (`.monitoring/visual/`) csak a tulajdonos OK-ja után
másolja be a `scripts/promote-actuals`; `--update-snapshots` soha. A bizonyítékok:
`.monitoring/evidence/`.

## Biztonsági scan (2026-09-25)

A repo publikus, és a napi delta a gitjog **main** ágát futtatja írási joggal az
adat-repóban — ami a main-re kerül, az ott kódként fut. Ezért a main védett:

- **Ruleset (`main`):** csak PR-en át (squash), kötelező a `biztonsag`, a `teszt`
  és a `kapuk` check és a CodeQL (high vagy súlyosabb riasztás blokkol), force-push és törlés
  tiltva. A repo-admin megkerülheti — ez vészhelyzetre van, nem napi útnak;
  a közvetlen push után a scan ugyanúgy lefut, és pirosat mutat, ha gond van.
- **`.github/workflows/biztonsag.yml`:** gitleaks a teljes előzményen,
  `pnpm audit --audit-level=high`, PR-en dependency review, zizmor a
  workflow-kra (a `packages/pipeline/adatrepo/napi-delta.yml` forrásra is).
  Hetente ütemezve is fut, hogy az új CVE-k a változatlan kódra is kiderüljenek.
- **GitHub-oldalon:** CodeQL default setup, Dependabot-riasztás és biztonsági
  frissítés-PR-ek, secret scanning + push protection, a `GITHUB_TOKEN`
  alapból csak olvas, külsős fork-PR workflow-ja csak jóváhagyással indul.

Hamis riasztásnál: gitleaks → `.gitleaks.toml` a repo gyökerében (ma még nincs
ilyen fájl). A gitleaks (a `biztonsag.yml` `--config` nélkül hívja) ezt magától
betölti, és `[extend]` alatt `useDefault = true` nélkül a beépített szabálykészlet
HELYETT csak a fájl saját szabályaival fut — a titokkeresés csendben kikapcsolna. Ezért
mindig: `[extend]` / `useDefault = true`, alatta `[[allowlists]]` a konkrét commit
(`commits = [...]`) vagy útvonal (`paths = [...]`), soha nem egész szabály; zizmor → sor
végi `# zizmor: ignore[<audit>]` indoklással; `pnpm audit` → előbb
`overrides` a `pnpm-workspace.yaml`-ban a javított verzióra, csak ha nincs a
függőségi fával kompatibilis javítás, akkor `audit.ignore` a `pnpm-workspace.yaml`-ban (pnpm 12; a régi
`auditConfig.ignoreGhsas` elavult) a GHSA-azonosítóval, indokkal és
újraellenőrzési dátummal. Gate-változás: a tulajdonos döntése kell hozzá.

A `napi-delta.yml` actionjei SHA-ra pinneltek; **módosításkor az adat-repo élő
példányát is frissíteni kell** (lásd a pipeline-szakaszt).

## CI: Teszt és Kapuk (2026-11-07)

A `biztonsag` check csak a biztonsági scant bizonyítja. A kódhelyességet és az
AGENTS.md prózában őrzött szabályait két további workflow adja; egyiknek sem kell
titok, mindkettő `pull_request` (nem `pull_request_target`) és `push` a main-re.

- **`.github/workflows/teszt.yml`** (`Teszt`): `pnpm install --frozen-lockfile`, `pnpm -r
  test` (szoveg és pipeline vitest, web `node --test`; a 4 golden-hash teszt a
  checkinelt snapshotokból fut), `tsc` a pipeline-ra (`--noEmit`) és a szoveg-re, külön
  jobban a web `next build` (a régi Supabase env ártalmatlan helykitöltő, a build nem
  használja; a `KERESO_DB_URL` build közben nem kell, a kapcsolat lusta). A pipeline
  tesztjei közt fut a `diffnezet-szerver.test.ts` kapu: a `DiffNezet` nem `"use client"`
  modul, és az importjai közül a kapu a `@/` vagy relatív, saját
  importokat tranzitívan nézi (egyik sem lehet kliensmodul), a csomag-importokat
  nem. Összesítő check: `teszt`. 2026-11-09 óta a
  ruleset (23985520) ezt a checket is követeli,
  a `kapuk`-tal együtt.
- **`.github/workflows/kapuk.yml`** (`Kapuk`): `import-hatar` (a web és a szoveg nem
  importál a pipeline-ból; a szoveg nem importál `next`, `react`, `postgres`,
  `cheerio`, `@supabase/`, `node:` modult; `packages/*/src` nem importál az `apps/` alól;
  a szoveg tesztje az `apps/web` alól csak a `lib/md.js`-t; nincs `NEXT_PUBLIC_SUPABASE`),
  `marka` (a régi márkanév szava a fában és a PR címében; kivétel az AGENTS.md, a
  PRODUCT.md, ez a fájl, a `docs/superpowers/`, a `next.config.ts`, a `03-szinkron-szerep.sql`,
  a lockfile, maga a `kapuk.yml` és a megtartott azonosítók; a commit-üzenetet nem nézi,
  csak a squash-commit címét adó PR-címet), `kiemeles` (az SQL-ekben nincs HTML a
  `ts_headline` kiemelésében; `dangerouslySetInnerHTML` csak a felsorolt fájlokban, a
  keresésben soha), hetente és kézi indításra `napi-delta-masolat` (`cmp` az élő
  példánnyal). Összesítő check: `kapuk`. Új őrszabály ide kerül, nem prózába. Az `any`
  tilalmát a `teszt` check őrzi (`packages/pipeline/test/nincs-any.test.ts`), mert
  a TypeScript elemzője kell hozzá.
- **pnpm 12** minden pnpm-et használó workflow-ban (`teszt.yml`, `biztonsag.yml`,
  `release-production.yml`, a `napi-delta.yml` mindkét példánya; a `kapuk.yml` nem telepít
  pnpm-et): a `pnpm/action-setup` lépés `version: 12`-t kap; a gyökér `package.json`-ban szándékosan nincs
  `packageManager` mező, mert az lockfile-változást kényszerítene, és az action a kettő
  együttes megadására hibát ad.

## Agent-felület: REST API + MCP-szerver (2026-09-16)

Spec: `docs/superpowers/specs/2026-09-16-agent-felulet-design.md`. Hat read-only
művelet, kulcs nélkül, ugyanabban a Next appban (az első négy 2026-09-16 óta, a
`szakasz-tortenet` és a `hatalybalepes` 2026-12 óta):

| művelet | REST | mire |
|---|---|---|
| `kereses` | `GET /api/v1/kereses?q=` | hivatkozás-feloldás (index) vagy FTS (`kereses_api` SQL), a § teljes szövegével |
| `szakasz` | `GET /api/v1/szakasz?slug=&paragrafus=&datum=` | egy § egy időállapotban; § nélkül meta + időállapotok + tartalomjegyzék |
| `valtozasok` | `GET /api/v1/valtozasok?felveve_utan=&q=` | mi változott — veszteségmentes keyset-cursorral (napló-ág, legrégebbi elöl) vagy since/slugs szűrővel (hatálybalépés-ág, legújabb elöl; az until ezek mellé szűkít; felveve_utan, since vagy slugs nélkül 400), érintett §-okkal |
| `diff` | `GET /api/v1/diff?slug=&tol=&ig=` | két időállapot §-szintű diffje |
| `szakasz-tortenet` (MCP-tool: `szakasz_tortenet`) | `GET /api/v1/szakasz-tortenet?slug=&horgony=&paragrafus=&elott=` | egy § minden változása időállapotról időállapotra, legfrissebb elöl (a `horgony` vagy a `paragrafus` kötelező); egy hívás alapból 12, legfeljebb 24 időállapotot vizsgál (plusz egy korábbi összevetési alapot), a régebbiekhez a válasz `kovetkezo_elott` értéke megy `elott`-ként; oldala: `/jogszabaly/<slug>/szakasz`, `/jogszabaly/<slug>/szakasz/<horgony>` és `/jogszabaly/<slug>/szakasz/<horgony>/elott/<datum>` |
| `hatalybalepes` | `GET /api/v1/hatalybalepes?since=&until=&slugs=` | a kihirdetett, de még nem hatályos időállapotok naptára az adat-repó `index/frissesseg.json` előrejelzéséből (alap 50, legfeljebb 200 tétel); oldala: `/hatalybalepes`, RSS: `/hatalybalepes.xml` |

- **`modositok`:** a `valtozasok` tételei és a `diff` válasza `modositok: string[] | null`
  mezőben, a `szakasz` időállapot-listája és a `szakasz-tortenet` lépései opcionális
  `modositok` mezőben adják a változást okozó jogszabályok megjelölését. A forrás az
  időállapot-bejegyzés `modositok` kulcsa (lásd A pipeline → `labjegyzet.ts`); a kulcs
  nélküli (korábban felvett) időállapotnál `null` vagy hiányzik. A lista a teljes
  törvényre vonatkozik, az egyes §-okhoz nem rendeli hozzá a módosító törvényeket.
- **A § történetének lapozása.** A `kovetkezo_elott` mellett a visszaadott `horgony`
  azonosítja a szakaszt. Ha a § külön címsor nélkül áll, a `paragrafus` mezőt kell
  használni helyette, mert egy alcím alatt több § is lehet. Ha a § a lap időállapotaiban
  nem szerepel, de a legutolsó szövegben igen, a lap üres, és a `kovetkezo_elott` tovább
  lapoz (így érhető el a kikerült, majd ismét megjelent § korábbi története). A lapozás
  ilyenkor az első időállapotig üres lapokat is adhat.
- **Sémák és korlátok:** minden művelet paraméter-sémája a `lib/api/semak.ts`-ben él
  (`MCP.szakasz_tortenet`, `REST.hatalybalepes` stb., a leírások a `LEIRAS`-ban), a
  darabszám-korlátok a `lib/api/kozos.ts` `KORLAT`-jában. A § történetének oldala az
  útvonal-paramétereit is a `REST.szakasz_tortenet` sémájával ellenőrzi.
- **Hivatkozás-linkek:** a jogszabály-oldal (`app/jogszabaly/[slug]/page.tsx`) az
  `mdRender()`-nek feloldót ad (`hivatkozasFeloldo()`, `lib/hivatkozas-feloldas.ts`), amely
  renderenként egyszer épül a jogszabálylistából és a szöveg saját §-horgonyaiból. A
  szövegbeli hivatkozás így link: csupasz § a saját horgonyra, megjelölés vagy rövidítés a
  másik jogszabály oldalára. Feloldatlan hivatkozásból nem lesz link. A href-et az
  `md.ts` maga ellenőrzi (`[a-z0-9-]`), ezt a `packages/szoveg/test/md-xss.test.ts` őrzi.
- **Előrejelzés a weben:** a web az adat-repó `index/frissesseg.json` fájljának
  `elorejelzes` részét olvassa (`apps/web/lib/frissesseg.ts`: 6 órás `revalidate`, az
  `adat-repo` címkével; 404-nél üres naptár, más HTTP-hibánál kivétel; az érvénytelen
  tétel kimarad). Az előrejelzés ideiglenes, ezért soha nem megy át a `valtozasok` naplóján
  vagy cursorán. A forrás egyes tételeknél 3000. évi dátumot ad (2026-12-12-én 396
  előrejelzett tételből 161, 3000-01-01 és 3000-01-04 között). A web ezt még meg nem
  határozott hatálybalépésnek értelmezi (`hatarozatlan()`, `lib/hatalybalepes.ts`): az
  oldalon külön szakaszban áll, az RSS-ből kimarad, az API a dátumot változatlanul adja.
  Az értelmezés nincs az njt-vel egyeztetve, ezért a nyilvános szöveg (oldal, API, MCP,
  `llms.txt`) a GitJog értelmezéseként mondja ki, nem az njt közléseként.

- **Rétegek:** `packages/szoveg` (megosztott: §-darabolás, horgony, hivatkozás-parser,
  §-diff — a pipeline és a web is innen importál; az `mdRender()` horgony-ütközésfeloldása
  külön él, ezért a bit-egyezés teszt maradt: `packages/szoveg/test/szakaszok.test.ts`),
  `apps/web/lib/api/*` (szolgáltatásréteg, JSON), `app/api/v1/*`
  (REST, zod-validálás, `Cache-Control: s-maxage`), `app/api/mcp/route.ts` (`mcp-handler`
  2.x, stateless streamable HTTP; a hat tool + ChatGPT `search`/`fetch` alias),
  `app/api/v1/openapi.json`.
- **Felvételi napló:** a delta minden futás végén `index/felvetel/ÉÉÉÉ-HH.jsonl`-be írja a
  bekerült állapotokat (`felveve, slug, datum, sha`). Ebből lapoz a `valtozasok`
  napló-ága — a commit-dátum a hatálybalépés, NEM a bekerülés ideje, ezért kell külön
  napló. Backfill nem ír naplót. A napló
  2026-09-től létezik (`NAPLO_KEZDET`, `kurzor.ts`): cursorral a végpont MINDIG a
  napló-ágon marad (#37, #39), a cursor hónapjától (legkorábban 2026-09-től) a
  jelenlegi UTC-hónapig olvassa a havi fájlokat. A még hiányzó havi fájl (pl. a hó első
  napján, a napi delta előtt) üres hónap, nem hatálybalépés-ág: üres lapon a bemeneti
  cursor jön vissza, `kovetkezo_felveve_utan` cursorral soha nem `null`. A
  hatálybalépés-ág (`mod: "hatalybalepes"`, legújabb elöl, `kovetkezo_felveve_utan: null`)
  csak cursor nélkül fut; szűrője a `since` vagy a `slugs` (legalább az egyik kötelező,
  különben 400), a `q` ezen felül még szűr.
- **A `valtozasok` cursora** (`apps/web/lib/api/kurzor.ts`, #26, 2026-11-07 óta
  veszteségmentes): keyset `(felveve, slug, datum)` szerint növekvően, a lap a cursor
  utáni legrégebbi N sor, a `kovetkezo_felveve_utan` a lap UTOLSÓ sorának hármasa
  `<felveve ISO másodpercre>_<slug>_<datum>` alakban (pl.
  `2026-10-06T17:43:08Z_2013-evi-v-torveny-ptk_2026-10-01`). A kliensnek átlátszatlan
  szöveg: változtatás nélkül adja vissza. Üres lapon a bemeneti cursor jön vissza
  változatlanul. Első cursorként a puszta ISO-időbélyeg (vagy puszta dátum = UTC éjfél)
  továbbra is érvényes: „szigorúan ez után a `felveve` után”. Rossz alak → 400. A régi
  cursor (a lap legnagyobb `felveve`-je, szigorú `>`) egy napi futás 200+ azonos
  időbélyegű sorának közepén elvesztette a köteg maradékát (2026-10-21: 221-ből 171
  kimaradt); a `kurzor.test.ts` ezt az esetet 219 azonos `felveve`-s sorral őrzi.
- **AGENTS.md az adat-repóban:** forrása a `sablonok.ts` `AGENTS_MD`; a delta minden
  olyan futáskor kiírja, amely új időállapotot vesz fel (az index-utócommitba kerül) —
  új időállapot nélküli futás nem frissíti. Kézzel ne szerkeszd az adat-repóban — a
  következő ilyen futás visszaírja. A `sablonok.ts` többi magja (`README_MD`,
  `DISCLAIMER_MD`, `LICENSE_TXT`, `LICENSE_HU_MD`, `GITATTRIBUTES`) fordítva működik: az igazság az
  adat-repo élő fájlja, a magot csak egy friss backfill „váz” lépése írja ki, a delta
  nem nyúl hozzá; ha az élő fájl változik, a magot kézzel kell szinkronban tartani
  (`packages/pipeline/test/sablonok.test.ts` a tartalmi állításokat őrzi).
- **Frissesség:** GitHub push-webhook a `godavid/magyar-jog`-on → `POST /api/revalidate`
  (HMAC, `GITHUB_WEBHOOK_SECRET` Vercel env) → `revalidateTag("adat-repo", "max")`. Az
  adat-cache minden `napi` fetch-e és `unstable_cache`-e ezt a címkét viseli, kivéve a
  `szakasz-tortenet` SHA-kulcsú, lejárat nélküli bejegyzéseit (lásd lent): ezeket csak a
  `CACHE_VERZIO` léptetése üríti. A REST-
  válaszok CDN-cache-e (`s-maxage`, mindegyiken `stale-while-revalidate=86400`):
  `valtozasok` 15 perc, `kereses` 1 óra, `diff` 1 nap; `szakasz` múltbeli `datum`-mal
  és `datum` nélkül 1 óra (a késve felvett, visszadátumozott állapot megváltoztatja a választ), mai vagy jövőbeli `datum`-mal 15 perc
  (`apps/web/lib/api/cache-ido.ts`); `szakasz-tortenet` 1 óra, `hatalybalepes` 1 óra (a
  route-fájljukban rögzítve). A `szakasz-tortenet` két dolgot tart SHA szerint,
  lejárat nélkül az adat-cache-ben: időállapotonként egy kompakt §-jegyzéket (kulcs: SHA és
  slug; horgony vagy §-szám → a § szövegének rövid kivonata) és a §-kivágásokat (kulcs: SHA,
  slug és a § azonosítója). A jegyzék a teljes szövegből egyszer épül; utána az ismeretlen
  horgony letöltés és új cache-bejegyzés nélkül 404, a § szövegét pedig csak
  tartalomváltozatonként egyszer kell kivágni, nem időállapotonként. Az 512 KiB-nál nagyobb
  jegyzéket vagy kivágást gyorsítótárazás nélkül adja vissza. A `/hatalybalepes` oldal, a `/hatalybalepes.xml` és a
  `/jogszabaly/<slug>/szakasz…` oldalak 6 órás `revalidate`-tel futnak. Ha a webhook elromlik, a 6 órás revalidate
  továbbra is frissít.
- **Deploy-változás:** a `workspace:*` függőség miatt a Vercel-projekt root directory-ja
  `apps/web`, és a build a **monorepo gyökeréből** indul (nem az `apps/web`-ben — onnan
  npm-mel próbálna telepíteni és elhasal): `vercel build`, majd `vercel deploy --prebuilt`
  — ezt futtatja a `release-production.yml`.
- **SQL (a Neon-költözés óta az `anon` korlát a Neonon a `gitjog_olvaso` szerep 8 s-os `statement_timeout`-ja, `07-neon-szerepek.sql`; a `06` csak a Supabase tartalékra vonatkozik):** `04-api-kereses.sql` (`kereses_api`, a § szövegével) és `05-kereses-gyors.sql`
  (a `ts_headline` csak a limitált találatokra fut — a „termőföld" 2,8 s → 70 ms; előtte
  az anon 3 s-os statement_timeout-ja miatt a webes kereső rendszeresen 500-zal esett
  el). Az anon `statement_timeout` 8 s-re emelve; 2026-11-07 óta a tartós alakja a
  `06-anon-idokorlat.sql` (idempotens: `alter role anon set statement_timeout = '8s';`,
  majd `notify pgrst, 'reload config';`; keresési függvényt nem érint, ezért a 02 és a
  04 újrafuttatása NEM kell és nem is szabad). A `8s` érték az élő DB-n eddig csak kézi
  beállítás volt <!-- INFERRED: verify -->, ellenőrzés:
  `select rolconfig from pg_roles where rolname = 'anon';` — ha eltér, a fájlt igazítsd.
  Futtatás a **superuser** pooler-stringgel (a `NYILT_DB_URL` a `jogtar_szinkron`
  szerepé, amely az `anon` role-t nem módosíthatja; lásd Keresés → Séma és
  lekérdezés); **2026-09-16-án a 5432-es
  session pooler helyben nem fogadott kapcsolatot, a 6543-as (transaction) igen** —
  psql-hez az is jó.
- **Registry:** `server.json` a repo gyökerében (`io.github.godavid/gitjog`), 2026-09-16-án
  publikálva (1.0.0, `active`). A `mcp-publisher login github` eszközkódos böngészős
  jóváhagyást kér, de nem kell: a `gh auth token` GitHub-tokenje a registry
  `POST /v0/auth/github-at` végpontján registry-JWT-re cserélhető, azzal megy a
  `POST /v0.1/validate` és `POST /v0.1/publish` (`--data-binary @server.json`). Új
  verziónál a `server.json` `version` mezőjét léptesd, majd ugyanez a két hívás.
  Ellenőrzés: `GET /v0.1/servers/io.github.godavid%2Fgitjog/versions/<verzió>`.
- **Rate limit:** Vercel Firewall-szabály `API rate limit (v1 + mcp)`, 120 kérés/perc/IP —
  a 2026-09-25-i állapot szerint csak `log` módban (nem blokkol). Az élesítés (`rate_limit`
  akció) owner-döntés; előtte a dashboardon a forgalmat kell nézni.
- **Ha egy § „nincs”:** csak ~36 törvénynek van rövidítése az indexben, és sok
  törvényben a §-ok nem headingek — ezt a `paragrafusKivag()` (`@gitjog/szoveg`) és a
  `ROVIDITES_ALIAS` (`apps/web/lib/hivatkozas-feloldas.ts`) hidalja át; előbb ezeket nézd.
- **Füstteszt deploy után:** `curl "$OLDAL/api/v1/kereses?q=Ptk.+6:272.+§"`,
  `.../szakasz?slug=2013-evi-cxxii-torveny-foldforgalmi`, `.../valtozasok?since=2026-01-01&q=termőföld|földek+forgalm|Földalap`,
  `.../diff?slug=…&tol=…&ig=…`, `.../szakasz-tortenet?slug=2013-evi-cxxii-torveny-foldforgalmi&paragrafus=18.+§`,
  `.../hatalybalepes?limit=5`, `.../openapi.json`; MCP: `curl -X POST $OLDAL/api/mcp -H 'Accept: application/json, text/event-stream' -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;
  `POST /api/revalidate` aláírás nélkül → 401.

## Ismert korlátok

- Lábjegyzetek (módosító hivatkozások) a szövegből kimaradnak (a módosító törvény
  megjelölését az új időállapotok `modositok` kulcsa őrzi); képi tartalom (Alaptörvény kottái)
  kimarad; dőlt/félkövér formázás elvész; táblázat cellaszinten lapítva (colspan nélkül).
- Az njt időállapot-listája a MÚLTAT is átírhatja (ritkán): a delta az ismert
  dátumokhoz nem nyúl, új múltbeli dátumot viszont felvesz a következő futáskor —
  ilyenkor a commit-dátum (a hatálybalépés napja) helyes marad, csak később került be.
- A réteges enumerálás ára: ha egy már lezárt (hatályát vesztett) jogszabály mégis
  új időállapotot kap az njt-n, az legfeljebb egy körforgásnyi (7 nap) késéssel
  kerül be. A hatályos jogszabályok napi pontossága ettől nem sérül.
- A keresés a jogszabályok SZÖVEGÉBEN, §-címeiben, valamint a jogszabály
  CÍMÉBEN, MEGJELÖLÉSÉBEN és RÖVIDÍTÉSÉBEN is keres (a `01-sema.sql` két `tsv`
  oszlopa; a két tábla találatait az élő `kereses()` — `05-kereses-gyors.sql` —
  egyesíti). A jogszabály-cím találatok kiemelt rangsorolással
  közvetlenül a törvény hatályos oldalára mutatnak.
- A `valtozasok` `felveve_utan` cursora 2026-11-07 óta veszteségmentes (#26): alakja
  `<felveve>_<slug>_<datum>`, a kliensnek átlátszatlan, a lapok a legrégebbitől
  haladnak; részletek: Agent-felület → A `valtozasok` cursora.

## Átnevezés: Nyílt Jogtár → GitJog (2026-09-16)

A Wolters Kluwer Hungary Kft. védjegyfelszólítása („Jogtár", lajstromszám 207067 és
185290) miatt a projekt neve GitJog lett. Ami változott, és ami szándékosan nem:

- Weboldal: `gitjog.remenyfarm.hu` — 2026-09-23 óta ez az EGYETLEN link mindenhol. A
  régi `jogtar.remenyfarm.hu`-ra a `next.config.ts` host-alapú (308-as) redirectje kész,
  de a DNS-rekord 2026-09-16 óta nincs (NXDOMAIN), így az átirányítás ma nem él. Döntés
  (owner, 2026-09-23): a régi címet ne használd, a DNS-ének helyreállítását ne javasold,
  és ne jelentsd hibaként.
- Adat-repo: `godavid/magyar-jogtar` → `godavid/magyar-jog` (a GitHub a régi nevet
  átirányítja, amíg nem jön létre ugyanazon a néven új repó — ne jöjjön).
- Vercel-projekt: `jogtar` → `gitjog`; csomagnevek: `@nyilt-jogtar/*` → `@gitjog/*`
  (a napi-delta.yml mindkét példányában is).
- NEM változott: a DB-projekt neve (`nyilt-jogtar`, csak belső), a
  `jogtar_szinkron` DB-szerep, a `NYILT_DB_URL` secret. Ezek nem publikusak.
- A „jogtár" szót a kommunikációban ne használjuk; a WK termékére utaló
  hivatkozás (összehasonlítás) jogszerű, de ne legyen rá szükség.
