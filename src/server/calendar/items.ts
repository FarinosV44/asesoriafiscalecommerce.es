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
  /** Solo plazos propios: quién lo añadió (`userId` de `created_by`; `name` solo en los paquetes de servicio, para los correos). */
  addedBy: { userId: string | null; name: string | null } | null;
};

/* ---------- Paquete leído de la base de datos ---------- */

/** Rango de fechas admitido: el mismo que los CHECK de la base de datos (`due_on` y fechas de los registros). */
export const DATE_RANGE = { min: "2000-01-01", max: "2100-12-31" } as const;
const ISO_DAY = z
  .string()
  .refine((s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s, "fecha")
  .refine((s) => s >= DATE_RANGE.min && s <= DATE_RANGE.max, "rango");

/**
 * Caracteres que un título de plazo propio no puede llevar: controles C0 y DEL, U+0085, separadores de línea y párrafo, marcas de
 * dirección e invisibles (los mismos rangos que `reg_names_single_line`; ZWNJ y ZWJ se admiten). Es la versión JavaScript del CHECK
 * `custom_deadlines_title_plain` de la migración del calendario: las dos deben decir lo mismo (lo comprueba tests/unit/calendar-items.test.ts).
 */
// eslint-disable-next-line no-control-regex
export const TITLE_FORBIDDEN = /[\u0001-\u001F\u007F\u0085\u2028\u2029\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\uFFF0-\uFFF8\u{1BCA0}-\u{1BCA3}\u{1D173}-\u{1D17A}\u{E0000}-\u{E0FFF}]/u;
/** Espacios en blanco al principio o al final (los que recorta `String.prototype.trim`). */
export const EDGE_SPACE = /^[\s\uFEFF]|[\s\uFEFF]$/;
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
  // Igual que los CHECK de la base de datos: de 1 a 120 caracteres, sin espacios en los extremos ni caracteres de control o invisibles.
  title: z.string().min(1).max(120).refine((s) => !EDGE_SPACE.test(s) && !TITLE_FORBIDDEN.test(s), "título"),
  due_on: ISO_DAY,
  country: COUNTRY.nullable(),
  done_at: z.string().nullable(),
  created_by: z.uuid().nullable().optional(),
  author: z.string().max(160).nullable().optional(),
});

const bundleSchema = z.object({ entity: entitySchema, registrations: z.array(z.unknown()), marks: z.array(z.unknown()), custom: z.array(z.unknown()) });

/** Fila que la base de datos devolvió pero que no pasa la validación: se omite del calendario y se avisa (no anula toda la empresa). */
export type RejectedCustom = { id: string; due: string | null; label: string };
export type CalendarBundle = {
  entity: z.infer<typeof entitySchema>;
  registrations: z.infer<typeof registrationSchema>[];
  marks: DeadlineMarkSnapshot[];
  custom: z.infer<typeof customSchema>[];
  /** Filas omitidas por no cumplir el formato esperado. `custom` solo lleva las que tienen un id borrable; el resto cuenta en `customOther`. */
  rejected: { custom: RejectedCustom[]; customOther: number; registrations: number };
};

/** Texto seguro para mostrar de una fila rechazada: sin los caracteres prohibidos, recortado a 60 caracteres y una sola línea. */
function rejectedLabel(title: unknown): string {
  if (typeof title !== "string") return "";
  const clean = title.replace(new RegExp(TITLE_FORBIDDEN.source, "gu"), "\uFFFD").replace(/\s+/g, " ").trim();
  return Array.from(clean).slice(0, 60).join("");
}

/**
 * Valida el paquete que devuelven `calendar_feed_resolve`, `deadline_reminder_sources` y la lectura con sesión (la base de datos no
 * es una frontera de confianza). La empresa mal formada anula el paquete (null: no se pinta nada a medias). Los registros, los
 * plazos propios y las marcas se validan FILA A FILA: una fila inválida se omite y se anota en `rejected` (para avisar en pantalla y
 * poder borrar el plazo propio), de modo que UNA fila mala no deja sin calendario, sin `.ics` ni sin recordatorios a toda la empresa.
 * Una marca con clave o estado desconocidos se descarta, así que ese plazo sale sin marcar (del lado seguro: uno de más, no uno oculto).
 */
export function parseBundle(raw: unknown): CalendarBundle | null {
  const p = bundleSchema.safeParse(raw);
  if (!p.success) return null;
  const marks: DeadlineMarkSnapshot[] = [];
  for (const m of p.data.marks) {
    const r = markSchema.safeParse(m);
    if (r.success) marks.push(r.data);
  }
  const registrations: z.infer<typeof registrationSchema>[] = [];
  let registrationsRejected = 0;
  for (const row of p.data.registrations) {
    const r = registrationSchema.safeParse(row);
    if (r.success) registrations.push(r.data);
    else registrationsRejected++;
  }
  const custom: z.infer<typeof customSchema>[] = [];
  const rejectedCustom: RejectedCustom[] = [];
  let customOther = 0;
  for (const row of p.data.custom) {
    const r = customSchema.safeParse(row);
    if (r.success) {
      custom.push(r.data);
      continue;
    }
    const o = (row ?? {}) as { id?: unknown; due_on?: unknown; title?: unknown };
    const id = z.uuid().safeParse(o.id);
    if (!id.success) {
      customOther++;
      continue;
    }
    const due = typeof o.due_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.due_on) ? o.due_on : null;
    rejectedCustom.push({ id: id.data, due, label: rejectedLabel(o.title) });
  }
  return { entity: p.data.entity, registrations, marks, custom, rejected: { custom: rejectedCustom, customOther, registrations: registrationsRejected } };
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
      items.push({ id: d.key, kind: "model", key: d.key, date: d.date, title: d.title, model: d.model, period: d.period, country: d.country, topic: topicOfKey(d.key), state, daysLeft: d.daysLeft, addedBy: null });
    }
  }
  for (const c of bundle.custom) {
    const daysLeft = daysBetween(today, c.due_on);
    const state: ItemState = c.done_at ? "done" : daysLeft < 0 ? "overdue" : daysLeft <= DEADLINE_SOON_DAYS ? "due_soon" : "open";
    items.push({ id: `custom-${c.id}`, kind: "custom", key: c.id, date: c.due_on, title: c.title, model: null, period: null, country: c.country, topic: "custom", state, daysLeft, addedBy: { userId: c.created_by ?? null, name: c.author ?? null } });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.model ?? "~").localeCompare(b.model ?? "~") || a.title.localeCompare(b.title));
}

/** Los abiertos con fecha entre hoy - `back` y hoy + `ahead` días (ambos incluidos; `daysLeft` ya cuenta desde hoy). */
export function itemsInWindow(items: readonly CalendarItem[], w: { back: number; ahead: number }): CalendarItem[] {
  return items.filter((i) => isOpen(i) && i.daysLeft >= -w.back && i.daysLeft <= w.ahead);
}
