import { authCopy } from "@/content/platform/auth-copy";
import { salesCopy } from "@/content/platform/sales-copy";
import { validateSale, type SaleField, type SaleRow } from "@/lib/app/sales-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { roleAtLeast, UUID_RE, type EntityRole } from "@/server/app/entity-core";

/**
 * Alta, edición y borrado de ventas manuales y borrado de importaciones de una empresa (unidad D7). Sin Next ni Supabase: las
 * funciones reciben los efectos como parámetro y se prueban con dobles (como `registrations-core.ts`).
 *
 * Reglas que hace cumplir (la base de datos las repite con RLS, GRANT por columna, `check` y disparadores; esto es la primera capa):
 *  - `entityId` explícito, comprobado contra la pertenencia y el rol (escritura: member, admin u owner; viewer solo lee), nunca la
 *    cookie de empresa activa;
 *  - solo se escriben filas `manual` sin importación: lo importado lo escribe `sales_import_commit` y se borra con su importación
 *    (la RLS de `oss_sales` no deja tocar otra cosa; el UPDATE o DELETE que no toca ninguna fila se informa como «no encontrado»);
 *  - toda consulta filtra por `entity_id` además de por `id`;
 *  - el importe, el mes y el país se validan aquí otra vez (`validateSale`), con el país de establecimiento de la propia empresa y el
 *    día de hoy en Madrid, no con lo que diga el navegador.
 */
export type SaleFailureCode = "sign_in" | "too_many" | "forbidden" | "not_found" | "invalid" | "duplicate" | "limit" | "failed";
export type SaleFailure = { ok: false; code: SaleFailureCode; field?: SaleField; message: string };
export type SaleResult = { ok: true } | SaleFailure;

const fail = (code: SaleFailureCode, message: string, field?: SaleField): SaleFailure => ({ ok: false, code, message, field });

/** Errores de PostgREST/Postgres que el formulario sabe explicar; el resto, «no se ha podido guardar». */
export function classifySaleError(error: unknown): "duplicate" | "limit" | "denied" | "other" {
  const e = (error && typeof error === "object" ? error : {}) as { message?: unknown; code?: unknown };
  const msg = typeof e.message === "string" ? e.message : "";
  if (e.code === "23505" || /oss_sales_unique|duplicate key/.test(msg)) return "duplicate";
  if (/hard_limit:oss_sales/.test(msg)) return "limit";
  if (e.code === "42501" || /row-level security|permission denied|privacy_not_accepted|terms_not_accepted/.test(msg)) return "denied";
  return "other";
}

export interface SalesDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene) y condiciones aceptadas. */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** Rol y país de establecimiento de ESA empresa, de `entity_members` con su propia sesión; null si no es miembro. */
  accessOf(entityId: string): Promise<{ role: EntityRole; country: string | null } | null>;
  /** AAAA-MM-DD en Madrid. */
  today(): string;
  insert(entityId: string, row: SaleRow): Promise<{ error: unknown | null }>;
  /** UPDATE con `.select("id")`: sin fila no hay éxito (RLS oculta las importadas y las de otra empresa). */
  update(entityId: string, id: string, row: SaleRow): Promise<{ error: unknown | null; data?: unknown[] | null }>;
  remove(entityId: string, id: string): Promise<{ error: unknown | null; data?: unknown[] | null }>;
  removeImport(entityId: string, id: string): Promise<{ error: unknown | null; data?: unknown[] | null }>;
}

const idOf = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);
const asRecord = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});

/** Comprobaciones comunes: sesión, límite, empresa y rol de escritura. Devuelve el id y el país de la empresa o el fallo. */
async function guard(deps: SalesDeps, raw: Record<string, unknown>): Promise<{ entityId: string; country: string | null } | SaleFailure> {
  const copy = authCopy(deps.lang);
  const sc = salesCopy(deps.lang).server;
  if (!deps.signedIn) return fail("sign_in", copy.server.signInAgain);
  if (!deps.allow()) return fail("too_many", copy.server.tooMany);
  const entityId = idOf(raw.entityId);
  if (!entityId) return fail("not_found", sc.notFound);
  let access: { role: EntityRole; country: string | null } | null;
  try {
    access = await deps.accessOf(entityId);
  } catch {
    return fail("failed", copy.server.failed);
  }
  if (!access) return fail("not_found", sc.notFound);
  if (!roleAtLeast(access.role, "member")) return fail("forbidden", sc.forbidden);
  return { entityId, country: access.country };
}

/** Crea (sin `id`) o edita (con `id`) una entrada manual de ventas. Valida de nuevo, en el servidor, lo que llega del navegador. */
export async function saveSaleCore(deps: SalesDeps, raw: unknown): Promise<SaleResult> {
  const copy = authCopy(deps.lang);
  const c = salesCopy(deps.lang);
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const checked = validateSale(input.values, { today: deps.today(), ownCountry: g.country });
  if (!checked.ok) return fail("invalid", c.errors[checked.code], checked.field);

  const editing = input.id !== undefined && input.id !== null && input.id !== "";
  const id = editing ? idOf(input.id) : null;
  if (editing && !id) return fail("not_found", c.server.notFound);

  let error: unknown = null;
  let rows: unknown[] | null | undefined;
  try {
    if (id) ({ error, data: rows } = await deps.update(g.entityId, id, checked.row));
    else ({ error } = await deps.insert(g.entityId, checked.row));
  } catch {
    error = true;
  }
  if (error) {
    switch (classifySaleError(error)) {
      case "duplicate":
        return fail("duplicate", c.server.duplicate, "country");
      case "limit":
        return fail("limit", c.server.limit);
      case "denied":
        return fail("forbidden", c.server.forbidden);
      default:
        return fail("failed", copy.server.failed);
    }
  }
  // Un UPDATE que no toca ninguna fila: ya no existe, es de otra empresa o viene de una importación (RLS).
  if (id && (!Array.isArray(rows) || rows.length === 0)) return fail("not_found", c.server.notFound);
  return { ok: true };
}

async function removeWith(deps: SalesDeps, raw: unknown, op: (entityId: string, id: string) => Promise<{ error: unknown | null; data?: unknown[] | null }>): Promise<SaleResult> {
  const copy = authCopy(deps.lang);
  const c = salesCopy(deps.lang);
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const id = idOf(input.id);
  if (!id) return fail("not_found", c.server.notFound);
  let error: unknown = null;
  let rows: unknown[] | null | undefined;
  try {
    ({ error, data: rows } = await op(g.entityId, id));
  } catch {
    error = true;
  }
  if (error) return classifySaleError(error) === "denied" ? fail("forbidden", c.server.forbidden) : fail("failed", copy.server.failed);
  return !Array.isArray(rows) || rows.length === 0 ? fail("not_found", c.server.notFound) : { ok: true };
}

/** Borra una entrada manual. Lo importado no se puede borrar desde aquí (el DELETE no toca ninguna fila). */
export const deleteSaleCore = (deps: SalesDeps, raw: unknown) => removeWith(deps, raw, deps.remove);

/** Borra una importación; sus ventas se van con ella (clave foránea `on delete cascade`). */
export const deleteImportCore = (deps: SalesDeps, raw: unknown) => removeWith(deps, raw, deps.removeImport);
