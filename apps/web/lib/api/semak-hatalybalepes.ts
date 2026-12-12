// A `hatalybalepes` paraméter-sémái, a lib/api/semak.ts mintájára: az MCP-tool
// tipizált értékeket kap, a REST query-string mindent szövegként — ezért két
// alak, közös leírásokkal.

import { z } from "zod";
import { ervenyesDatum } from "./datum";
import { HATALYBALEPES_KORLAT } from "./hatalybalepes";

const L = {
  since: "A várt hatálybalépés napjától (YYYY-MM-DD). A mai napnál korábbi tétel soha nem jön.",
  until: "A várt hatálybalépés napjáig (YYYY-MM-DD).",
  slugs: "Csak ezek a jogszabályok (slug). Az indexben még nem szereplő törvény így kimarad.",
  limit: `Tételek száma (alap ${HATALYBALEPES_KORLAT.alap}, max ${HATALYBALEPES_KORLAT.max}).`,
};

const MAX = 200;

const datum = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
  .refine(ervenyesDatum, "valódi naptári dátum");

export const HATALYBALEPES_MCP = z.object({
  since: datum.optional().describe(L.since),
  until: datum.optional().describe(L.until),
  slugs: z
    .array(z.string().max(MAX))
    .max(HATALYBALEPES_KORLAT.max)
    .optional()
    .describe(L.slugs),
  limit: z.number().int().positive().optional().describe(L.limit),
});

export const HATALYBALEPES_REST = z.object({
  since: datum.optional(),
  until: datum.optional(),
  slugs: z
    .string()
    .max(MAX * 10)
    .optional()
    .transform((s) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined)),
  limit: z.coerce.number().int().positive().optional(),
});

export const HATALYBALEPES_LEIRAS = L;
