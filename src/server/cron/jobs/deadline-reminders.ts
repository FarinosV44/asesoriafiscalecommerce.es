import { createHash } from "node:crypto";
import { buildItems } from "@/server/calendar/items";
import { dueReminders, parseSources, reminderDedupeKey, type ReminderRecipient, type ReminderSource } from "@/server/calendar/reminders";
import { calendarCopy } from "@/content/platform/calendar-copy";
import { todayInMadrid } from "@/rules/today";
import type { DeliverDeps } from "@/server/email/deliver";
import { isValidAddress } from "@/server/email/resend";
import { renderDeadlineReminderEmail, type ReminderEmailItem } from "@/server/email/templates";
import { cleanUserText } from "@/server/team/invite-email";
import { CronJobError, SQLSTATE_RE, type CronContext, type CronJob } from "../housekeeping";

/**
 * Recordatorios de plazos por correo (unidad D6), un trabajo más del mantenimiento diario (`/api/cron/housekeeping/`).
 *
 * Qué hace: lee, por páginas, las empresas con avisos activos y plan que los incluye (`deadline_reminder_sources`, solo
 * service_role), calcula con los mismos módulos puros que la pantalla y el .ics (`buildItems`) los plazos que tocan a cada
 * destinatario según sus preferencias (`dueReminders`) y envía UN correo por persona y empresa con los plazos nuevos.
 *
 * Idempotente y seguro de reintentar (contrato de `CronJob`): antes de enviar se reserva en `email_log` una fila por (persona,
 * plazo, fecha) con `email_log_claim` (clave única; un plazo ya avisado es «duplicate» y no sale otra vez; un envío fallido se
 * reintenta hasta 3 veces). Dos ejecuciones a la vez o repetidas el mismo día no duplican nada. Solo se envía lo reservado.
 *
 * Presupuesto: corta a los `BUDGET_MS` aunque queden destinatarios (el siguiente día, o la siguiente ejecución, retoma lo no
 * reservado). Respeta `ctx.signal`.
 *
 * Datos personales: el correo y el nombre pasan por memoria de este proceso para componer el mensaje; nunca se registran. El
 * resultado y el registro llevan solo contadores y códigos cerrados.
 */
export const BUDGET_MS = 55_000;
/** Tope propio del trabajo: la concesión (src/server/cron/lease.ts) suma los topes de todos los trabajos. */
export const JOB_TIMEOUT_MS = 70_000;
const PAGE_SIZE = 25;
const CLAIM_DAILY_MAX = 50; // el máximo que admite email_log_claim
/**
 * Reservas nuevas por persona y empresa en una ejecución. Lo ya reservado no cuesta nada (llega en `claimed`), así que el coste de una
 * persona está acotado aunque tenga cientos de plazos propios: lo que no cabe se aviso en la siguiente ejecución (más cerca de su fecha).
 */
const PER_PERSON_CLAIMS = 25;
/** Errores de reserva seguidos (de personas distintas) tras los cuales la tarea falla con `db_error` en lugar de responder 200. */
export const CLAIM_ERROR_STREAK_MAX = 3;

/**
 * Punto de partida del recorrido, distinto cada día (resumen del día como uuid): si una ejecución se queda sin presupuesto, la de
 * mañana empieza por otro sitio y el orden por id no favorece siempre a las mismas empresas. Cubre todo el espacio de ids: tras
 * llegar al final vuelve al principio hasta este punto.
 */
export function startCursor(today: string): string {
  const h = createHash("sha256").update(`deadline_reminders:${today}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export interface ReminderJobDeps {
  /** Envío con registro (`email_log`). Se construye al ejecutar: sin la clave de servicio, `store` es null. */
  deliver(): Promise<DeliverDeps>;
  /** Origen del sitio para los enlaces del correo (por defecto, el del sitio). */
  baseUrl?: string;
  log?: (line: string) => void;
}

/** Dependencias reales (las mismas de los correos de cuenta): Resend por HTTP y `email_log` con service_role. Importación perezosa (módulo solo de servidor). */
async function liveDeliver(): Promise<DeliverDeps> {
  return (await import("@/server/email/account-emails")).liveDeliverDeps();
}

type Claimed = { id: string; item: ReminderEmailItem };
type Outcome = {
  /** `claim_error`: la base de datos falló al reservar (no es un fallo de envío); se cuenta aparte y, repetido, hace fallar la tarea. */
  status: "sent" | "none" | "failed" | "claim_error";
  /** Al menos una reserva se completó sin error en esta persona (la base respondió): corta la racha de errores de reserva. */
  claimedOk?: true;
  deferred: number;
  /** La persona llegó al tope diario: no se le reserva nada más en esta ejecución, en ninguna empresa. */
  suppressed?: true;
};

/** Etiqueta de quién añadió un plazo propio, ya neutralizada (nombre de otra persona = texto de usuario). null en los calculados. */
function addedByLabel(it: ReturnType<typeof buildItems>[number], r: ReminderRecipient): string | null {
  if (it.kind !== "custom") return null;
  const copy = calendarCopy(r.lang).item;
  const by = it.addedBy;
  if (!by || by.userId === null) return copy.own;
  if (by.userId === r.user_id) return copy.ownByYou;
  const name = cleanUserText(by.name, 40);
  return name ? copy.ownBy(name) : copy.ownByMember;
}

async function sendTo(deps: DeliverDeps, source: ReminderSource, r: ReminderRecipient, itemsFor: (lang: "en" | "es") => ReturnType<typeof buildItems>, baseUrl: string | undefined, suppressedUsers: ReadonlySet<string>): Promise<Outcome> {
  const store = deps.store;
  if (!store || !isValidAddress(r.email.trim())) return { status: "none", deferred: 0 };
  // El tope diario es por persona y tipo de correo, no por empresa: quien ya lo alcanzó en una empresa no reserva nada en las demás de esta ejecución.
  if (suppressedUsers.has(r.user_id)) return { status: "none", deferred: 0 };
  // Lo ya reservado para esta persona llega en `claimed` y se descarta sin llamar a la base: el coste por persona lo marcan los
  // plazos NUEVOS, no los cientos de avisos ya enviados (una empresa con muchos plazos propios no puede agotar el presupuesto).
  const already = new Set(r.claimed);
  const due = dueReminders(itemsFor(r.lang), r.prefs)
    .filter((it) => !already.has(reminderDedupeKey(source.entity.id, it)))
    // Los más cercanos primero: si hay más de lo que cabe, lo urgente sale hoy y el resto, mañana.
    .sort((a, b) => a.daysLeft - b.daysLeft || (a.id < b.id ? -1 : 1));
  if (due.length === 0) return { status: "none", deferred: 0 };
  const claimed: Claimed[] = [];
  const finish = (result: { status: "sent"; providerId: string } | { status: "failed" }) => Promise.all(claimed.map((c) => store.finish(c.id, result).catch(() => {})));
  let suppressed = false;
  let claimResponded = false;
  let attempts = 0;
  let deferred = 0;
  try {
    for (const [i, it] of due.entries()) {
      if (attempts >= PER_PERSON_CLAIMS) {
        deferred = due.length - i;
        break;
      }
      attempts++;
      const c = await store.claim({ userId: r.user_id, kind: "deadline_reminder", dedupeKey: reminderDedupeKey(source.entity.id, it), dailyMax: CLAIM_DAILY_MAX });
      claimResponded = true;
      if (c.outcome === "suppressed") {
        // Tope diario de la persona: el resto no cabe hoy, no se sigue llamando (una llamada por plazo sería trabajo perdido).
        deferred = due.length - i;
        suppressed = true;
        break;
      }
      if (c.outcome !== "claimed") continue; // ya avisado (otra ejecución a la vez): no se repite
      const copy = calendarCopy(r.lang);
      // Título, autor y modelo son texto de usuario: sin direcciones, controles ni invisibles, y sin URL que un cliente de correo enlace.
      claimed.push({
        id: c.id,
        item: { date: it.date, title: cleanUserText(it.title, 120), detail: it.model && it.period ? copy.item.modelLine(it.model, it.period) : null, daysLeft: it.daysLeft, addedBy: addedByLabel(it, r) },
      });
    }
  } catch {
    // La base de datos falló a mitad de las reservas: lo ya reservado de esta persona se anota como fallido (se reintenta) y se sigue con las demás.
    await finish({ status: "failed" });
    return { status: "claim_error", deferred, ...(suppressed ? { suppressed: true as const } : {}) };
  }
  const flag = { ...(suppressed ? { suppressed: true as const } : {}), ...(claimResponded ? { claimedOk: true as const } : {}) };
  if (claimed.length === 0) return { status: "none", deferred, ...flag };
  try {
    const email = renderDeadlineReminderEmail({ name: cleanUserText(r.name, 80) || null, company: cleanUserText(source.entity.legal_name, 120), items: claimed.map((c) => c.item) }, { lang: r.lang, ...(baseUrl ? { baseUrl } : {}) });
    // Una clave de idempotencia por envío: si un reintento repite uno que Resend ya aceptó, no sale dos veces.
    const res = await deps.send({ to: r.email.trim(), subject: email.subject, html: email.html, text: email.text, kind: "deadline_reminder", idempotencyKey: `ecc-dl-${claimed[0]!.id}` });
    await finish(res.status === "sent" ? { status: "sent", providerId: res.id } : { status: "failed" });
    return { status: res.status === "sent" ? "sent" : "failed", deferred, ...flag };
  } catch {
    await finish({ status: "failed" });
    return { status: "failed", deferred, ...flag };
  }
}

export function makeDeadlineRemindersJob(deps: Partial<ReminderJobDeps> = {}): CronJob {
  const deliver = deps.deliver ?? liveDeliver;
  const log = deps.log ?? ((l: string) => console.error(l));
  return {
    name: "deadline_reminders",
    timeoutMs: JOB_TIMEOUT_MS,
    async run(ctx: CronContext) {
      // Sin clave de servicio de Supabase el mantenimiento entero está mal configurado: se dice (como en las purgas).
      if (!ctx.db) throw new CronJobError("not_configured");
      const live = await deliver();
      // Sin Resend o sin registro de envíos no se envía nada (falla cerrado y en silencio, como el resto del correo, que ya lo anota
      // en su propio registro): ni siquiera se leen los datos de las personas.
      if (!live.isConfigured() || !live.store) return { count: 0 };
      const started = ctx.now();
      const today = todayInMadrid(new Date(started));
      // Recorrido circular desde un punto distinto cada día (ver startCursor): primero las empresas con id > inicio y luego las de id <= inicio.
      const start = startCursor(today);
      let wrapped = false;
      let cursor: string | null = start;
      let sent = 0;
      let failed = 0;
      let claimErrors = 0; // errores de la base de datos al reservar (no son fallos de envío)
      let claimErrorStreak = 0; // seguidos, sin ninguna reserva correcta entre medias
      let skipped = 0;
      let skippedRecipients = 0; // personas con datos que no cumplen la forma esperada: se descartan solas, no su empresa
      let deferred = 0; // avisos que no han cabido hoy (tope por persona o diario): se retoman en la siguiente ejecución
      let people = 0;
      const suppressedUsers = new Set<string>(); // personas que llegaron al tope diario en esta ejecución
      let stoppedEarly = false;
      outer: for (;;) {
        if (ctx.signal.aborted || ctx.now() - started > BUDGET_MS) {
          stoppedEarly = true;
          break;
        }
        const { data, error } = await ctx.db.rpc("deadline_reminder_sources", { p_after: cursor, p_limit: PAGE_SIZE }, ctx.signal);
        // El mensaje de PostgREST no se registra: solo el código.
        if (error) throw new CronJobError("db_error", typeof error.code === "string" && SQLSTATE_RE.test(error.code) ? { sqlstate: error.code } : undefined);
        const page = parseSources(data);
        if (!page) throw new CronJobError("bad_result");
        // En la vuelta, las empresas con id mayor que el inicio ya se contaron en la primera pasada.
        skipped += wrapped ? page.skippedIds.filter((id) => id !== null && id <= start).length : page.skipped;
        for (const source of page.sources) {
          // Segunda vuelta: solo hasta el punto de partida (lo de más allá ya se trató en la primera).
          if (wrapped && source.entity.id > start) break outer;
          skippedRecipients += source.droppedRecipients;
          const cache = new Map<"en" | "es", ReturnType<typeof buildItems>>();
          const itemsFor = (lang: "en" | "es") => cache.get(lang) ?? (cache.set(lang, buildItems(source, today, lang)), cache.get(lang)!);
          for (const r of source.recipients) {
            if (ctx.signal.aborted || ctx.now() - started > BUDGET_MS) {
              stoppedEarly = true;
              break outer;
            }
            people++;
            const out = await sendTo(live, source, r, itemsFor, deps.baseUrl, suppressedUsers);
            deferred += out.deferred;
            if (out.suppressed) suppressedUsers.add(r.user_id);
            if (out.status === "claim_error") {
              claimErrors++;
              // Lo ya reservado de esta persona se cerró como «failed» dentro de sendTo. Si la base falla siempre (función rota, permiso,
              // caída), seguir solo gastaría el presupuesto: se corta y la ejecución sale como error, no como 200 con ceros.
              if (++claimErrorStreak >= CLAIM_ERROR_STREAK_MAX) {
                log(`[cron] deadline_reminders sent=${sent} failed=${failed} claim_errors=${claimErrors} skipped_sources=${skipped} skipped_recipients=${skippedRecipients} people=${people} deferred=${deferred} stopped_early=${stoppedEarly} aborted=claim_errors`);
                throw new CronJobError("db_error");
              }
            } else if (out.claimedOk) claimErrorStreak = 0;
            if (out.status === "sent") sent++;
            else if (out.status === "failed") failed++;
          }
        }
        // Última página: menos de las pedidas. El cursor avanza siempre (aunque haya filas descartadas).
        const last = page.received < PAGE_SIZE || !page.cursor || page.cursor === cursor;
        if (last) {
          if (wrapped) break;
          wrapped = true;
          cursor = null;
          continue;
        }
        if (wrapped && page.cursor! > start) break;
        cursor = page.cursor;
      }
      // Solo contadores: ni correos ni nombres ni claves.
      if (failed > 0 || claimErrors > 0 || skipped > 0 || skippedRecipients > 0 || stoppedEarly || deferred > 0) log(`[cron] deadline_reminders sent=${sent} failed=${failed} claim_errors=${claimErrors} skipped_sources=${skipped} skipped_recipients=${skippedRecipients} people=${people} deferred=${deferred} stopped_early=${stoppedEarly}`);
      return { count: sent };
    },
  };
}

export const deadlineReminders: CronJob = makeDeadlineRemindersJob();
