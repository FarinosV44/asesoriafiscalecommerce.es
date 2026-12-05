import { createHash } from "node:crypto";
import type { DocErrorCode } from "@/content/platform/documents-copy";
import { detectFileKind, inspectPdf, KIND_EXT, KIND_MIME } from "@/lib/documents/file-type";
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES, parseDocumentMeta, titleFromFileName } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";
import { UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { classifyDocumentError, docFail, DOCUMENTS_BUCKET, type DocAccess, type DocFailure } from "./core";

/**
 * POST /api/app/upload/documentos/?entity=<uuid>: subida de UN documento a una empresa (multipart: `file`, `title`, `category`,
 * `expiresOn`). Va por una ruta y no por una acción de servidor porque el proxy copia en memoria el cuerpo de cada petición con un tope
 * (128 KB) y truncaría el archivo: esta ruta queda fuera del proxy (matcher de `src/proxy.ts`), así que TODA la guarda es de aquí.
 *
 * Orden: mismo origen (403, CSRF) → sesión con 2FA y condiciones, pertenencia a la empresa con rol member o superior (403) → límite
 * por titular (429) → multipart (415) → Content-Length (413) → subidas simultáneas en el proceso (503) → cuerpo leído en streaming con
 * tope (413) → archivo: vacío, tamaño, tipo REAL por sus primeros bytes y PDF por dentro (cifrado, contenido activo, flujos que no se
 * pueden revisar) → datos del formulario → almacenamiento del plan → hash → alta de la fila (`document_register`: rol, validación,
 * duplicado y topes en la base de datos) → objeto en el bucket (ruta `<entidad>/<uuid>.<ext>` construida aquí, nunca del cliente;
 * tipo guardado el verificado, no el declarado) → si el objeto falla, la fila se retira. Todo con la sesión de la persona: RLS y las
 * políticas de storage son la autorización. Ningún texto de la base de datos ni del almacenamiento sale en la respuesta.
 */
export interface UploadDeps {
  lang(): Promise<PlatformLang>;
  /** Mismo origen: el Origin de la petición es el propio sitio. */
  sameOrigin(req: Request): boolean;
  access(entityId: unknown, minRole: EntityRole): Promise<DocAccess | null>;
  allow(userId: string): boolean;
  /** Almacenamiento incluido en el plan de la empresa; `enforced` falso = sin límite de plan (los topes duros de la base de datos siguen). */
  storageLimit(access: DocAccess, entityId: string): Promise<{ enforced: boolean; limitMb: number | null }>;
  newId(): string;
}

const NO_STORE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;
const STATUS: Record<DocErrorCode, number> = {
  sign_in: 401,
  too_many: 429,
  not_found: 404,
  forbidden: 403,
  locked: 403,
  empty: 422,
  too_large: 413,
  bad_type: 415,
  pdf_encrypted: 422,
  pdf_active: 422,
  pdf_uninspectable: 422,
  duplicate: 409,
  plan_limit: 402,
  count_limit: 422,
  storage_limit: 422,
  title_required: 422,
  title_long: 422,
  category_invalid: 422,
  date_invalid: 422,
  unavailable: 503,
  upload_failed: 502,
  delete_partial: 502,
  failed: 500,
};

const respond = (f: DocFailure, extra: Record<string, string> = {}) => Response.json({ ok: false, code: f.code, message: f.message, field: f.field }, { status: STATUS[f.code], headers: { ...NO_STORE, ...extra } });

/** Lee el cuerpo en streaming y corta en cuanto supera `maxBytes` (no se fía de Content-Length). Null si lo supera. */
export async function readBytesCapped(req: Request, maxBytes: number): Promise<Uint8Array | null> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    buf.set(c, o);
    o += c.byteLength;
  }
  return buf;
}

/** Comprueba un archivo por sus bytes: vacío, tamaño, tipo real y, si es PDF, su interior. */
export function checkFile(bytes: Uint8Array): { ok: true; kind: NonNullable<ReturnType<typeof detectFileKind>> } | { ok: false; code: DocErrorCode } {
  if (bytes.byteLength === 0) return { ok: false, code: "empty" };
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, code: "too_large" };
  const kind = detectFileKind(bytes);
  if (!kind) return { ok: false, code: "bad_type" };
  if (kind === "pdf") {
    const pdf = inspectPdf(bytes);
    if (pdf.encrypted) return { ok: false, code: "pdf_encrypted" };
    if (pdf.active) return { ok: false, code: "pdf_active" };
    if (pdf.uninspectable) return { ok: false, code: "pdf_uninspectable" };
  }
  return { ok: true, kind };
}

/** Subidas en curso en este proceso (todas las cuentas): acota la memoria ante muchas a la vez (cada una retiene hasta 10 MB). */
export const MAX_UPLOADS_IN_FLIGHT = 4;
let inFlight = 0;
export const uploadsInFlight = () => inFlight;

export async function handleDocumentUpload(req: Request, deps: UploadDeps): Promise<Response> {
  const lang = await deps.lang();
  if (!deps.sameOrigin(req)) return respond(docFail(lang, "forbidden"));
  const entityParam = new URL(req.url).searchParams.get("entity");
  const entityId = entityParam && UUID_RE.test(entityParam) ? entityParam.toLowerCase() : null;
  const access = entityId ? await deps.access(entityId, "member") : null;
  if (!access || !entityId) return respond(docFail(lang, "forbidden"));
  if (!deps.allow(access.userId)) return respond(docFail(lang, "too_many"), { "Retry-After": "60" });
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) return respond(docFail(lang, "bad_type"));
  if (Number(req.headers.get("content-length") ?? 0) > MAX_REQUEST_BYTES) return respond(docFail(lang, "too_large"));
  if (inFlight >= MAX_UPLOADS_IN_FLIGHT) return respond(docFail(lang, "unavailable"), { "Retry-After": "5" });
  inFlight += 1;
  try {
    return await upload(req, deps, lang, access, entityId, contentType);
  } catch {
    return respond(docFail(lang, "failed"));
  } finally {
    inFlight -= 1;
  }
}

async function upload(req: Request, deps: UploadDeps, lang: PlatformLang, access: DocAccess, entityId: string, contentType: string): Promise<Response> {
  const body = await readBytesCapped(req, MAX_REQUEST_BYTES);
  if (body === null) return respond(docFail(lang, "too_large"));
  let form: FormData;
  try {
    form = await new Response(body as BodyInit, { headers: { "content-type": contentType } }).formData();
  } catch {
    return respond(docFail(lang, "failed"));
  }
  const file = form.get("file");
  if (!file || typeof file !== "object" || !("arrayBuffer" in file)) return respond(docFail(lang, "empty", "file"));
  const bytes = new Uint8Array(await (file as File).arrayBuffer());
  const check = checkFile(bytes);
  if (!check.ok) return respond(docFail(lang, check.code, "file"));

  const meta = parseDocumentMeta({ title: form.get("title"), category: form.get("category"), expiresOn: form.get("expiresOn") }, titleFromFileName((file as File).name));
  if (!meta.ok) return respond(docFail(lang, meta.code, meta.field));

  // Almacenamiento del plan: aviso claro antes de subir nada. La base de datos lo vuelve a exigir en `document_register`.
  const plan = await deps.storageLimit(access, entityId);
  if (plan.enforced && plan.limitMb !== null) {
    let used = 0;
    try {
      const { data, error } = await access.supabase.from("documents").select("size_bytes").eq("entity_id", entityId).limit(2000);
      if (error || !Array.isArray(data)) return respond(docFail(lang, "failed"));
      used = data.reduce((n, r) => n + (typeof r?.size_bytes === "number" ? r.size_bytes : 0), 0);
    } catch {
      return respond(docFail(lang, "failed"));
    }
    if (used + bytes.byteLength > plan.limitMb * 1024 * 1024) return respond(docFail(lang, "plan_limit"));
  }

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const path = `${entityId}/${deps.newId().toLowerCase()}.${KIND_EXT[check.kind]}`;
  const mime = KIND_MIME[check.kind];

  let id: unknown;
  try {
    const r = await access.supabase.rpc("document_register", {
      p_entity: entityId,
      p_path: path,
      p_title: meta.value.title,
      p_category: meta.value.category,
      p_mime: mime,
      p_size: bytes.byteLength,
      p_sha256: sha256,
      p_country: null,
      p_issued_on: null,
      p_expires_on: meta.value.expiresOn,
    });
    if (r.error) return respond(docFail(lang, classifyDocumentError(r.error)));
    id = r.data;
  } catch {
    return respond(docFail(lang, "failed"));
  }
  if (typeof id !== "string" || !UUID_RE.test(id)) return respond(docFail(lang, "failed"));

  let stored = false;
  try {
    const up = await access.supabase.storage.from(DOCUMENTS_BUCKET).upload(path, bytes, { contentType: mime, upsert: false, cacheControl: "0" });
    stored = !up.error;
  } catch {
    stored = false;
  }
  if (!stored) {
    // Sin objeto no hay documento: se retira la fila (un reintento si falla; si aun así queda, se puede borrar desde la lista).
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await access.supabase.rpc("document_delete", { p_document: id }).then((x) => x, () => ({ error: true }));
      if (!r.error) break;
    }
    return respond(docFail(lang, "upload_failed"));
  }
  return Response.json({ ok: true, id, title: meta.value.title }, { status: 201, headers: NO_STORE });
}
