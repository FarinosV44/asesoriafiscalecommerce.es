import { z } from "zod";
import { ALERT_TOPICS, isOpen, parseBundle, type AlertTopic, type CalendarBundle, type CalendarItem } from "./items";

/**
 * Selección pura de los recordatorios de plazos (unidad D6): qué datos devuelve `deadline_reminder_sources`, qué plazos tocan a cada
 * persona y la clave de idempotencia de cada aviso. Sin E/S ni reloj (los plazos ya llevan `daysLeft` desde `today`).
 *
 * Regla: un plazo abierto se recuerda cuando faltan `days` días o menos (y aún no ha vencido) para su tema. Como la reserva en
 * `email_log` es única por persona y plazo, el aviso sale UNA vez aunque la tarea se ejecute varias veces al día o falle un día (el
 * siguiente lo recoge), y no vuelve a salir al cambiar de día. Si la persona cambia la fecha de un plazo propio, el aviso es nuevo
 * (la fecha va en la clave).
 */
export type ReminderRecipient = {
  user_id: string;
  email: string;
  name: string | null;
  lang: "en" | "es";
  prefs: Array<{ topic: AlertTopic; days: number }>;
  /** Claves de aviso YA reservadas para esta persona y empresa (últimos 90 días, de `email_log`): la tarea no vuelve a reservarlas. */
  claimed: string[];
};
export type ReminderSource = CalendarBundle & {
  recipients: ReminderRecipient[];
  /** Destinatarios de esta empresa descartados por no cumplir la forma esperada (solo para el recuento del registro). */
  droppedRecipients: number;
};

const recipientSchema = z.object({
  user_id: z.uuid(),
  email: z.string().min(3).max(254),
  name: z.string().max(120).nullable(),
  lang: z.enum(["en", "es"]),
  prefs: z.array(z.object({ topic: z.enum(ALERT_TOPICS), days: z.number().int().min(0).max(60) })).min(1).max(ALERT_TOPICS.length),
  claimed: z.array(z.string().max(200)).max(600).optional().default([]),
});

/**
 * Valida la respuesta de `deadline_reminder_sources`. `cursor` es el id de la última empresa recibida (aunque esté mal formada: el
 * cursor avanza siempre, para que una fila corrupta no bloquee las siguientes), `skipped` cuenta las empresas descartadas.
 * Los destinatarios se validan UNO A UNO: el que no cumple se descarta (`skippedRecipients`) y la empresa y los demás se conservan;
 * así una persona con datos raros no deja sin aviso a todo su equipo. `null` si la respuesta no es una lista.
 */
export function parseSources(raw: unknown): {
  sources: ReminderSource[];
  skipped: number;
  skippedRecipients: number;
  skippedIds: Array<string | null>;
  cursor: string | null;
  received: number;
} | null {
  if (!Array.isArray(raw)) return null;
  const sources: ReminderSource[] = [];
  let skipped = 0;
  let skippedRecipients = 0;
  const skippedIds: Array<string | null> = [];
  let cursor: string | null = null;
  for (const row of raw) {
    const id = (row as { entity?: { id?: unknown } } | null)?.entity?.id;
    if (typeof id === "string") cursor = id;
    const bundle = parseBundle(row);
    const rawRecipients = (row as { recipients?: unknown } | null)?.recipients;
    if (!bundle || !Array.isArray(rawRecipients)) {
      skipped++;
      skippedIds.push(typeof id === "string" ? id : null);
      continue;
    }
    const recipients: ReminderRecipient[] = [];
    let dropped = 0;
    for (const one of rawRecipients) {
      const parsed = recipientSchema.safeParse(one);
      if (parsed.success) recipients.push(parsed.data);
      else dropped++;
    }
    skippedRecipients += dropped;
    sources.push({ ...bundle, recipients, droppedRecipients: dropped });
  }
  return { sources, skipped, skippedRecipients, skippedIds, cursor, received: raw.length };
}

/** Plazos que tocan a quien tiene estas preferencias: abiertos, de un tema activo y con `0 <= días que faltan <= días de antelación`. */
export function dueReminders(items: readonly CalendarItem[], prefs: ReadonlyArray<{ topic: string; days: number }>): CalendarItem[] {
  const days = new Map(prefs.map((p) => [p.topic, p.days]));
  return items.filter((i) => {
    const d = days.get(i.topic);
    return d !== undefined && isOpen(i) && i.daysLeft >= 0 && i.daysLeft <= d;
  });
}

/** Clave de idempotencia de un aviso (única por persona en `email_log`): empresa, plazo y su fecha. Sin datos personales. */
export const reminderDedupeKey = (entityId: string, item: Pick<CalendarItem, "id" | "date">): string => `dl:${entityId}:${item.id}:${item.date}`;
