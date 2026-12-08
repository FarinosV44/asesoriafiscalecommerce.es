import type { SupabaseClient } from "@supabase/supabase-js";
import { VIES_WATCH_MAX } from "@/content/platform/vies-copy";
import { normaliseVat } from "@/lib/vies/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { DbError, failure, type DomainFailure, type DomainLog, type DomainResult } from "@/server/db-errors";

/**
 * Servicio de la Vigilancia VIES del área privada (D-097): leer, añadir y quitar los números vigilados de una empresa, con la sesión de la
 * persona (cliente de sesión, nunca la clave de servicio). La autorización es la RLS de `vies_watches` (lectura de miembros) y las funciones
 * `vies_watch_add` / `vies_watch_remove` de la base de datos (solo owner o admin, segundo factor, condiciones aceptadas, plan que incluye la
 * función y tope de 5 números vigentes por empresa). Este módulo valida la forma del número ANTES de llamar (misma regla que el comprobador
 * público) y traduce los errores de la base a resultados cerrados; del error de la base no sale ni su texto.
 *
 * Sin Next ni Supabase concretos en la lógica: recibe el repositorio, y se prueba con dobles.
 */
/** `rejected`: el VIES rechazó la forma del número; no se vuelve a consultar. */
export type WatchStatus = "active" | "not_active" | "rejected";

export interface WatchRow {
  id: string;
  country: string;
  number: string;
  status: WatchStatus | null;
  checkedAt: string | null;
  changedAt: string | null;
  previousStatus: WatchStatus | null;
}
export interface WatchCheckRow {
  watchId: string;
  status: WatchStatus;
  checkedAt: string;
}

export interface ViesWatchRepo {
  list(entityId: string): Promise<WatchRow[]>;
  history(watchIds: readonly string[]): Promise<WatchCheckRow[]>;
  add(entityId: string, country: string, number: string, lang: PlatformLang): Promise<string>;
  remove(entityId: string, id: string): Promise<boolean>;
}

export interface ViesWatchDeps {
  repo: ViesWatchRepo;
  lang: PlatformLang;
  log?: DomainLog;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isStatus = (v: unknown): v is WatchStatus => v === "active" || v === "not_active" || v === "rejected";

/** Lo que la pantalla enseña de cada número, con sus últimos resultados claros. */
export async function loadWatches(repo: ViesWatchRepo, entityId: string): Promise<{ rows: WatchRow[]; history: Map<string, WatchCheckRow[]> }> {
  const rows = await repo.list(entityId);
  const history = new Map<string, WatchCheckRow[]>();
  if (rows.length > 0) {
    for (const h of await repo.history(rows.map((r) => r.id))) {
      const list = history.get(h.watchId) ?? [];
      if (list.length < 10) list.push(h); // los 10 últimos de cada número (el repositorio ya los entrega del más nuevo al más viejo)
      history.set(h.watchId, list);
    }
  }
  return { rows, history };
}

/** Errores de forma → pista estable para la pantalla. */
const ISSUE_DETAIL = { empty: "empty", too_long: "format", bad_characters: "format", wrong_country_prefix: "prefix", bad_format: "format" } as const;

/**
 * Añade un número a la vigilancia de la empresa. La forma por país se valida aquí y la base de datos la repite (`vies_vat_format_ok`), con
 * rol, plan y topes. `plan_limit` con la pista `vigilancia_vies`: el plan no incluye la función; `limit`: ya hay 5 vigentes
 * (`vies_watches`) o 20 altas en el día (`vies_watch_adds`); `conflict`/`duplicate`: ya está.
 */
export async function addWatch(deps: ViesWatchDeps, input: { entityId: string; country: unknown; number: unknown }): Promise<DomainResult<{ id: string }>> {
  if (!UUID.test(input.entityId)) return { ok: false, error: "not_found" };
  const v = normaliseVat(input.country, input.number);
  if (!v.ok) return { ok: false, error: "invalid", detail: ISSUE_DETAIL[v.issue], fields: ["number"] };
  try {
    const id = await deps.repo.add(input.entityId.toLowerCase(), v.country, v.number, deps.lang);
    return { ok: true, data: { id } };
  } catch (e) {
    if (e instanceof Error && e.message.includes("vies_plan_required")) {
      deps.log?.({ op: "vies.add", error: "plan_limit" });
      return { ok: false, error: "plan_limit", detail: "vigilancia_vies" };
    }
    return failure("vies.add", e, deps.log);
  }
}

/** Quita un número de la vigilancia. Quitar nunca exige el plan: el cliente siempre puede dejar de vigilar. */
export async function removeWatch(deps: ViesWatchDeps, input: { entityId: string; id: string }): Promise<DomainResult<{ removed: boolean }>> {
  if (!UUID.test(input.entityId) || typeof input.id !== "string" || !UUID.test(input.id)) return { ok: false, error: "not_found" };
  try {
    const removed = await deps.repo.remove(input.entityId.toLowerCase(), input.id.toLowerCase());
    return removed ? { ok: true, data: { removed } } : { ok: false, error: "not_found" };
  } catch (e) {
    return failure("vies.remove", e, deps.log);
  }
}

/** ¿El fallo es el tope de números por empresa? */
export const isLimitFailure = (f: DomainFailure) => f.error === "limit" && f.detail === "vies_watches";

// --- Repositorio sobre el cliente de sesión de Supabase ---------------------------------------------------------------------------
type PgError = { code?: string; message?: string } | null;
type Res<T> = PromiseLike<{ data: T; error: PgError }>;
interface Chain extends Res<unknown> {
  eq(col: string, v: unknown): Chain;
  in(col: string, v: readonly unknown[]): Chain;
  order(col: string, o?: { ascending?: boolean }): Chain;
  limit(n: number): Chain;
}
interface SessionLike {
  from(table: string): { select(cols: string): Chain };
  rpc(fn: string, args: Record<string, unknown>): Res<unknown>;
}

function check<T>(res: { data: T; error: PgError }): T {
  if (res.error) throw new DbError(res.error.code, res.error.message ?? "");
  return res.data;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function supabaseViesWatchRepo(sessionClient: SupabaseClient | SessionLike): ViesWatchRepo {
  // El tipo genérico de SupabaseClient es demasiado profundo para comprobarlo estructuralmente (TS2589): se estrecha aquí.
  const db = sessionClient as unknown as SessionLike;
  return {
    async list(entityId) {
      const data = check(await db.from("vies_watches").select("id, country, vat_number, status, checked_at, status_changed_at, previous_status").eq("entity_id", entityId).order("created_at", { ascending: true }).limit(VIES_WATCH_MAX * 2));
      return (Array.isArray(data) ? data : []).flatMap((r: Record<string, unknown> | null) => {
        if (!r || typeof r !== "object") return [];
        const id = str(r.id);
        const country = str(r.country);
        const number = str(r.vat_number);
        if (!id || !country || !number) return [];
        return [{ id, country, number, status: isStatus(r.status) ? r.status : null, checkedAt: str(r.checked_at), changedAt: str(r.status_changed_at), previousStatus: isStatus(r.previous_status) ? r.previous_status : null }];
      });
    },
    async history(watchIds) {
      if (watchIds.length === 0) return [];
      const data = check(await db.from("vies_watch_checks").select("watch_id, status, checked_at").in("watch_id", watchIds).order("checked_at", { ascending: false }).limit(VIES_WATCH_MAX * 10));
      return (Array.isArray(data) ? data : []).flatMap((r: Record<string, unknown> | null) => {
        if (!r || typeof r !== "object") return [];
        const watchId = str(r.watch_id);
        const checkedAt = str(r.checked_at);
        return watchId && checkedAt && isStatus(r.status) ? [{ watchId, status: r.status, checkedAt }] : [];
      });
    },
    async add(entityId, country, number, lang) {
      const id = check(await db.rpc("vies_watch_add", { p_entity: entityId, p_country: country, p_number: number, p_lang: lang }));
      if (typeof id !== "string") throw new DbError(undefined, "respuesta sin id");
      return id;
    },
    async remove(entityId, id) {
      return check(await db.rpc("vies_watch_remove", { p_entity: entityId, p_id: id })) === true;
    },
  };
}
