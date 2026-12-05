import { createServiceClient } from "@/lib/supabase/server";
import { cronAuthorised } from "@/server/cron/auth";
import { runHousekeeping } from "@/server/cron/housekeeping";
import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Nunca se indexa ni se cachea: ni siquiera el 401. */
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } as const;
const json = (body: unknown, status: number, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...HEADERS, ...extra } });

/**
 * Mantenimiento periódico (unidad CRON): un planificador llama a esta ruta, normalmente una vez al día, y se ejecutan los
 * trabajos de `src/server/cron/registry.ts` en orden y aislados. Autenticada con `Authorization: Bearer <CRON_SECRET>`
 * (resúmenes SHA-256 con timingSafeEqual); sin el secreto configurado (24 caracteres o más) responde 401 a todos. Sin cuerpo:
 * el llamante no puede inyectar nada. Responde 200 si todos los trabajos van bien y 500 si alguno falla (para que
 * `curl --fail` o un monitor lo noten); en ambos casos el cuerpo trae el estado de cada trabajo, sin datos personales.
 */
export async function POST(req: Request) {
  if (!cronAuthorised(req.headers.get("authorization"), process.env.CRON_SECRET)) return json({ error: "No autorizado" }, 401);
  try {
    const result = await runHousekeeping(HOUSEKEEPING_JOBS, { db: createServiceClient(), now: Date.now });
    return json(result, result.ok ? 200 : 500);
  } catch (e) {
    console.error("[cron] housekeeping", e instanceof Error ? e.name : "error");
    return json({ ok: false, error: "Error interno" }, 500);
  }
}

/** Solo POST: una consulta GET (rastreador, prefetch, enlace pegado) no ejecuta nada. */
export function GET() {
  return json({ error: "Método no permitido" }, 405, { Allow: "POST" });
}
