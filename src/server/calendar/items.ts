import { z } from "zod";
import { DEADLINE_KEY_PATTERN, DEADLINE_SOON_DAYS, OVERDUE_LOOKBACK_DAYS, personalCalendar, type DeadlineMarkSnapshot, type EntitySnapshot, type RegistrationSnapshot } from "@/rules/status";
import { DEADLINE_MARK_STATES, EPR_STREAMS, REGISTRATION_KINDS, REGISTRATION_STATUSES, REPRESENTATIVES } from "@/rules/registrations";
import type { Lang } from "@/rules/status-text";
import { ALERT_TOPICS, type AlertTopic } from "@/content/platform/calendar-copy";

/**
 * Plazos de una empresa para el calendario del área privada (unidad D6): une los plazos del calendario personal (D2,
 * `personalCalendar` sobre `calendar.ts`) y los plazos propios (`custom_deadlines`, D1), con su estado. Módulo PURO (sin Next, Supabase
 * ni E/S; `today` inyectado) que usan las tres salidas de D6: la pantalla, el `.ics` y los recordatorios por correo, para que las tres
 * cuenten lo mismo.
 *
 * El calendario solo calcula modelos españoles (los de la AEAT): los de otros países los lleva quien gestiona allí los registros, y
 * la persona puede añadirlos como plazo propio. Nada de lo que sale de aquí es una declaración: es una estimación según los datos
 * introducidos (docs/APP-DESIGN.md §4.7).
 */

// Temas de aviso (prefijo de la clave del plazo y «custom»): viven en el texto del calendario para que el cliente los use sin arrastrar zod.
export { ALERT_TOPICS, type AlertTopic };

export function topicOfKey(key: string): AlertTopic {
  const prefix = key.split("-")[0];
  return (ALERT_TOPICS as readonly string[]).includes(prefix) ? (prefix as AlertTopic) : "custom";
}

export type ItemState = "open" | "due_soon" | "overdue" | "filed" | "not_applicable" | "done";

export type CalendarItem = {
  /** Identificador estable para el DOM y el `.ics`: la clave del plazo o el uuid del propio. */
  id: string;
  kind: "model" | "custom";
  /** Clave de `Deadline.key` (modelo) o uuid de `custom_deadlines` (propio). */
  key: string;
  /** AAAA-MM-DD. */
  date: string;
  title: string;
  /** «369», «349», «Intrastat»… (solo modelos). */
  model: string | null;
  /** «1T 2027» (solo modelos). */
  period: string | null;
  /** ISO de 2 letras (ES para los modelos; el país elegido, o null, para los propios). */
  country: string | null;
  topic: AlertTopic;
  state: ItemState;
  /** Días hasta la fecha (negativo si ya pasó). */
  daysLeft: number;
};

/* ---------- Paquete leído de la base de datos ---------- */

const ISO_DAY = z.string().refine((s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s, "fecha");
const COUNTRY = z.string().regex(/^[A-Z]{2}$/);

const entitySchema = z.object({
  id: z.uuid(),
  legal_name: z.string().min(1).max(160),
  country_of_establishment: COUNTRY,
  intra_eu_operations: z.boolean().nullable(),
  intrastat_obliged: z.boolean().nullable(),
  created_at: z.string().nullable().optional(),
});
const registrationSchema = z.object({
  id: z.uuid(),
  country: COUNTRY,
  kind: z.enum(REGISTRATION_KINDS),
  stream: z.enum(EPR_STREAMS).nullable(),
  status: z.enum(REGISTRATION_STATUSES),
  granted_on: ISO_DAY.nullable(),
  valid_until: ISO_DAY.nullable(),
  representative: z.enum(REPRESENTATIVES),
});
const markSchema = z.object({ deadline_key: z.string().regex(DEADLINE_KEY_PATTERN), state: z.enum(DEADLINE_MARK_STATES) });
const customSchema = z.object({
  id: z.uuid(),
  // Igual que el check de la base de datos (text_caps): sin espacios en los extremos y de 1 a 120 caracteres.
  title: z.string().min(1).max(120).refine((s) => s === s.trim(), "recortado"),
  due_on: ISO_DAY,
  country: COUNTRY.nullable(),
  done_at: z.string().nullable(),
});

const bundleSchema = z.object({ entity: entitySchema, registrations: z.array(registrationSchema), marks: z.array(z.unknown()), custom: z.array(customSchema) });

export type CalendarBundle = {
  entity: z.infer<typeof entitySchema>;
  registrations: z.infer<typeof registrationSchema>[];
  marks: DeadlineMarkSnapshot[];
  custom: z.infer<typeof customSchema>[];
};

/**
 * Valida el paquete que devuelven `calendar_feed_resolve` y `deadline_reminder_sources` (la base de datos no es una frontera de
 * confianza). Entidad, registros o plazos propios mal formados anulan el paquete (null: no se pinta nada a medias); una marca con
 * clave o estado desconocidos se descarta, así que ese plazo sale sin marcar (del lado seguro: un plazo de más, no uno oculto).
 */
export function parseBundle(raw: unknown): CalendarBundle | null {
  const p = bundleSchema.safeParse(raw);
  if (!p.success) return null;
  const marks: DeadlineMarkSnapshot[] = [];
  for (const m of p.data.marks) {
    const r = markSchema.safeParse(m);
    if (r.success) marks.push(r.data);
  }
  return { entity: p.data.entity, registrations: p.data.registrations, marks, custom: p.data.custom };
}

/* ---------- Estado de cada plazo ---------- */

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

/** Abierto = ni presentado, ni hecho, ni marcado «no aplica». */
export const isOpen = (i: Pick<CalendarItem, "state">): boolean => i.state === "open" || i.state === "due_soon" || i.state === "overdue";

const STATE_OF_PERSONAL = { filed: "filed", not_applicable: "not_applicable", upcoming: "open", due_soon: "due_soon", overdue_unconfirmed: "overdue" } as const;

/**
 * Todos los plazos de la empresa entre el año anterior y el siguiente al de `today`, ordenados por fecha. Los vencidos sin
 * confirmar de hace más de `OVERDUE_LOOKBACK_DAYS` no salen (como en el semáforo); los marcados salen siempre.
 */
export function buildItems(bundle: CalendarBundle, today: string, lang: Lang): CalendarItem[] {
  const entity: EntitySnapshot = {
    country_of_establishment: bundle.entity.country_of_establishment,
    // El calendario no usa el perfil de cumplimiento: no se lee de la base de datos (nada que revalidar).
    compliance_profile: null,
    intra_eu_operations: bundle.entity.intra_eu_operations,
    intrastat_obliged: bundle.entity.intrastat_obliged,
    created_at: bundle.entity.created_at ?? null,
  };
  const registrations: RegistrationSnapshot[] = bundle.registrations;
  const year = Number(today.slice(0, 4));
  const seen = new Set<string>();
  const items: CalendarItem[] = [];
  for (const y of [year - 1, year, year + 1]) {
    for (const d of personalCalendar(y, entity, registrations, bundle.marks, today, lang)) {
      if (seen.has(d.key)) continue;
      seen.add(d.key);
      const state = STATE_OF_PERSONAL[d.state];
      if (state === "overdue" && d.daysLeft < -OVERDUE_LOOKBACK_DAYS) continue;
      items.push({ id: d.key, kind: "model", key: d.key, date: d.date, title: d.title, model: d.model, period: d.period, country: d.country, topic: topicOfKey(d.key), state, daysLeft: d.daysLeft });
    }
  }
  for (const c of bundle.custom) {
    const daysLeft = daysBetween(today, c.due_on);
    const state: ItemState = c.done_at ? "done" : daysLeft < 0 ? "overdue" : daysLeft <= DEADLINE_SOON_DAYS ? "due_soon" : "open";
    items.push({ id: `custom-${c.id}`, kind: "custom", key: c.id, date: c.due_on, title: c.title, model: null, period: null, country: c.country, topic: "custom", state, daysLeft });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.model ?? "~").localeCompare(b.model ?? "~") || a.title.localeCompare(b.title));
}

/** Los abiertos con fecha entre hoy - `back` y hoy + `ahead` días (ambos incluidos; `daysLeft` ya cuenta desde hoy). */
export function itemsInWindow(items: readonly CalendarItem[], w: { back: number; ahead: number }): CalendarItem[] {
  return items.filter((i) => isOpen(i) && i.daysLeft >= -w.back && i.daysLeft <= w.ahead);
}
