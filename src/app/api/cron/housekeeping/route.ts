import { randomUUID } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/server";
import { cronAuthorised } from "@/server/cron/auth";
import { cronDb } from "@/server/cron/db";
import { runHousekeeping, SQLSTATE_RE, type CronDb } from "@/server/cron/housekeeping";
import { LEASE_NAME, LEASE_RPC_TIMEOUT_MS, LEASE_TTL_SECONDS } from "@/server/cron/lease";
import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Indicación para plataformas serverless; con `next start` (Hostinger) no se aplica: el tope real son los de cada trabajo y la concesión. */
export const maxDuration = 300;

/** Nunca se indexa ni se cachea: ni siquiera el 401. */
const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } as const;
const json = (body: unknown, status: number, extra: Record<string, string> = {}) => Response.json(body, { status, headers: { ...HEADERS, ...extra } });

/**
 * Mantenimiento periódico (unidad CRON): un planificador llama a esta ruta, normalmente una vez al día, y se ejecutan los
 * trabajos de `src/server/cron/registry.ts` en orden y aislados. Autenticada con `Authorization: Bearer <CRON_SECRET>`
 * (resúmenes SHA-256 con timingSafeEqual); sin un secreto válido configurado (24 caracteres o más, sin espacios) responde 401
 * a todos. Sin cuerpo: el llamante no puede inyectar nada. Solo una ejecución a la vez: se reserva una concesión en la base de
 * datos y, si otra la tiene, responde 409 `busy` sin ejecutar nada. Responde 200 si todos los trabajos van bien y 500 si alguno
 * falla (para que `curl --fail` o un monitor lo noten); en ambos casos el cuerpo trae el estado de cada trabajo, sin datos
 * personales.
 */
export async function POST(req: Request) {
  if (!cronAuthorised(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return json({ error: "No autorizado" }, 401, { "WWW-Authenticate": "Bearer" });
  }
  let db: CronDb | null = null;
  let leased = false;
  // Titular de esta ejecución: solo él puede liberar la concesión que reservó (si caduca y otro la toma, no la borra).
  const holder = randomUUID();
  try {
    // Dentro del try: una URL de Supabase mal escrita hace que createServiceClient lance, y debe salir el 500 cerrado de la ruta.
    db = cronDb(createServiceClient());
    if (db) {
      // Sin cliente de servicio no hay concesión que reservar: los trabajos responden not_configured sin tocar nada.
      const lease = await db.rpc("cron_lease_acquire", { p_name: LEASE_NAME, p_ttl_seconds: LEASE_TTL_SECONDS, p_holder: holder }, AbortSignal.timeout(LEASE_RPC_TIMEOUT_MS));
      if (lease.error || (lease.data !== true && lease.data !== false)) {
        // Falla cerrado: sin saber si hay otra ejecución, no se ejecuta nada. Etiqueta de forma cerrada, nunca texto libre.
        const code = lease.error?.code;
        console.error("[cron] housekeeping lease", lease.error ? (typeof code === "string" && SQLSTATE_RE.test(code) ? `sqlstate=${code}` : "db_error") : "bad_result");
        return json({ ok: false, error: "Error interno" }, 500);
      }
      if (lease.data === false) return json({ ok: false, error: "busy" }, 409);
      leased = true;
    }
    const result = await runHousekeeping(HOUSEKEEPING_JOBS, { db, now: Date.now });
    return json(result, result.ok ? 200 : 500);
  } catch (e) {
    // Solo el nombre del error y solo si tiene forma de identificador: nunca texto libre.
    console.error("[cron] housekeeping", e instanceof Error && /^[A-Za-z0-9_]{1,40}$/.test(e.name) ? e.name : "error");
    return json({ ok: false, error: "Error interno" }, 500);
  } finally {
    if (leased && db) {
      // Si la liberación falla, la concesión caduca sola (TTL).
      try {
        const rel = await db.rpc("cron_lease_release", { p_name: LEASE_NAME, p_holder: holder }, AbortSignal.timeout(LEASE_RPC_TIMEOUT_MS));
        if (rel.error) console.error("[cron] housekeeping lease release failed");
        else if (rel.data === false) console.error("[cron] housekeeping lease lost"); // caducó durante la ejecución y otra la tomó (o la borraron)
      } catch {
        console.error("[cron] housekeeping lease release failed");
      }
    }
  }
}

/** Solo POST: una consulta GET (rastreador, prefetch, enlace pegado) no ejecuta nada. */
export function GET() {
  return json({ error: "Método no permitido" }, 405, { Allow: "POST" });
}
