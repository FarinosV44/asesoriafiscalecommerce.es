import { createHash } from "node:crypto";
import { checkVies, type ViesResult } from "@/lib/vies/client";
import { todayInMadrid } from "@/rules/today";
import type { DeliverDeps } from "@/server/email/deliver";
import { notifyViesChange, parseViesAlert, type ViesAlert } from "@/server/vies/vies-email";
import { CronJobError, SQLSTATE_RE, type CronContext, type CronJob } from "../housekeeping";
import { callPurge } from "./purge";

/**
 * Vigilancia VIES (D-097), dos trabajos del mantenimiento diario (`/api/cron/housekeeping/`):
 *  - `vies_watch`: comprueba en el VIES los números que los clientes vigilan (como mucho 5 por empresa), anota el estado y, si ha
 *    CAMBIADO, avisa por correo al cliente y al equipo.
 *  - `vies_watch_purge`: borra a los 30 días lo que el cliente quitó, con su historial (una empresa o cuenta borrada ya se lo lleva por cascada).
 *
 * Qué hace `vies_watch`: lee por páginas lo que toca comprobar (`vies_watch_due`, solo service_role: números vigentes de empresas con plan que
 * incluye la función, no comprobados en las últimas 20 horas o con un aviso pendiente, sin los rechazados por forma), consulta el VIES de uno en uno (nunca en paralelo:
 * el servicio limita las consultas simultáneas) y anota el resultado con `vies_watch_record`, que decide en SQL si hay cambio.
 *
 * Reglas de estado:
 *  - Cuentan los resultados concluyentes del VIES (válido o no válido). «No disponible» (Estado miembro caído, tiempo agotado, saturación) o
 *    respuesta rota NO cambian nada ni avisan: no se sabe nada, y se vuelve a intentar en la siguiente ejecución.
 *  - Si el VIES rechaza la forma del número (`INVALID_INPUT`), se anota como `rejected`: el cliente lo ve («el VIES rechaza el formato») y
 *    el trabajo deja de consultarlo cada día. Nunca avisa por correo.
 *  - Si el VIES responde que nos bloquea o se saturó globalmente (`blocked`), el trabajo SE DETIENE ese día: seguir pidiendo desde la misma IP
 *    solo alargaría el bloqueo (y el comprobador público se pausa también, src/lib/vies/guard.ts).
 *  - Un aviso pendiente no congela el número: se envía Y, si toca, se comprueba en la misma pasada. Un aviso de más de 7 días se descarta
 *    (se da por enviado sin mandarlo): ya no informa de nada útil.
 *  - La primera comprobación fija el estado sin avisar. Después, solo un cambio avisa.
 *  - El aviso es durable: queda «pendiente» en la base y se anota como enviado (`vies_watch_ack`) solo cuando todos los envíos se hicieron
 *    (o ya estaban hechos). Si Resend falla o no está configurado, se reintenta en la siguiente ejecución, sin repetir lo ya enviado
 *    (reserva única por persona y cambio en `email_log`).
 *
 * Presupuesto y reparto: corta a los `BUDGET_MS`. El recorrido empieza cada día por un punto distinto (como los recordatorios de plazos), así
 * que unos números que fallan siempre no se comen el presupuesto de los demás. Respeta `ctx.signal`.
 *
 * Datos personales: ni el número, ni el nombre, ni el correo, ni la dirección IP se registran. El registro y el resultado llevan solo
 * contadores y códigos cerrados.
 */
export const BUDGET_MS = 55_000;
/** Tope propio del trabajo: la concesión (src/server/cron/lease.ts) suma los topes de todos los trabajos. */
export const JOB_TIMEOUT_MS = 75_000;
/** Un aviso pendiente más antiguo que esto se descarta sin enviarlo. */
export const ALERT_MAX_AGE_MS = 7 * 24 * 60 * 60_000;
/** Tope del trabajo de purga. */
export const PURGE_TIMEOUT_MS = 30_000;
const PAGE_SIZE = 10;
/** Errores de base de datos seguidos tras los cuales el trabajo falla con `db_error` en lugar de responder 200 con ceros. */
export const DB_ERROR_STREAK_MAX = 3;

/** Punto de partida del recorrido, distinto cada día (resumen del día como uuid). */
export function startCursor(today: string): string {
  const h = createHash("sha256").update(`vies_watch:${today}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface ViesWatchJobDeps {
  /** Consulta al VIES (por defecto, la real, con su tope de 8 s). Con dobles en las pruebas: nunca hay red. */
  check(country: string, number: string, signal: AbortSignal): Promise<ViesResult>;
  /** Envío con registro (`email_log`). Se construye al ejecutar: sin la clave de servicio, `store` es null. */
  deliver(): Promise<DeliverDeps>;
  baseUrl?: string;
  log?: (line: string) => void;
}

async function liveDeliver(): Promise<DeliverDeps> {
  return (await import("@/server/email/account-emails")).liveDeliverDeps();
}

const liveCheck: ViesWatchJobDeps["check"] = (country, number, signal) =>
  checkVies({ country, number }, { fetch: (url, init) => fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, signal]) : signal }) });

type Row = { id: string; country: string; number: string; status: string | null; alertPending: boolean; dueForCheck: boolean; alert: ViesAlert | null };

function parseRows(data: unknown): { rows: Row[]; received: number; dropped: number; lastId: string | null } | null {
  if (!Array.isArray(data)) return null;
  const rows: Row[] = [];
  let dropped = 0;
  let lastId: string | null = null;
  for (const x of data) {
    const r = typeof x === "object" && x !== null ? (x as Record<string, unknown>) : null;
    if (r && typeof r.id === "string") lastId = r.id;
    if (!r || typeof r.id !== "string" || typeof r.country !== "string" || typeof r.number !== "string") {
      dropped++;
      continue;
    }
    const pending = r.alert_pending === true;
    const alert = pending ? parseViesAlert(r.alert) : null;
    if (pending && !alert) {
      dropped++;
      continue;
    }
    rows.push({ id: r.id, country: r.country, number: r.number, status: typeof r.status === "string" ? r.status : null, alertPending: pending, dueForCheck: r.due_for_check !== false, alert });
  }
  return { rows, received: data.length, dropped, lastId };
}

const dbError = (error: { code?: string }) => new CronJobError("db_error", typeof error.code === "string" && SQLSTATE_RE.test(error.code) ? { sqlstate: error.code } : undefined);

export function makeViesWatchJob(deps: Partial<ViesWatchJobDeps> = {}): CronJob {
  const check = deps.check ?? liveCheck;
  const deliver = deps.deliver ?? liveDeliver;
  const log = deps.log ?? ((l: string) => console.error(l));
  return {
    name: "vies_watch",
    timeoutMs: JOB_TIMEOUT_MS,
    async run(ctx: CronContext) {
      if (!ctx.db) throw new CronJobError("not_configured");
      const db = ctx.db;
      const started = ctx.now();
      const today = todayInMadrid(new Date(started));
      const start = startCursor(today);
      let live: DeliverDeps | null = null; // se construye al primer aviso: comprobar no necesita Resend
      let wrapped = false;
      let cursor: string | null = start;
      const n = { checked: 0, valid: 0, invalid: 0, unavailable: 0, bad: 0, blocked: 0, stale: 0, changed: 0, notified: 0, ack: 0, pending: 0, failedMail: 0, dropped: 0, dbErrors: 0 };
      let streak = 0;
      let stoppedEarly = false;

      const over = () => ctx.signal.aborted || ctx.now() - started > BUDGET_MS;
      const rpc = async (fn: string, args: Record<string, unknown>) => {
        const { data, error } = await db.rpc(fn, args, ctx.signal);
        if (error) {
          n.dbErrors++;
          if (++streak >= DB_ERROR_STREAK_MAX) {
            log(`[cron] vies_watch ${summary()} aborted=db_errors`);
            throw dbError(error);
          }
          return { data: null as unknown, failed: true as const, error };
        }
        streak = 0;
        return { data, failed: false as const, error: null };
      };
      const summary = () => `checked=${n.checked} valid=${n.valid} invalid=${n.invalid} unavailable=${n.unavailable} bad_input=${n.bad} blocked=${n.blocked} stale_alerts=${n.stale} changed=${n.changed} notified=${n.notified} acked=${n.ack} pending=${n.pending} mail_failed=${n.failedMail} dropped=${n.dropped} db_errors=${n.dbErrors} stopped_early=${stoppedEarly}`;

      /** Envía el aviso y, si todo quedó hecho, lo da por enviado en la base. */
      const sendAlert = async (id: string, alert: ViesAlert) => {
        live ??= await deliver();
        if (!live.isConfigured() || !live.store) {
          n.pending++; // sin Resend o sin registro de envíos: queda pendiente, no se pierde
          return;
        }
        const r = await notifyViesChange(live, alert, deps.baseUrl);
        n.notified += r.delivered;
        if (r.failed > 0 || r.disabled > 0) {
          n.failedMail += r.failed;
          n.pending++;
          return;
        }
        const ack = await rpc("vies_watch_ack", { p_id: id });
        if (!ack.failed) n.ack++;
      };

      outer: for (;;) {
        if (over()) {
          stoppedEarly = true;
          break;
        }
        const page = await rpc("vies_watch_due", { p_after: cursor, p_limit: PAGE_SIZE });
        if (page.failed) throw dbError(page.error); // sin la lista de lo pendiente no se puede hacer nada: la ejecución sale como error, no como 200 con ceros
        const parsed = parseRows(page.data);
        if (!parsed) throw new CronJobError("bad_result");
        n.dropped += parsed.dropped;
        for (const row of parsed.rows) {
          if (wrapped && row.id > start) break outer; // segunda vuelta: solo hasta el punto de partida
          if (over()) {
            stoppedEarly = true;
            break outer;
          }
          if (row.alertPending && row.alert) {
            const age = started - Date.parse(row.alert.status_changed_at);
            if (Number.isFinite(age) && age > ALERT_MAX_AGE_MS) {
              n.stale++;
              const ack = await rpc("vies_watch_ack", { p_id: row.id }); // se descarta: ya no informa de nada útil
              if (!ack.failed) n.ack++;
            } else {
              await sendAlert(row.id, row.alert);
            }
            if (!row.dueForCheck) continue;
          }
          let res: ViesResult;
          try {
            res = await check(row.country, row.number, ctx.signal);
          } catch {
            res = { state: "unavailable", reason: "network" }; // un doble o un fallo inesperado nunca se toma por «inválido»
          }
          n.checked++;
          if (res.state === "unavailable") {
            n.unavailable++;
            if (res.blocked) {
              n.blocked++;
              stoppedEarly = true;
              break outer; // el VIES nos bloquea: no se sigue pidiendo desde esta IP
            }
            continue;
          }
          if (res.state === "valid") n.valid++;
          else if (res.state === "invalid") n.invalid++;
          else n.bad++;
          const rec = await rpc("vies_watch_record", { p_id: row.id, p_status: res.state === "valid" ? "active" : res.state === "invalid" ? "not_active" : "rejected" });
          if (rec.failed) continue;
          const out = typeof rec.data === "object" && rec.data !== null ? (rec.data as Record<string, unknown>) : null;
          if (!out || typeof out.found !== "boolean") throw new CronJobError("bad_result");
          if (out.changed === true) {
            n.changed++;
            const alert = parseViesAlert(out.alert);
            if (alert) await sendAlert(row.id, alert);
            else n.dropped++;
          }
        }
        const last = parsed.received < PAGE_SIZE;
        const next = parsed.lastId; // el cursor avanza siempre, aunque haya filas descartadas
        if (last || !next || next === cursor) {
          if (wrapped) break;
          wrapped = true;
          cursor = null;
          continue;
        }
        if (wrapped && next > start) break;
        cursor = next;
      }
      if (n.unavailable > 0 || n.failedMail > 0 || n.pending > 0 || n.dropped > 0 || n.dbErrors > 0 || n.stale > 0 || stoppedEarly) log(`[cron] vies_watch ${summary()}`);
      return { count: n.checked };
    },
  };
}

export const viesWatch: CronJob = makeViesWatchJob();

/** Borra a los 30 días lo que el cliente quitó, con su historial. Idempotente. */
export const viesWatchPurge: CronJob = { name: "vies_watch_purge", timeoutMs: PURGE_TIMEOUT_MS, run: (ctx) => callPurge(ctx, "vies_watch_purge") };
