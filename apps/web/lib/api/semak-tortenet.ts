// A `szakasz-tortenet` paraméter-sémái a lib/api/semak.ts mintájára: az MCP-tool
// tipizált értékeket kap, a REST query-string mindent szövegként.

import { z } from "zod";
import { TORTENET_ALAP, TORTENET_MAX } from "@/lib/szakasz-tortenet";
import { ervenyesDatum } from "./datum";
import { LEIRAS } from "./semak";

const L = {
  slug: LEIRAS.slug,
  horgony:
    "A § horgonya, pl. „6-272-sz-megbizasi-szerzodes” (a `kereses` vagy a tartalomjegyzék adja). A történet a horgonyt követi: átszámozott vagy új című § más horgonyon folytatódik.",
  paragrafus: LEIRAS.paragrafus,
  elott:
    "Csak az ennél a napnál (YYYY-MM-DD) korábbi időállapotok. Lapozáshoz a válasz `kovetkezo_elott` mezőjét add meg. A válasz `paragrafus` mezőjével keress tovább, ha van, különben a `horgony` értékével.",
  limit: `Egy hívásban vizsgált időállapotok száma (alap ${TORTENET_ALAP}, max ${TORTENET_MAX}).`,
};

const MAX = 200;
const szoveg = () => z.string().max(MAX);
const horgony = szoveg().regex(/^[a-z0-9-]+$/, "csak kisbetű, számjegy és kötőjel");
const datum = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD")
  .refine(ervenyesDatum, "valódi naptári dátum");

export const TORTENET_MCP = z.object({
  slug: szoveg().min(1).describe(L.slug),
  horgony: horgony.optional().describe(L.horgony),
  paragrafus: szoveg().optional().describe(L.paragrafus),
  elott: datum.optional().describe(L.elott),
  limit: z.number().int().positive().optional().describe(L.limit),
});

export const TORTENET_REST = z.object({
  slug: szoveg().min(1),
  horgony: horgony.optional(),
  paragrafus: szoveg().optional(),
  elott: datum.optional(),
  limit: z.coerce.number().int().positive().optional(),
});

export const TORTENET_LEIRAS = L;
