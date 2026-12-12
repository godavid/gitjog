// GET /api/v1/szakasz-tortenet?slug=…&paragrafus=18. §&elott=2024-01-01 — lásd lib/api/szakasz-tortenet.ts
import { szakaszTortenetApi } from "@/lib/api/szakasz-tortenet";
import { TORTENET_REST } from "@/lib/api/semak-tortenet";
import { apiRoute } from "@/lib/api/valasz";

export const dynamic = "force-dynamic";

export const GET = apiRoute(TORTENET_REST, szakaszTortenetApi, 3600);
