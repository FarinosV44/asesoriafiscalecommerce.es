/**
 * Mantenimiento periódico en un solo punto de entrada (`POST /api/cron/housekeeping/`, unidad CRON). Un planificador (cron de
 * Hostinger u otro externo) llama a la ruta una vez al día; esta función ejecuta los trabajos registrados uno tras otro, cada
 * uno aislado: si uno falla o se cuelga, los demás se ejecutan igualmente. El resultado lleva solo el nombre del trabajo, su
 * estado, un contador y un código de error de una lista cerrada: nunca datos personales ni mensajes de error de terceros.
 *
 * Para añadir un trabajo: crear un `CronJob` en `src/server/cron/jobs/` y añadir UNA línea a `HOUSEKEEPING_JOBS`
 * (`src/server/cron/registry.ts`).
 */

/** Cliente mínimo que necesitan los trabajos (el cliente con service role de Supabase lo cumple). */
export interface CronDb {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { code?: string } | null }>;
}

export interface CronContext {
  /** Cliente con service role, o null si el entorno no lo tiene configurado. */
  db: CronDb | null;
  /** Reloj inyectable (milisegundos). */
  now: () => number;
}

/** Códigos de error posibles en la respuesta: lista cerrada, sin texto libre. */
export type CronErrorCode = "not_configured" | "db_error" | "bad_result" | "timeout" | "unexpected";

/** Error esperado de un trabajo: lleva el código que se publica; el detalle no sale del servidor. */
export class CronJobError extends Error {
  constructor(
    readonly code: CronErrorCode,
    /** Detalle técnico solo para el registro del servidor (nunca datos personales). */
    readonly detail?: string,
  ) {
    super(code);
    this.name = "CronJobError";
  }
}

export interface CronJob {
  /** Identificador estable en minúsculas con guiones bajos; sale en la respuesta y en el registro. */
  name: string;
  /** Tope propio en ms (por defecto, `DEFAULT_JOB_TIMEOUT_MS`). */
  timeoutMs?: number;
  /** Devuelve cuántas filas o elementos ha tratado, si tiene sentido. */
  run(ctx: CronContext): Promise<{ count?: number }>;
}

export interface JobResult {
  job: string;
  status: "ok" | "error";
  /** Filas o elementos tratados (null si el trabajo no cuenta nada o ha fallado). */
  count: number | null;
  durationMs: number;
  error?: CronErrorCode;
}

export interface HousekeepingResult {
  ok: boolean;
  jobs: JobResult[];
}

/** Tope por defecto de un trabajo: la ruta tiene `maxDuration` de 300 s y hay varios trabajos. */
export const DEFAULT_JOB_TIMEOUT_MS = 90_000;

const JOB_NAME = /^[a-z][a-z0-9_]*$/;

function timeoutAfter(ms: number): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new CronJobError("timeout")), ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

/** Ejecuta los trabajos en orden. Nunca lanza por el fallo de un trabajo. */
export async function runHousekeeping(
  jobs: readonly CronJob[],
  ctx: CronContext,
  log: (line: string) => void = (l) => console.error(l),
): Promise<HousekeepingResult> {
  const names = jobs.map((j) => j.name);
  if (names.some((n) => !JOB_NAME.test(n)) || new Set(names).size !== names.length) throw new Error("registro de trabajos no válido (nombre repetido o con formato incorrecto)");

  const results: JobResult[] = [];
  for (const job of jobs) {
    const started = ctx.now();
    const t = timeoutAfter(job.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS);
    try {
      const out = await Promise.race([job.run(ctx), t.promise]);
      const count = typeof out?.count === "number" && Number.isInteger(out.count) && out.count >= 0 ? out.count : null;
      results.push({ job: job.name, status: "ok", count, durationMs: Math.max(0, ctx.now() - started) });
    } catch (e) {
      const code: CronErrorCode = e instanceof CronJobError ? e.code : "unexpected";
      // Solo el nombre del trabajo, el código y el tipo de error: ni mensajes de la base de datos ni datos de filas.
      const detail = e instanceof CronJobError ? (e.detail ? ` ${e.detail}` : "") : ` type=${e instanceof Error ? e.name : typeof e}`;
      log(`[cron] ${job.name} failed code=${code}${detail}`);
      results.push({ job: job.name, status: "error", count: null, durationMs: Math.max(0, ctx.now() - started), error: code });
    } finally {
      t.cancel();
    }
  }
  return { ok: results.every((r) => r.status === "ok"), jobs: results };
}
