import type { SupabaseClient } from "@supabase/supabase-js";
import { documentsCopy, type DocErrorCode } from "@/content/platform/documents-copy";
import { downloadFileName, parseDocumentMeta } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";
import { roleAtLeast, UUID_RE, type EntityRole } from "@/server/app/entity-core";

/**
 * Acciones de los documentos de la empresa (unidad D8, docs/APP-DESIGN.md §1.6), sin Next: reciben los efectos como parámetro y se
 * prueban con dobles (como `entity-core.ts`). Reglas que hacen cumplir:
 *  - cada acción recibe `entityId` explícito y comprueba la pertenencia y el rol (`access`), nunca la cookie de empresa activa;
 *  - la AUTORIZACIÓN de lo que se lee y se edita la deciden la RLS y las políticas de storage con la sesión de la persona; el servidor
 *    es el ÚNICO que escribe objetos del bucket (`DocumentWriter`, con la clave de servicio, solo tras comprobar sesión, 2FA, rol y
 *    límites con la sesión de la persona): el cliente no tiene INSERT ni DELETE en el bucket (D1 intacto);
 *  - ningún texto de la base de datos ni del almacenamiento llega a la pantalla: cada fallo se reduce a un `DocErrorCode`;
 *  - borrar es objeto primero y fila después (`document_delete` se niega mientras el objeto exista), y reintentable.
 */
export const DOCUMENTS_BUCKET = "entity-documents";
/** Vida de un enlace de descarga: lo justo para que el navegador empiece a bajar el archivo. */
export const SIGNED_URL_SECONDS = 60;

export type DocFailure = { ok: false; code: DocErrorCode; message: string; field?: "title" | "category" | "expiresOn" | "file" };

export interface DocAccess {
  supabase: SupabaseClient;
  userId: string;
  role: EntityRole;
}

/** Datos de la fila que da de alta `document_register` (solo service_role). `size` y `sha256` salen de los bytes que el servidor escribió. */
export interface DocumentRegistration {
  entityId: string;
  userId: string;
  path: string;
  title: string;
  category: string;
  mime: string;
  size: number;
  sha256: string;
  expiresOn: string | null;
}

/**
 * ÚNICO escritor de objetos del bucket (implementación: `storage-writer.ts`, con la clave de servicio). Sus operaciones no
 * comprueban permisos: quien las llama ya ha comprobado sesión, 2FA, pertenencia y rol con la sesión de la persona.
 */
export interface DocumentWriter {
  /** Escribe un objeto nuevo (sin sobrescribir). true si quedó guardado. */
  put(path: string, bytes: Uint8Array, contentType: string): Promise<boolean>;
  /** Quita el objeto. true solo si ya no está (se comprueba; `remove` no falla cuando no borra nada). */
  remove(path: string): Promise<boolean>;
  /** Alta de la fila: la base de datos exige que el objeto exista con ese tamaño. */
  register(r: DocumentRegistration): Promise<{ ok: true; id: string } | { ok: false; error: unknown }>;
}

export interface DocActionDeps {
  lang: PlatformLang;
  /** Escritor de objetos (clave de servicio); null si el servidor no la tiene configurada. */
  writer: DocumentWriter | null;
  /** Sesión verificada (con 2FA y condiciones aceptadas) y pertenencia a `entityId` con al menos ese rol; null si no se cumple algo. */
  access(entityId: unknown, minRole: EntityRole): Promise<DocAccess | null>;
  /** Límite por titular: true si se permite. */
  allow(userId: string): boolean;
}

export const docFail = (lang: PlatformLang, code: DocErrorCode, field?: DocFailure["field"]): DocFailure => ({ ok: false, code, message: documentsCopy(lang).errors[code], field });

/** Reduce un error de la base de datos o del almacenamiento a un código propio (el texto original no sale de aquí). */
export function classifyDocumentError(error: unknown): DocErrorCode {
  const e = (error && typeof error === "object" ? error : {}) as { message?: unknown; code?: unknown };
  const msg = typeof e.message === "string" ? e.message : "";
  if (/document_duplicate/.test(msg) || e.code === "23505") return "duplicate";
  if (/plan_limit:storageMb/.test(msg)) return "plan_limit";
  if (/hard_limit:documents/.test(msg)) return "count_limit";
  if (/hard_limit:storage/.test(msg)) return "storage_limit";
  if (/document_not_found/.test(msg)) return "not_found";
  if (/document_object_missing/.test(msg)) return "upload_failed";
  if (/document_retention_hold|document_evidence_locked|document_retention_locked/.test(msg)) return "locked";
  if (/document_forbidden/.test(msg) || e.code === "42501" || /permission denied/i.test(msg)) return "forbidden";
  return "failed";
}

/** Filas de `documents` con lo que hace falta para actuar (lo que RLS deja ver a esta persona). */
interface DocRow {
  id: string;
  entity_id: string;
  storage_path: string;
  title: string;
  mime_type: string;
  category: string;
  evidence: boolean;
  uploaded_by_staff: boolean;
  engagement_id: string | null;
}
const ROW_COLUMNS = "id,entity_id,storage_path,title,mime_type,category,evidence,uploaded_by_staff,engagement_id";
const RESERVED_CATEGORIES = ["engagement_letter", "payment_receipt", "mandate"];

const isRow = (r: unknown): r is DocRow => {
  const o = r as Record<string, unknown> | null;
  return !!o && typeof o.id === "string" && UUID_RE.test(o.id) && typeof o.storage_path === "string" && typeof o.title === "string" && typeof o.mime_type === "string";
};

/** Lo mismo que la política `documents_update` y que `document_delete`: lo que el cliente puede gestionar según su rol. */
export function clientCanManage(row: Pick<DocRow, "evidence" | "uploaded_by_staff" | "engagement_id" | "category">, role: EntityRole): boolean {
  if (row.evidence || row.uploaded_by_staff || !roleAtLeast(role, "member")) return false;
  return (row.engagement_id === null && !RESERVED_CATEGORIES.includes(row.category)) || roleAtLeast(role, "admin");
}

async function loadRow(supabase: SupabaseClient, entityId: string, documentId: string): Promise<DocRow | null | "error"> {
  try {
    const { data, error } = await supabase.from("documents").select(ROW_COLUMNS).eq("id", documentId).eq("entity_id", entityId).maybeSingle();
    if (error) return "error";
    return isRow(data) ? data : null;
  } catch {
    return "error";
  }
}

const idOf = (v: unknown): string | null => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : null);

/* ---------- Descarga ---------- */

export type DownloadResult = { ok: true; url: string } | DocFailure;

/**
 * Enlace de descarga de un documento de la empresa: lo pide quien tenga acceso de lectura (viewer o más), el documento se lee con la
 * sesión (RLS: otra empresa, o un documento del encargo para un member, no existe) y el enlace firmado dura un minuto y fuerza
 * `Content-Disposition: attachment` con un nombre seguro derivado del título y del tipo guardado, no del nombre original.
 */
export async function downloadDocumentCore(deps: DocActionDeps, raw: unknown): Promise<DownloadResult> {
  const { lang } = deps;
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const access = await deps.access(input.entityId, "viewer");
  if (!access) return docFail(lang, "sign_in");
  if (!deps.allow(access.userId)) return docFail(lang, "too_many");
  const id = idOf(input.documentId);
  if (!id) return docFail(lang, "not_found");
  const row = await loadRow(access.supabase, idOf(input.entityId)!, id);
  if (row === "error") return docFail(lang, "failed");
  if (!row) return docFail(lang, "not_found");
  try {
    const { data, error } = await access.supabase.storage.from(DOCUMENTS_BUCKET).createSignedUrl(row.storage_path, SIGNED_URL_SECONDS, { download: downloadFileName(row.title, row.mime_type) });
    if (error || !data?.signedUrl || !/^https?:\/\//.test(data.signedUrl)) return docFail(lang, "failed");
    return { ok: true, url: data.signedUrl };
  } catch {
    return docFail(lang, "failed");
  }
}

/* ---------- Borrado ---------- */

export type DeleteResult = { ok: true } | DocFailure;

/**
 * Borra un documento: primero el objeto del bucket y después la fila (`document_delete`). Si el objeto no se puede quitar, no se
 * toca la fila (nada cambia). Si el objeto ya no está (un intento anterior lo quitó) se sigue con la fila. Si la fila falla después
 * de quitar el objeto, se avisa y el reintento termina el trabajo: nunca queda un objeto visible sin su fila.
 */
export async function deleteDocumentCore(deps: DocActionDeps, raw: unknown): Promise<DeleteResult> {
  const { lang } = deps;
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const access = await deps.access(input.entityId, "member");
  if (!access) return docFail(lang, "sign_in");
  if (!deps.allow(access.userId)) return docFail(lang, "too_many");
  const id = idOf(input.documentId);
  if (!id) return docFail(lang, "not_found");
  const row = await loadRow(access.supabase, idOf(input.entityId)!, id);
  if (row === "error") return docFail(lang, "failed");
  if (!row) return docFail(lang, "not_found");
  if (!clientCanManage(row, access.role)) return docFail(lang, "locked");

  // El objeto lo quita el servidor (único escritor del bucket) y solo tras las comprobaciones de arriba, hechas con la sesión.
  if (!deps.writer) return docFail(lang, "unavailable");
  if (!(await deps.writer.remove(row.storage_path).catch(() => false))) return docFail(lang, "failed");
  try {
    const { error } = await access.supabase.rpc("document_delete", { p_document: row.id });
    if (error) {
      const code = classifyDocumentError(error);
      return docFail(lang, code === "not_found" || code === "locked" || code === "forbidden" ? code : "delete_partial");
    }
  } catch {
    return docFail(lang, "delete_partial");
  }
  return { ok: true };
}

/* ---------- Edición de los datos ---------- */

export type UpdateResult = { ok: true } | DocFailure;

/** Cambia nombre, categoría y caducidad de un documento. Solo lo que el cliente gestiona; la política `documents_update` lo repite. */
export async function updateDocumentCore(deps: DocActionDeps, raw: unknown): Promise<UpdateResult> {
  const { lang } = deps;
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const access = await deps.access(input.entityId, "member");
  if (!access) return docFail(lang, "sign_in");
  if (!deps.allow(access.userId)) return docFail(lang, "too_many");
  const id = idOf(input.documentId);
  if (!id) return docFail(lang, "not_found");
  const meta = parseDocumentMeta({ title: input.title, category: input.category, expiresOn: input.expiresOn }, "");
  if (!meta.ok) return docFail(lang, meta.code, meta.field);
  const row = await loadRow(access.supabase, idOf(input.entityId)!, id);
  if (row === "error") return docFail(lang, "failed");
  if (!row) return docFail(lang, "not_found");
  if (!clientCanManage(row, access.role)) return docFail(lang, "locked");
  let rows: unknown;
  try {
    const r = await access.supabase.from("documents").update({ title: meta.value.title, category: meta.value.category, expires_on: meta.value.expiresOn }).eq("id", row.id).eq("entity_id", row.entity_id).select("id");
    if (r.error) return docFail(lang, "failed");
    rows = r.data;
  } catch {
    return docFail(lang, "failed");
  }
  // Un UPDATE que no toca ninguna fila (la RLS la oculta) no es un guardado.
  return Array.isArray(rows) && rows.length > 0 ? { ok: true } : docFail(lang, "locked");
}
