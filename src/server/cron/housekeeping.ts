/**
 * Mantenimiento periódico en un solo punto de entrada (`POST /api/cron/housekeeping/`, unidad CRON). Un planificador (cron de
 * Hostinger u otro externo) llama a la ruta una vez al día; esta función ejecuta los trabajos registrados uno tras otro, cada
 * uno aislado: si uno falla o se cuelga, los demás se ejecutan igualmente. El resultado lleva solo el nombre del trabajo, su
 * estado, un contador y un código de error de una lista cerrada: nunca datos personales ni mensajes de error de terceros.
 *
 * Para añadir un trabajo: crear un `CronJob` en `src/server/cron/jobs/` y añadir UNA línea a `HOUSEKEEPING_JOBS`
 * (`src/server/cron/registry.ts`).
 */

/**
 * Cliente mínimo que necesitan los trabajos. `src/server/cron/db.ts` adapta el cliente con service role de Supabase a esta
 * forma. `signal` aborta la petición HTTP si el trabajo agota su tope de tiempo.
 */
export interface CronDb {
  rpc(fn: string, args?: Record<string, unknown>, signal?: AbortSignal): PromiseLike<{ data: unknown; error: { code?: string } | null }>;
}

/** Lo que aporta quien lanza la ejecución; `runHousekeeping` añade la señal de cada trabajo. */
export interface CronRunContext {
  /** Cliente con service role, o null si el entorno no lo tiene configurado. */
  db: CronDb | null;
  /** Reloj inyectable (milisegundos). */
  now: () => number;
}

export interface CronContext extends CronRunContext {
  /**
   * Se aborta cuando el trabajo agota su tope de tiempo. Pásala a toda llamada de red o de base de datos (p. ej.
   * `rpc(fn, args, ctx.signal)`). Abortar corta la petición del lado de la aplicación, pero NO garantiza que la base de datos
   * deje de ejecutar lo que ya recibió: el trabajo puede terminar de todos modos.
   */
  signal: AbortSignal;
}

/** Códigos de error posibles en la respuesta: lista cerrada, sin texto libre. */
export type CronErrorCode = "not_configured" | "db_error" | "bad_result" | "timeout" | "unexpected";

/** Código SQLSTATE (p. ej. 42501) o de PostgREST (p. ej. PGRST202): corto y de caracteres fijos, nunca texto libre. */
export const SQLSTATE_RE = /^[A-Za-z0-9_]{1,16}$/;

/** Detalle de un error para el registro del servidor: forma cerrada (un código), nunca texto libre ni datos de filas. */
export interface CronJobErrorDetail {
  sqlstate: string;
}

/** Error esperado de un trabajo: lleva el código que se publica; el detalle no sale del servidor. */
export class CronJobError extends Error {
  /** Solo se conserva si cumple `SQLSTATE_RE`; cualquier otra cosa se descarta en silencio. */
  readonly detail?: CronJobErrorDetail;
  constructor(
    readonly code: CronErrorCode,
    detail?: CronJobErrorDetail,
  ) {
    super(code);
    this.name = "CronJobError";
    const sqlstate = (detail as { sqlstate?: unknown } | undefined)?.sqlstate;
    if (typeof sqlstate === "string" && SQLSTATE_RE.test(sqlstate)) this.detail = { sqlstate };
  }
}

/**
 * Un trabajo de mantenimiento.
 *
 * CONTRATO: `run` debe ser **idempotente y seguro de reintentar**. La ruta puede llamarse más de una vez (reintento del
 * planificador, llamada manual) y un trabajo que agota su tope se abandona, pero lo que ya envió a la base de datos puede
 * terminar después, solapándose con la ejecución siguiente. Cada trabajo debe tolerar ejecutarse dos veces seguidas, o a la
 * vez que otra ejecución de sí mismo, sin duplicar efectos (purgas: sí; envíos, cobros o cualquier efecto exterior: solo con su
 * propia clave de idempotencia).
 */
export interface CronJob {
  /** Identificador estable en minúsculas con guiones bajos; sale en la respuesta y en el registro. */
  name: string;
  /** Tope propio en ms (por defecto, `DEFAULT_JOB_TIMEOUT_MS`). */
  timeoutMs?: number;
  /** Devuelve cuántas filas o elementos ha tratado, si tiene sentido. Debe respetar `ctx.signal`. */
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

function timeoutAfter(ms: number, controller: AbortController): { promise: Promise<never>; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new CronJobError("timeout"));
    }, ms);
  });
  return { promise, cancel: () => clearTimeout(timer) };
}

/** Ejecuta los trabajos en orden. Nunca lanza por el fallo de un trabajo. */
export async function runHousekeeping(
  jobs: readonly CronJob[],
  ctx: CronRunContext,
  log: (line: string) => void = (l) => console.error(l),
): Promise<HousekeepingResult> {
  const names = jobs.map((j) => j.name);
  if (names.some((n) => !JOB_NAME.test(n)) || new Set(names).size !== names.length) throw new Error("registro de trabajos no válido (nombre repetido o con formato incorrecto)");

  const results: JobResult[] = [];
  for (const job of jobs) {
    const started = ctx.now();
    const controller = new AbortController();
    const t = timeoutAfter(job.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS, controller);
    try {
      const out = await Promise.race([job.run({ ...ctx, signal: controller.signal }), t.promise]);
      const count = typeof out?.count === "number" && Number.isInteger(out.count) && out.count >= 0 ? out.count : null;
      results.push({ job: job.name, status: "ok", count, durationMs: Math.max(0, ctx.now() - started) });
    } catch (e) {
      const code: CronErrorCode = e instanceof CronJobError ? e.code : "unexpected";
      // Solo el nombre del trabajo, el código y un detalle de forma cerrada (SQLSTATE ya validado o tipo de error): nunca texto
      // libre, ni mensajes de la base de datos ni datos de filas.
      const detail =
        e instanceof CronJobError
          ? e.detail
            ? ` sqlstate=${e.detail.sqlstate}`
            : ""
          : ` type=${e instanceof Error && /^[A-Za-z0-9_]{1,40}$/.test(e.name) ? e.name : typeof e}`;
      log(`[cron] ${job.name} failed code=${code}${detail}`);
      results.push({ job: job.name, status: "error", count: null, durationMs: Math.max(0, ctx.now() - started), error: code });
    } finally {
      t.cancel();
    }
  }
  return { ok: results.every((r) => r.status === "ok"), jobs: results };
}
