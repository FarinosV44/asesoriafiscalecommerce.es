import { buildItems } from "@/server/calendar/items";
import { dueReminders, parseSources, reminderDedupeKey, type ReminderRecipient, type ReminderSource } from "@/server/calendar/reminders";
import { calendarCopy } from "@/content/platform/calendar-copy";
import { todayInMadrid } from "@/rules/today";
import type { DeliverDeps } from "@/server/email/deliver";
import { isValidAddress } from "@/server/email/resend";
import { renderDeadlineReminderEmail, type ReminderEmailItem } from "@/server/email/templates";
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
export const BUDGET_MS = 70_000;
/** Tope propio del trabajo: la concesión (src/server/cron/lease.ts) suma los topes de todos los trabajos. */
export const JOB_TIMEOUT_MS = 85_000;
const PAGE_SIZE = 25;
const CLAIM_DAILY_MAX = 50; // el máximo que admite email_log_claim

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

async function sendTo(deps: DeliverDeps, source: ReminderSource, r: ReminderRecipient, itemsFor: (lang: "en" | "es") => ReturnType<typeof buildItems>, baseUrl: string | undefined): Promise<"sent" | "none" | "failed"> {
  const store = deps.store;
  if (!store || !isValidAddress(r.email.trim())) return "none";
  const due = dueReminders(itemsFor(r.lang), r.prefs);
  if (due.length === 0) return "none";
  const claimed: Claimed[] = [];
  for (const it of due) {
    const c = await store.claim({ userId: r.user_id, kind: "deadline_reminder", dedupeKey: reminderDedupeKey(source.entity.id, it), dailyMax: CLAIM_DAILY_MAX });
    if (c.outcome !== "claimed") continue; // ya avisado (o suprimido por el tope diario): no se repite
    const copy = calendarCopy(r.lang);
    claimed.push({ id: c.id, item: { date: it.date, title: it.title, detail: it.model && it.period ? copy.item.modelLine(it.model, it.period) : null, daysLeft: it.daysLeft } });
  }
  if (claimed.length === 0) return "none";
  const finish = (result: { status: "sent"; providerId: string } | { status: "failed" }) => Promise.all(claimed.map((c) => store.finish(c.id, result).catch(() => {})));
  try {
    const email = renderDeadlineReminderEmail({ name: r.name, company: source.entity.legal_name, items: claimed.map((c) => c.item) }, { lang: r.lang, ...(baseUrl ? { baseUrl } : {}) });
    // Una clave de idempotencia por envío: si un reintento repite uno que Resend ya aceptó, no sale dos veces.
    const res = await deps.send({ to: r.email.trim(), subject: email.subject, html: email.html, text: email.text, kind: "deadline_reminder", idempotencyKey: `ecc-dl-${claimed[0]!.id}` });
    await finish(res.status === "sent" ? { status: "sent", providerId: res.id } : { status: "failed" });
    return res.status === "sent" ? "sent" : "failed";
  } catch {
    await finish({ status: "failed" });
    return "failed";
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
      let cursor: string | null = null;
      let sent = 0;
      let failed = 0;
      let skipped = 0;
      for (;;) {
        if (ctx.signal.aborted || ctx.now() - started > BUDGET_MS) break;
        const { data, error } = await ctx.db.rpc("deadline_reminder_sources", { p_after: cursor, p_limit: PAGE_SIZE }, ctx.signal);
        // El mensaje de PostgREST no se registra: solo el código.
        if (error) throw new CronJobError("db_error", typeof error.code === "string" && SQLSTATE_RE.test(error.code) ? { sqlstate: error.code } : undefined);
        const page = parseSources(data);
        if (!page) throw new CronJobError("bad_result");
        skipped += page.skipped;
        for (const source of page.sources) {
          const cache = new Map<"en" | "es", ReturnType<typeof buildItems>>();
          const itemsFor = (lang: "en" | "es") => cache.get(lang) ?? (cache.set(lang, buildItems(source, today, lang)), cache.get(lang)!);
          for (const r of source.recipients) {
            if (ctx.signal.aborted || ctx.now() - started > BUDGET_MS) break;
            const out = await sendTo(live, source, r, itemsFor, deps.baseUrl);
            if (out === "sent") sent++;
            else if (out === "failed") failed++;
          }
        }
        // Última página: menos de las pedidas. El cursor avanza siempre (aunque haya filas descartadas).
        if (page.received < PAGE_SIZE || !page.cursor || page.cursor === cursor) break;
        cursor = page.cursor;
      }
      if (failed > 0 || skipped > 0) log(`[cron] deadline_reminders sent=${sent} failed=${failed} skipped_sources=${skipped}`);
      return { count: sent };
    },
  };
}

export const deadlineReminders: CronJob = makeDeadlineRemindersJob();
