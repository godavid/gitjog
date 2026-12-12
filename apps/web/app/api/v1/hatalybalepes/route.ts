// GET /api/v1/hatalybalepes?until=2027-01-31 — lásd lib/api/hatalybalepes.ts
import { hatalybalepesApi } from "@/lib/api/hatalybalepes";
import { HATALYBALEPES_REST } from "@/lib/api/semak-hatalybalepes";
import { apiRoute } from "@/lib/api/valasz";

export const dynamic = "force-dynamic";

// az előrejelzés naponta egyszer, a napi deltával frissül: egy óra cache elég
export const GET = apiRoute(HATALYBALEPES_REST, hatalybalepesApi, 3600);
