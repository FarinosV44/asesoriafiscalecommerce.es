import { authCopy } from "@/content/platform/auth-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { validateRegistration, type RegistrationField, type RegistrationRow } from "@/lib/app/registration-input";
import type { PlatformLang } from "@/lib/platform-lang";
import { roleAtLeast, UUID_RE, type EntityRole } from "./entity-core";

/**
 * Alta, edición y borrado de registros fiscales de una empresa (unidad D5). Sin Next ni Supabase: las funciones reciben los efectos
 * como parámetro y se prueban con dobles (como `entity-core.ts`).
 *
 * Reglas que hace cumplir (la base de datos las repite con RLS, GRANT por columna, `check` y disparadores; esto es la primera capa):
 *  - `entityId` explícito, comprobado contra la pertenencia y el rol (escritura: member, admin u owner; viewer solo lee), nunca la
 *    cookie de empresa activa;
 *  - el cliente solo escribe filas suyas o de terceros: `managed_by` y `representative` de ECC no se aceptan (RLS y
 *    `registrations_*`), y las filas de ECC no se pueden editar ni borrar desde aquí: el UPDATE/DELETE no toca ninguna fila y se
 *    informa de ello;
 *  - toda consulta filtra por `entity_id` además de por `id`.
 */

export type RegistrationFailureCode = "sign_in" | "too_many" | "forbidden" | "not_found" | "not_editable" | "invalid" | "duplicate" | "limit" | "has_documents" | "failed";
export type RegistrationFailure = { ok: false; code: RegistrationFailureCode; field?: RegistrationField; message: string };
export type RegistrationResult = { ok: true } | RegistrationFailure;

const fail = (code: RegistrationFailureCode, message: string, field?: RegistrationField): RegistrationFailure => ({ ok: false, code, message, field });

/** Errores de PostgREST/Postgres que el formulario sabe explicar; el resto, «no se ha podido guardar». */
export type RegistrationDbError = "duplicate" | "limit" | "denied" | "reserved_name" | "has_documents" | "other";

export function classifyRegistrationError(error: unknown): RegistrationDbError {
  const e = (error && typeof error === "object" ? error : {}) as { message?: unknown; code?: unknown };
  const msg = typeof e.message === "string" ? e.message : "";
  if (e.code === "23505" || /reg_unique|duplicate key/.test(msg)) return "duplicate";
  if (/hard_limit:country_registrations/.test(msg)) return "limit";
  if (/reg_names_not_ecc/.test(msg)) return "reserved_name";
  if (/registration_has_evidence_documents/.test(msg)) return "has_documents";
  if (e.code === "42501" || /row-level security|permission denied|privacy_not_accepted/.test(msg)) return "denied";
  return "other";
}

export interface SaveRegistrationDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene) y condiciones aceptadas. */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  /** Rol de la persona en ESA empresa, de `entity_members` con su propia sesión; null si no es miembro. */
  roleOf(entityId: string): Promise<EntityRole | null>;
  insert(entityId: string, row: RegistrationRow): Promise<{ error: unknown | null }>;
  /** UPDATE con `.select("id")`: sin fila no hay éxito (RLS oculta las de ECC y las de otra empresa). */
  update(entityId: string, id: string, row: RegistrationRow): Promise<{ error: unknown | null; data?: unknown[] | null }>;
  remove(entityId: string, id: string): Promise<{ error: unknown | null; data?: unknown[] | null }>;
}

const idOf = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/** Comprobaciones comunes: sesión, límite, empresa y rol de escritura. Devuelve el id de la empresa o el fallo. */
async function guard(deps: SaveRegistrationDeps, raw: Record<string, unknown>): Promise<{ entityId: string } | RegistrationFailure> {
  const copy = authCopy(deps.lang);
  const rc = registrationsCopy(deps.lang).server;
  if (!deps.signedIn) return fail("sign_in", copy.server.signInAgain);
  if (!deps.allow()) return fail("too_many", copy.server.tooMany);
  const entityId = idOf(raw.entityId);
  if (!entityId) return fail("not_found", rc.notFound);
  let role: EntityRole | null;
  try {
    role = await deps.roleOf(entityId);
  } catch {
    return fail("failed", copy.server.failed);
  }
  if (!role) return fail("not_found", rc.notFound);
  if (!roleAtLeast(role, "member")) return fail("forbidden", rc.forbidden);
  return { entityId };
}

const asRecord = (raw: unknown): Record<string, unknown> => (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});

/**
 * Crea (sin `id`) o edita (con `id`) un registro de la empresa. Valida de nuevo, en el servidor, lo que llega del navegador.
 * Un registro que gestiona o representa ECC no se puede editar: el UPDATE no devuelve fila y se contesta `not_editable`.
 */
export async function saveRegistrationCore(deps: SaveRegistrationDeps, raw: unknown): Promise<RegistrationResult> {
  const copy = authCopy(deps.lang);
  const rc = registrationsCopy(deps.lang).server;
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const checked = validateRegistration(input.values);
  if (!checked.ok) return fail("invalid", registrationsCopy(deps.lang).errors[checked.code], checked.field);

  const editing = input.id !== undefined && input.id !== null && input.id !== "";
  const id = editing ? idOf(input.id) : null;
  if (editing && !id) return fail("not_found", rc.notFound);

  let error: unknown = null;
  let rows: unknown[] | null | undefined;
  try {
    if (id) ({ error, data: rows } = await deps.update(g.entityId, id, checked.row));
    else ({ error } = await deps.insert(g.entityId, checked.row));
  } catch {
    error = true;
  }
  if (error) {
    switch (classifyRegistrationError(error)) {
      case "duplicate":
        return fail("duplicate", rc.duplicate, "kind");
      case "limit":
        return fail("limit", rc.limit);
      case "reserved_name":
        return fail("invalid", registrationsCopy(deps.lang).errors.name_reserved, checked.row.managed_by === "third_party" ? "managedByName" : "representativeName");
      case "denied":
        return fail("forbidden", rc.forbidden);
      default:
        return fail("failed", copy.server.failed);
    }
  }
  // Un UPDATE que no toca ninguna fila: la gestiona ECC (solo lectura para el cliente), o ya no existe.
  if (id && (!Array.isArray(rows) || rows.length === 0)) return fail("not_editable", rc.notEditable);
  return { ok: true };
}

/** Borra un registro de la empresa. Las filas de ECC no se pueden borrar desde aquí (el DELETE no toca ninguna fila). */
export async function deleteRegistrationCore(deps: SaveRegistrationDeps, raw: unknown): Promise<RegistrationResult> {
  const copy = authCopy(deps.lang);
  const rc = registrationsCopy(deps.lang).server;
  const input = asRecord(raw);
  const g = await guard(deps, input);
  if ("ok" in g) return g;
  const id = idOf(input.id);
  if (!id) return fail("not_found", rc.notFound);
  let error: unknown = null;
  let rows: unknown[] | null | undefined;
  try {
    ({ error, data: rows } = await deps.remove(g.entityId, id));
  } catch {
    error = true;
  }
  if (error) {
    const kind = classifyRegistrationError(error);
    if (kind === "denied") return fail("forbidden", rc.forbidden);
    if (kind === "has_documents") return fail("has_documents", rc.hasDocuments);
    return fail("failed", copy.server.failed);
  }
  return !Array.isArray(rows) || rows.length === 0 ? fail("not_editable", rc.notEditable) : { ok: true };
}
