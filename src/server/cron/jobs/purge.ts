import { CronJobError, SQLSTATE_RE, type CronContext, type CronJob } from "../housekeeping";

/**
 * Llama a una función SQL de purga (`email_log_purge`, `advisory_requests_purge`) y devuelve las filas borradas. Ambas exigen
 * el rol `service_role` en el JWT (app_private.require_service_role), así que van por PostgREST con la clave de servicio; un
 * pg_cron dentro de la base no lleva JWT y fallaría (docs/PLATFORM-PORT.md, U2). Idempotente: borrar lo caducado dos veces (o dos
 * ejecuciones a la vez) deja el mismo resultado.
 */
export async function callPurge(ctx: CronContext, fn: string): Promise<{ count: number }> {
  if (!ctx.db) throw new CronJobError("not_configured");
  const { data, error } = await ctx.db.rpc(fn, undefined, ctx.signal);
  // El mensaje de PostgREST no se publica ni se registra: solo el código (p. ej. 42501 permiso, PGRST202 sin función).
  if (error) throw new CronJobError("db_error", typeof error.code === "string" && SQLSTATE_RE.test(error.code) ? { sqlstate: error.code } : undefined);
  if (typeof data !== "number" || !Number.isInteger(data) || data < 0) throw new CronJobError("bad_result");
  return { count: data };
}

/** `email_log`: borra lo de más de 12 meses. */
export const emailLogPurge: CronJob = { name: "email_log_purge", run: (ctx) => callPurge(ctx, "email_log_purge") };

/** `advisory_requests`: borra las cerradas o descartadas hace más de 12 meses y las abiertas sin movimiento en 12 meses. */
export const advisoryRequestsPurge: CronJob = { name: "advisory_requests_purge", run: (ctx) => callPurge(ctx, "advisory_requests_purge") };
