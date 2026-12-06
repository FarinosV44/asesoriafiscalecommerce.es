import type { SupabaseClient } from "@supabase/supabase-js";
import { DbError } from "../db-errors";
import { ALERT_TOPICS, type AlertTopic } from "./items";
import type { CalendarRepo } from "./service";

/**
 * Repositorio del calendario sobre el cliente de Supabase DE SESIÓN de la persona: la RLS de `entities`, `country_registrations`,
 * `deadline_marks`, `custom_deadlines`, `deadline_alert_prefs` y `calendar_feed_tokens` es la autorización. Nunca el cliente con
 * service role (con él no habría RLS).
 *
 * `calendar_feed_tokens.token_hash` no se puede leer con la sesión (sin GRANT de select); se escribe con insert o update.
 */
type PgError = { code?: string; message?: string } | null;
type Res<T> = PromiseLike<{ data: T; error: PgError }>;
export interface Filterable extends Res<unknown> {
  eq(col: string, v: unknown): Filterable;
  in(col: string, v: readonly unknown[]): Filterable;
  range(from: number, to: number): Filterable;
  select(cols: string): Filterable;
  maybeSingle(): Res<Record<string, unknown> | null>;
  single(): Res<Record<string, unknown> | null>;
}
export interface SupabaseLike {
  from(table: string): {
    select(cols: string): Filterable;
    insert(row: Record<string, unknown> | Record<string, unknown>[]): Filterable;
    update(patch: Record<string, unknown>): Filterable;
    delete(): Filterable;
  };
}

function check<T>(res: { data: T; error: PgError }): T {
  if (res.error) throw new DbError(res.error.code, res.error.message ?? "");
  return res.data;
}

const ROWS = 1000; // el máximo por petición en Supabase por defecto; el calendario de una empresa queda muy por debajo

export function supabaseCalendarRepo(sessionClient: SupabaseClient | SupabaseLike): CalendarRepo {
  // El tipo genérico de SupabaseClient es demasiado profundo para comprobarlo estructuralmente (TS2589): se estrecha aquí.
  const db = sessionClient as unknown as SupabaseLike;
  return {
    async loadBundle(entityId) {
      const [entity, registrations, marks, custom] = await Promise.all([
        db.from("entities").select("id,legal_name,country_of_establishment,intra_eu_operations,intrastat_obliged,created_at").eq("id", entityId).maybeSingle(),
        db.from("country_registrations").select("id,country,kind,stream,status,granted_on,valid_until,representative").eq("entity_id", entityId).range(0, ROWS - 1),
        db.from("deadline_marks").select("deadline_key,state").eq("entity_id", entityId).range(0, ROWS - 1),
        db.from("custom_deadlines").select("id,title,due_on,country,done_at,created_by").eq("entity_id", entityId).range(0, ROWS - 1),
      ]);
      return { entity: check(entity), registrations: check(registrations), marks: check(marks), custom: check(custom) };
    },
    async deleteMark(entityId, key) {
      const rows = check(await db.from("deadline_marks").delete().eq("entity_id", entityId).eq("deadline_key", key).select("deadline_key")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
    async insertMark(entityId, key, state, calendarVersion) {
      check(await db.from("deadline_marks").insert({ entity_id: entityId, deadline_key: key, state, calendar_version: calendarVersion }));
    },
    async insertCustom(entityId, row) {
      const data = check(await db.from("custom_deadlines").insert({ entity_id: entityId, ...row }).select("id").single());
      if (!data || typeof data.id !== "string") throw new DbError(undefined, "sin fila devuelta");
      return { id: data.id };
    },
    async setCustomDone(entityId, id, doneAt) {
      const rows = check(await db.from("custom_deadlines").update({ done_at: doneAt }).eq("entity_id", entityId).eq("id", id).select("id")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
    async deleteCustom(entityId, id) {
      const rows = check(await db.from("custom_deadlines").delete().eq("entity_id", entityId).eq("id", id).select("id")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
    async savePrefs(entityId, userId, prefs) {
      // Solo los temas de plazos: los avisos de documentos y de vencimiento de registros (otras unidades) no se tocan.
      const off: AlertTopic[] = ALERT_TOPICS.filter((t) => !prefs.topics.includes(t));
      if (prefs.topics.length > 0) {
        // Actualizar y crear lo que falte (no upsert: la sesión solo puede actualizar days_before y lang, no la clave primaria).
        const updated = (check(await db.from("deadline_alert_prefs").update({ days_before: prefs.days, lang: prefs.lang }).eq("entity_id", entityId).eq("user_id", userId).in("topic", prefs.topics).select("topic")) as Array<{ topic?: unknown }> | null) ?? [];
        const have = new Set(updated.map((r) => r.topic));
        const missing = prefs.topics.filter((t) => !have.has(t));
        if (missing.length > 0) check(await db.from("deadline_alert_prefs").insert(missing.map((topic) => ({ entity_id: entityId, user_id: userId, topic, days_before: prefs.days, lang: prefs.lang }))));
      }
      if (off.length > 0) check(await db.from("deadline_alert_prefs").delete().eq("entity_id", entityId).eq("user_id", userId).in("topic", off));
    },
    async setFeedHash(entityId, userId, hash) {
      // Actualizar primero (rota el secreto y reinicia «último uso» por disparador); si no hay fila, crearla.
      const rows = check(await db.from("calendar_feed_tokens").update({ token_hash: hash }).eq("entity_id", entityId).eq("user_id", userId).select("entity_id")) as unknown[] | null;
      if (rows && rows.length) return;
      check(await db.from("calendar_feed_tokens").insert({ entity_id: entityId, user_id: userId, token_hash: hash }));
    },
    async deleteFeed(entityId, userId) {
      const rows = check(await db.from("calendar_feed_tokens").delete().eq("entity_id", entityId).eq("user_id", userId).select("entity_id")) as unknown[] | null;
      return Boolean(rows && rows.length);
    },
  };
}

/* ---------- Lecturas de la pantalla (no son operaciones del servicio) ---------- */

export interface PrefsView {
  /** Temas de plazos activos y la antelación (la mayor de los temas activos si difieren). */
  topics: AlertTopic[];
  days: number | null;
  lang: "en" | "es" | null;
}

/** Preferencias de recordatorio de la persona en la empresa (solo temas de plazos). Un error de lectura se propaga a `error.tsx`. */
export async function loadPrefs(sessionClient: SupabaseClient | SupabaseLike, entityId: string, userId: string): Promise<PrefsView> {
  const db = sessionClient as unknown as SupabaseLike;
  const rows = check(await db.from("deadline_alert_prefs").select("topic,days_before,lang").eq("entity_id", entityId).eq("user_id", userId)) as Array<{ topic?: unknown; days_before?: unknown; lang?: unknown }> | null;
  const topics: AlertTopic[] = [];
  let days: number | null = null;
  let lang: "en" | "es" | null = null;
  for (const r of rows ?? []) {
    if (typeof r.topic !== "string" || !(ALERT_TOPICS as readonly string[]).includes(r.topic)) continue;
    topics.push(r.topic as AlertTopic);
    if (typeof r.days_before === "number") days = Math.max(days ?? 0, r.days_before);
    if (r.lang === "en" || r.lang === "es") lang = r.lang;
  }
  return { topics: topics.sort(), days, lang };
}

export interface FeedView {
  active: boolean;
  createdAt: string | null;
  rotatedAt: string | null;
  lastUsedAt: string | null;
}

/** Estado del enlace .ics de la persona (sin el secreto ni su resumen: la sesión no puede leerlos). */
export async function loadFeedStatus(sessionClient: SupabaseClient | SupabaseLike, entityId: string, userId: string): Promise<FeedView> {
  const db = sessionClient as unknown as SupabaseLike;
  const row = check(await db.from("calendar_feed_tokens").select("created_at,rotated_at,last_used_at").eq("entity_id", entityId).eq("user_id", userId).maybeSingle());
  if (!row) return { active: false, createdAt: null, rotatedAt: null, lastUsedAt: null };
  const s = (v: unknown) => (typeof v === "string" ? v : null);
  return { active: true, createdAt: s(row.created_at), rotatedAt: s(row.rotated_at), lastUsedAt: s(row.last_used_at) };
}
