// GET /api/v1/szakasz?slug=…&paragrafus=18. §&datum=2024-01-01 — lásd lib/api/szakasz.ts
import { szakaszApi } from "@/lib/api/szakasz";
import { REST } from "@/lib/api/semak";
import { apiRoute } from "@/lib/api/valasz";
import { szakaszCacheMp } from "@/lib/api/cache-ido";

export const dynamic = "force-dynamic";

// a múltbeli dátum sem végleges (késve felvett, visszadátumozott állapot), ezért 1 óra;
// a mai/jövőbeli datumot a napi delta is érintheti: 15 perc (lásd cache-ido.ts)
export const GET = apiRoute(REST.szakasz, szakaszApi, (p) => szakaszCacheMp(p.datum));
