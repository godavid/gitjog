// MCP-szerver (streamable HTTP, állapot nélkül): a REST-tel azonos hat művelet
// toolként (`kereses`, `szakasz`, `valtozasok`, `diff`, `szakasz_tortenet`,
// `hatalybalepes`), plusz a ChatGPT-connector `search`/`fetch` aliasai. Nincs auth —
// publikus, közkincs adat; a válaszok korlátos méretűek (lib/api/kozos.ts).

import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { diffApi } from "@/lib/api/diff";
import { hatalybalepesApi, HATALYBALEPES_KORLAT } from "@/lib/api/hatalybalepes";
import { keresesApi } from "@/lib/api/kereses";
import { ApiHiba, KORLAT } from "@/lib/api/kozos";
import { legacyClaimNelkul } from "@/lib/api/mcp-boritek";
import { MCP } from "@/lib/api/semak";
import { TORTENET_MCP } from "@/lib/api/semak-tortenet";
import { szakaszApi } from "@/lib/api/szakasz";
import { szakaszTortenetApi } from "@/lib/api/szakasz-tortenet";
import { valtozasokApi } from "@/lib/api/valtozasok";
import { TORTENET_ALAP, TORTENET_MAX } from "@/lib/szakasz-tortenet";

export const maxDuration = 60;

type ToolValasz = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

function szoveges(adat: unknown): ToolValasz {
  return { content: [{ type: "text", text: JSON.stringify(adat) }] };
}

async function futtat(fn: () => Promise<unknown>): Promise<ToolValasz> {
  try {
    return szoveges(await fn());
  } catch (e) {
    const uzenet = e instanceof ApiHiba ? `${e.status}: ${e.message}` : "Átmeneti hiba a forrás elérésekor — próbáld újra.";
    if (!(e instanceof ApiHiba)) console.error("[mcp]", e);
    return { content: [{ type: "text", text: uzenet }], isError: true };
  }
}

const OLVASO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const INSTRUKCIOK = `GitJog: a magyar törvények teljes szövege és teljes változástörténete (4300+ törvény, 1827-től), naponta frissítve.
Nem hiteles jogforrás — idézésnél mondd ki, hogy a hiteles szöveg az njt.jog.gov.hu-n van.
Munkamenet: (1) \`kereses\` — kérdésre vagy hivatkozásra („Ptk. 6:272. §”) a § teljes szövegét adja, citálható URL-lel; (2) \`szakasz\` — egy § egy adott napon, vagy § nélkül a jogszabály tartalomjegyzéke és időállapotai; (3) \`valtozasok\` — mi változott: cursorral (\`felveve_utan\`) vagy dátum/slug szűrővel, az érintett §-ok régi/új szövegével; (4) \`diff\` — két időállapot teljes §-szintű összevetése; (5) \`szakasz_tortenet\` — egy § minden változása időállapotról időállapotra, egy hívásban; (6) \`hatalybalepes\` — a kihirdetett, de még nem hatályos időállapotok naptára (előrejelzés: a dátum ideiglenes, és ezek a tételek a \`valtozasok\`-ban csak a hatálybalépés után jelennek meg).
Ne kérd le egész törvényt: a §-szintű válaszok pár KB-osak. Dátum-érzékeny kérdésnél mindig add meg az időállapotot.`;

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "kereses",
      {
        title: "Keresés a magyar törvényekben",
        description:
          "Melyik § szabályozza X-et? Teljes szövegű keresés magyar szótövezéssel, vagy hivatkozás feloldása („Fftv. 18. §”, „2013. évi CXXII. törvény”). " +
          `A találat a § teljes szövegét hozza (${KORLAT.keresesSzoveg} karakterig) és a § URL-jét — egy körben citálható.`,
        inputSchema: MCP.kereses,
        annotations: OLVASO,
      },
      (a) => futtat(() => keresesApi(a)),
    );

    server.registerTool(
      "szakasz",
      {
        title: "Egy § szövege egy időállapotban",
        description:
          "Egy jogszabály egy §-a (horgony vagy §-szám szerint), opcionálisan egy adott napon hatályos szöveggel. " +
          "§ nélkül a jogszabály metaadatát, időállapot-listáját és tartalomjegyzékét adja (nem a teljes szöveget).",
        inputSchema: MCP.szakasz,
        annotations: OLVASO,
      },
      (a) => futtat(() => szakaszApi(a)),
    );

    server.registerTool(
      "valtozasok",
      {
        title: "Mi változott?",
        description:
          "Hatályba lépett módosítások listája az érintett §-ok régi/új szövegével — egy hívás elég egy értesítéshez. " +
          "Figyeléshez: add meg a `felveve_utan` cursort (első hívásnál egy ISO-8601 időbélyeg, utána a válasz `kovetkezo_felveve_utan` mezője változtatás nélkül: átlátszatlan szöveg; a tételek legrégebbi elöl jönnek, rés nélkül) és szűrj `slugs`-szal, vagy `q`-val (címbeli szókezdet, pl. „termőföld|földek forgalm|Földalap”; a `q` önmagában nem elég, 400-at ad, de a `felveve_utan`, `since` vagy `slugs` mellett szűr). " +
          "Cursor nélkül legalább a `since` vagy a `slugs` kell (az `until` önmagában nem elég, 400-at ad). " +
          "Történeti kérdésre (`mi változott a Btk.-ban 2024-ben?`) a `since`/`until` és a `slugs` valók (legújabb elöl). " +
          "A `felveve_utan` napló 2026-09-től létezik: ennél régebbi cursor is csak 2026-09-től kap tételeket.",
        inputSchema: MCP.valtozasok,
        annotations: OLVASO,
      },
      (a) => futtat(() => valtozasokApi(a)),
    );

    server.registerTool(
      "diff",
      {
        title: "Két időállapot §-szintű különbsége",
        description:
          "Egy jogszabály két időállapotának összevetése: csak az eltérő §-ok, régi és új szöveggel, soronkénti blokkokkal. " +
          "Az időállapotok napjait a `szakasz` (§ nélkül) vagy a `valtozasok` adja.",
        inputSchema: MCP.diff,
        annotations: OLVASO,
      },
      (a) => futtat(() => diffApi(a)),
    );

    server.registerTool(
      "szakasz_tortenet",
      {
        title: "Egy § története",
        description:
          "Egy § minden változása időállapotról időállapotra, legfrissebb elöl: mikor jelent meg, mikor módosult (régi és új szöveggel, soronkénti blokkokkal), mikor került ki a szövegből. " +
          `Egy hívás legfeljebb ${TORTENET_MAX} időállapotot vizsgál (alap ${TORTENET_ALAP}); a régebbi változásokhoz add vissza a válasz \`kovetkezo_elott\` mezőjét \`elott\`-ként. ` +
          "A történet a horgonyt követi: az átszámozott vagy új című § más horgonyon folytatódik. " +
          "A lépés `modositok` mezője a teljes törvény adott napi módosítóit sorolja fel, ha ismertek.",
        inputSchema: TORTENET_MCP,
        annotations: OLVASO,
      },
      (a) => futtat(() => szakaszTortenetApi(a)),
    );

    server.registerTool(
      "hatalybalepes",
      {
        title: "Hatálybalépési naptár (előrejelzés)",
        description:
          "Mi lép hatályba a következő hetekben? A kihirdetett, de még nem hatályos időállapotok a várt hatálybalépés napja szerint, a napi ellenőrzésből. " +
          "Előrejelzés: a dátum ideiglenes, elmozdulhat vagy eltűnhet, és a lista csak a naponta ellenőrzött törvényeket fedi. Az njt egyes tételeknél 3000. évi dátumot ad meg; ezt a GitJog még meg nem határozott hatálybalépésnek tekinti (a GitJog értelmezése, nem az njt közlése), a dátum változatlanul jön. " +
          `A szöveg és a változás a hatálybalépés után a \`valtozasok\`-ban jelenik meg. Alap ${HATALYBALEPES_KORLAT.alap}, legfeljebb ${HATALYBALEPES_KORLAT.max} tétel.`,
        inputSchema: MCP.hatalybalepes,
        annotations: OLVASO,
      },
      (a) => futtat(() => hatalybalepesApi(a)),
    );

    // ChatGPT-connector konvenció: search → {results:[{id,title,url}]}, fetch(id) → dokumentum
    server.registerTool(
      "search",
      {
        title: "Search (ChatGPT connector)",
        description: "Keresés a magyar törvényekben; az eredmény id-jét a `fetch` várja.",
        inputSchema: z.object({ query: z.string().min(1) }),
        annotations: OLVASO,
      },
      ({ query }) =>
        futtat(async () => {
          const v = await keresesApi({ q: query });
          return {
            results: v.talalatok.map((t) => ({
              id: `${t.slug}#${t.horgony}`,
              title: `${t.rovidites ?? t.megjeloles}${t.szakasz_cim ? ` — ${t.szakasz_cim}` : ` — ${t.cim}`}`,
              url: t.url,
            })),
          };
        }),
    );

    server.registerTool(
      "fetch",
      {
        title: "Fetch (ChatGPT connector)",
        description: "Egy `search`-találat teljes szövege az id („slug#horgony”) alapján.",
        inputSchema: z.object({ id: z.string().min(1) }),
        annotations: OLVASO,
      },
      ({ id }) =>
        futtat(async () => {
          const [slug = "", horgony = ""] = id.split("#");
          const v = await szakaszApi({ slug, horgony: horgony || undefined });
          const szoveg = "szoveg" in v ? v.szoveg : JSON.stringify(v.tartalomjegyzek);
          return {
            id,
            title: `${v.rovidites ?? v.megjeloles} — ${"szakasz_cim" in v ? v.szakasz_cim : v.cim}`,
            text: szoveg,
            url: v.url,
            metadata: { datum: v.datum, megjegyzes: v.megjegyzes },
          };
        }),
    );
  },
  {
    serverInfo: { name: "gitjog", version: "1.0.0" },
    instructions: INSTRUKCIOK,
    onEvent: (event) => {
      if (event.type === "ERROR") console.error("[mcp]", event);
    },
  },
);

// A 2026 előtti `_meta` protokoll-claimet az SDK hibásan a modern ágra küldi
// (400): kivesszük, mielőtt a handler látja (lib/api/mcp-boritek.ts).
async function kezelo(req: Request): Promise<Response> {
  if (req.method !== "POST" || !(req.headers.get("content-type") ?? "").includes("application/json")) return handler(req);
  let torzs: unknown;
  try {
    torzs = await req.clone().json();
  } catch {
    return handler(req);
  }
  const javitott = legacyClaimNelkul(torzs);
  if (javitott === torzs) return handler(req);
  const fejlecek = new Headers(req.headers);
  fejlecek.delete("content-length");
  return handler(new Request(req.url, { method: "POST", headers: fejlecek, body: JSON.stringify(javitott), signal: req.signal }));
}

export { kezelo as GET, kezelo as POST, kezelo as DELETE };
