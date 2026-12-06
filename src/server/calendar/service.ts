import { CALENDAR_VERSION } from "@/rules/calendar";
import { DEADLINE_KEY_PATTERN } from "@/rules/status";
import { DEADLINE_MARK_STATES } from "@/rules/registrations";
import { isCountryCode } from "@/lib/auth/company";
import { isPlatformLang, type PlatformLang } from "@/lib/platform-lang";
import { failure, type DomainLog, type DomainResult } from "../db-errors";
import { REMINDER_DAYS } from "@/content/platform/calendar-copy";
import { hashFeedToken } from "./feed-token";
import { ALERT_TOPICS, buildItems, DATE_RANGE, parseBundle, TITLE_FORBIDDEN, type AlertTopic } from "./items";

/**
 * Operaciones del calendario del área privada (unidad D6), sin Next ni Supabase: todo lo externo entra por `CalendarDeps`.
 *
 * Autorización: quien llama (las acciones de servidor) ya ha comprobado sesión, pertenencia y rol mínimo contra un `entityId`
 * explícito. Aquí el repositorio de producción (`supabase-repo.ts`) usa el cliente de SESIÓN de la persona, así que la RLS decide de
 * nuevo (marcas y plazos propios: owner, admin y member; recordatorios y enlace: solo los suyos). Una escritura denegada es
 * `forbidden`; una fila que no se ve es `not_found` (no se distingue «ajena» de «inexistente»). Del error de la base solo salen la
 * operación, el tipo y el SQLSTATE: nunca el mensaje.
 *
 * Marcas: la base no deja UPDATE a la persona (solo alta y borrado, APP-DESIGN §2.11), así que cambiar «presentado» por «no aplica» es
 * borrar y volver a escribir. Solo se marcan claves que el calendario de esta empresa calcula de verdad (no cualquier cadena con el
 * formato). Idempotente: repetir la misma marca deja la misma fila.
 */
export interface CalendarRepo {
  /** Paquete de datos de la empresa (entidad, registros, marcas y plazos propios) leído con la sesión; se valida con `parseBundle`. */
  loadBundle(entityId: string): Promise<unknown>;
  /** `true` si se borró una fila (las marcas del personal de ECC no se pueden borrar con la sesión de la persona). */
  deleteMark(entityId: string, key: string): Promise<boolean>;
  insertMark(entityId: string, key: string, state: "filed" | "not_applicable", calendarVersion: string): Promise<void>;
  insertCustom(entityId: string, row: { title: string; due_on: string; country: string | null }): Promise<{ id: string }>;
  /** `false` si no hay fila visible con ese id en esa empresa. */
  setCustomDone(entityId: string, id: string, doneAt: string | null): Promise<boolean>;
  deleteCustom(entityId: string, id: string): Promise<boolean>;
  /** Sustituye las preferencias de plazos de la persona en la empresa: upsert de los temas elegidos y borrado del resto. */
  savePrefs(entityId: string, userId: string, prefs: { topics: AlertTopic[]; days: number; lang: PlatformLang }): Promise<void>;
  setFeedHash(entityId: string, userId: string, hash: string): Promise<void>;
  deleteFeed(entityId: string, userId: string): Promise<boolean>;
}

export interface CalendarDeps {
  repo: CalendarRepo;
  /** Hoy en hora de Madrid, AAAA-MM-DD. */
  today(): string;
  now(): Date;
  /** ¿Incluye el plan de la empresa los avisos por correo (`avisos_correo`)? Comprobado en el servidor, nunca por el cliente. */
  canRemind(entityId: string): Promise<boolean>;
  /** Secreto nuevo del enlace .ics. */
  newToken(): string;
  log?: DomainLog;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const invalid = (...fields: string[]): DomainResult<never> => ({ ok: false, error: "invalid", fields });

/* ---------- Marcas de plazos del calendario ---------- */

export async function setDeadlineMark(deps: CalendarDeps, input: { entityId: string; key: string; state: "filed" | "not_applicable" | "open" }): Promise<DomainResult<{ state: string }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.key !== "string" || !DEADLINE_KEY_PATTERN.test(input.key)) return invalid("key");
  if (input.state !== "open" && !(DEADLINE_MARK_STATES as readonly string[]).includes(input.state)) return invalid("state");
  try {
    const bundle = parseBundle(await deps.repo.loadBundle(input.entityId));
    if (!bundle) return { ok: false, error: "not_found" };
    // Solo un plazo que el calendario calcula para esta empresa (con sus registros de hoy), no cualquier clave con el formato.
    if (!buildItems(bundle, deps.today(), "en").some((i) => i.kind === "model" && i.key === input.key)) return invalid("key");
    const existed = bundle.marks.some((m) => m.deadline_key === input.key);
    const removed = await deps.repo.deleteMark(input.entityId, input.key);
    // Una marca puesta por el personal de ECC no se puede borrar con la sesión (la RLS no la deja ver para borrar): se dice, no se
    // finge que se ha reabierto ni se intenta escribir encima.
    if (existed && !removed) return { ok: false, error: "forbidden", detail: "staff_mark" };
    if (input.state !== "open") await deps.repo.insertMark(input.entityId, input.key, input.state, CALENDAR_VERSION);
    return { ok: true, data: { state: input.state } };
  } catch (e) {
    return failure("calendar.mark", e, deps.log);
  }
}

/* ---------- Plazos propios ---------- */

const TITLE_MAX = 120;
// Para plazos nuevos, desde 2020 (la base de datos y el lector admiten desde 2000, por si hubiera filas antiguas).
const DATE_MIN = "2020-01-01";
const DATE_MAX = DATE_RANGE.max;

/** Título en una línea: sin controles ni invisibles, con los espacios en blanco juntados y sin espacios en los extremos (como exige la base). */
export const normalizeTitle = (raw: string): string =>
  raw
    .replace(/[\s\u0085\u2028\u2029]+/g, " ") // tabuladores, saltos y espacios raros: un espacio
    .replace(new RegExp(String.fromCharCode(0), "g"), "") // NUL: PostgreSQL no lo admite en texto
    .replace(new RegExp(TITLE_FORBIDDEN.source, "gu"), "") // controles, invisibles y marcas de dirección
    .replace(/\s+/g, " ")
    .trim();

const isRealDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s && s >= DATE_MIN && s <= DATE_MAX;

export async function addCustomDeadline(deps: CalendarDeps, input: { entityId: string; title: string; dueOn: string; country: string | null }): Promise<DomainResult<{ id: string }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.title !== "string") return invalid("title");
  if (typeof input.dueOn !== "string") return invalid("dueOn");
  if (input.country !== null && typeof input.country !== "string") return invalid("country");
  const title = normalizeTitle(input.title);
  if (title.length < 1 || title.length > TITLE_MAX) return invalid("title");
  if (!isRealDay(input.dueOn)) return invalid("dueOn");
  const country = input.country === null || input.country === "" ? null : input.country;
  if (country !== null && !isCountryCode(country)) return invalid("country");
  try {
    const row = await deps.repo.insertCustom(input.entityId, { title, due_on: input.dueOn, country });
    return { ok: true, data: { id: row.id } };
  } catch (e) {
    return failure("calendar.custom_add", e, deps.log);
  }
}

export async function setCustomDone(deps: CalendarDeps, input: { entityId: string; id: string; done: boolean }): Promise<DomainResult<{ done: boolean }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.id !== "string" || !UUID.test(input.id)) return invalid("id");
  try {
    const found = await deps.repo.setCustomDone(input.entityId, input.id, input.done ? deps.now().toISOString() : null);
    return found ? { ok: true, data: { done: input.done === true } } : { ok: false, error: "not_found" };
  } catch (e) {
    return failure("calendar.custom_done", e, deps.log);
  }
}

export async function deleteCustomDeadline(deps: CalendarDeps, input: { entityId: string; id: string }): Promise<DomainResult<{ deleted: boolean }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.id !== "string" || !UUID.test(input.id)) return invalid("id");
  try {
    const found = await deps.repo.deleteCustom(input.entityId, input.id);
    return found ? { ok: true, data: { deleted: true } } : { ok: false, error: "not_found" };
  } catch (e) {
    return failure("calendar.custom_delete", e, deps.log);
  }
}

/* ---------- Recordatorios por correo ---------- */

/**
 * Preferencias de recordatorio de la persona en la empresa. Activar exige el derecho `avisos_correo` del plan, comprobado aquí en el
 * servidor; desactivar (sin temas) se permite siempre, aunque el plan ya no lo incluya.
 */
export async function saveReminderPrefs(deps: CalendarDeps, input: { entityId: string; userId: string; topics: string[]; days: number; lang: PlatformLang }): Promise<DomainResult<{ topics: string[] }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.userId !== "string" || !UUID.test(input.userId)) return invalid("userId");
  if (!Array.isArray(input.topics) || !input.topics.every((t) => typeof t === "string" && (ALERT_TOPICS as readonly string[]).includes(t))) return invalid("topics");
  if (typeof input.days !== "number" || !(REMINDER_DAYS as readonly number[]).includes(input.days)) return invalid("days");
  if (!isPlatformLang(input.lang)) return invalid("lang");
  const topics = [...new Set(input.topics)].sort() as AlertTopic[];
  try {
    if (topics.length > 0 && !(await deps.canRemind(input.entityId))) return { ok: false, error: "forbidden", detail: "plan" };
    await deps.repo.savePrefs(input.entityId, input.userId, { topics, days: input.days, lang: input.lang });
    return { ok: true, data: { topics } };
  } catch (e) {
    return failure("calendar.prefs", e, deps.log);
  }
}

/* ---------- Enlace .ics ---------- */

/** Crea o sustituye el enlace de la persona: guarda solo el resumen del secreto y devuelve el secreto (se enseña una vez). */
export async function rotateFeed(deps: CalendarDeps, input: { entityId: string; userId: string }): Promise<DomainResult<{ token: string }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.userId !== "string" || !UUID.test(input.userId)) return invalid("userId");
  const token = deps.newToken();
  try {
    await deps.repo.setFeedHash(input.entityId, input.userId, hashFeedToken(token));
    return { ok: true, data: { token } };
  } catch (e) {
    return failure("calendar.feed_rotate", e, deps.log);
  }
}

export async function revokeFeed(deps: CalendarDeps, input: { entityId: string; userId: string }): Promise<DomainResult<{ revoked: boolean }>> {
  if (typeof input?.entityId !== "string" || !UUID.test(input.entityId)) return invalid("entityId");
  if (typeof input.userId !== "string" || !UUID.test(input.userId)) return invalid("userId");
  try {
    return { ok: true, data: { revoked: await deps.repo.deleteFeed(input.entityId, input.userId) } };
  } catch (e) {
    return failure("calendar.feed_revoke", e, deps.log);
  }
}
