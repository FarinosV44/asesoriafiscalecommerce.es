import { createHash } from "node:crypto";
import type { DocErrorCode } from "@/content/platform/documents-copy";
import { detectFileKind, KIND_EXT, KIND_MIME } from "@/lib/documents/file-type";
import type { PdfInfo } from "@/lib/documents/pdf-scan";
import { tooManyParts } from "@/lib/http/multipart-guard";
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES, parseDocumentMeta, titleFromFileName } from "@/lib/documents/rules";
import type { PlatformLang } from "@/lib/platform-lang";
import { UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { classifyDocumentError, docFail, type DocAccess, type DocFailure, type DocumentWriter } from "./core";
import { inspectPdf } from "./pdf-inspect";

/**
 * POST /api/app/upload/documentos/?entity=<uuid>: subida de UN documento a una empresa (multipart: `file`, `title`, `category`,
 * `expiresOn`). Va por una ruta y no por una acción de servidor porque el proxy copia en memoria el cuerpo de cada petición con un tope
 * (128 KB) y truncaría el archivo: esta ruta queda fuera del proxy (matcher de `src/proxy.ts`), así que TODA la guarda es de aquí.
 *
 * Orden: mismo origen (403, CSRF) → sesión con 2FA y condiciones, pertenencia a la empresa con rol member o superior (403) → límite
 * por titular (429) → multipart (415) → Content-Length (413) → subidas simultáneas de la persona (429) y del proceso (503) → cuerpo
 * leído en streaming con tope de bytes y plazo (413 / 408) → archivo: vacío, tamaño, tipo REAL por sus primeros bytes y PDF por
 * dentro en un hilo con plazo (cifrado, contenido activo, lo que no se puede revisar) → datos del formulario → almacenamiento del plan
 * → hash → duplicado → el SERVIDOR escribe el objeto en el bucket (único escritor, clave de servicio; ruta `<empresa>/<uuid>.<ext>`
 * construida aquí, nunca del cliente; tipo guardado el verificado, no el declarado) → alta de la fila con `document_register`, que
 * comprueba en la base de datos que el objeto existe con el tamaño escrito → si el alta falla, se mira si la fila existe de todos
 * modos (el alta pudo hacerse y perderse la respuesta, H7): si existe, la subida cuenta como hecha; si no, el objeto se retira
 * (y si no se puede saber, se deja: un objeto sin fila es invisible y lo barrerá el barrido de huérfanos, pero uno con fila no se pierde).
 * Ningún texto de la base de datos ni del almacenamiento sale en la respuesta.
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
  /**
   * Fábrica del escritor de objetos (clave de servicio): se llama DESPUÉS de origen, sesión, rol, límites y cabeceras, nunca antes.
   * Devuelve null si el servidor no la tiene: la subida no está disponible.
   */
  writer(): DocumentWriter | null;
  /** IP del cliente para el tope de subidas simultáneas por IP (H5); null si no hay una identificable (entonces solo valen los demás topes). */
  ip?(req: Request): string | null;
  /** Plazos de lectura del cuerpo (por defecto `READ_LIMITS`); las pruebas los acortan. */
  readLimits?: ReadLimits;
  /**
   * Revisión y reescritura de un PDF (por defecto, el hilo con plazo); las pruebas pueden sustituirla. Si lo da por bueno, `output` son
   * los bytes reconstruidos por el servidor, los ÚNICOS que se guardan (D-078); una respuesta limpia sin `output` se rechaza.
   */
  inspect?: (bytes: Uint8Array) => Promise<PdfInfo & { output?: Uint8Array }>;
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

const respond = (f: DocFailure, extra: Record<string, string> = {}, status?: number) =>
  Response.json({ ok: false, code: f.code, message: f.message, field: f.field }, { status: status ?? STATUS[f.code], headers: { ...NO_STORE, ...extra } });

export interface ReadLimits {
  /** Tiempo máximo sin recibir ningún byte. */
  idleMs: number;
  /** Tiempo máximo total de lectura del cuerpo (equivale a un mínimo de ~170 KB/s para 10 MB). */
  totalMs: number;
}
export const READ_LIMITS: ReadLimits = { idleMs: 10_000, totalMs: 60_000 };

const TIMED_OUT = Symbol("timed-out");

/**
 * Lee el cuerpo en streaming y corta en cuanto supera `maxBytes` (no se fía de Content-Length) o se agota el plazo (un cliente que
 * manda un byte de vez en cuando no retiene una ranura para siempre). Null si supera el tope; "timeout" si se agota el plazo.
 */
export async function readBytesCapped(req: Request, maxBytes: number, limits: ReadLimits = READ_LIMITS): Promise<Uint8Array | null | "timeout"> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  const startedAt = Date.now();
  for (;;) {
    const left = limits.totalMs - (Date.now() - startedAt);
    if (left <= 0) {
      await reader.cancel().catch(() => {});
      return "timeout";
    }
    const pending = reader.read();
    pending.catch(() => {});
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clock = new Promise<typeof TIMED_OUT>((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), Math.min(limits.idleMs, left));
    });
    const got = await Promise.race([pending, clock]).finally(() => clearTimeout(timer));
    if (got === TIMED_OUT) {
      await reader.cancel().catch(() => {});
      return "timeout";
    }
    if (got.done) break;
    total += got.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(got.value);
  }
  const buf = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    buf.set(c, o);
    o += c.byteLength;
  }
  return buf;
}

/**
 * Comprueba un archivo por sus bytes: vacío, tamaño, tipo real y, si es PDF, su interior y su reescritura (en un hilo con plazo; falla
 * cerrado). `bytes` son los que hay que guardar: para un PDF, los que reconstruyó el servidor (D-078; el original no se guarda nunca
 * y el hash y el tamaño salen de estos); para una imagen, los recibidos.
 */
export async function checkFile(
  bytes: Uint8Array,
  inspect: (b: Uint8Array) => Promise<PdfInfo & { output?: Uint8Array }> = inspectPdf,
): Promise<{ ok: true; kind: NonNullable<ReturnType<typeof detectFileKind>>; bytes: Uint8Array } | { ok: false; code: DocErrorCode }> {
  if (bytes.byteLength === 0) return { ok: false, code: "empty" };
  if (bytes.byteLength > MAX_FILE_BYTES) return { ok: false, code: "too_large" };
  const kind = detectFileKind(bytes);
  if (!kind) return { ok: false, code: "bad_type" };
  if (kind === "pdf") {
    const pdf = await inspect(bytes).catch((): PdfInfo & { output?: Uint8Array } => ({ encrypted: false, active: false, uninspectable: true }));
    if (pdf.encrypted) return { ok: false, code: "pdf_encrypted" };
    if (pdf.active) return { ok: false, code: "pdf_active" };
    if (pdf.uninspectable) return { ok: false, code: "pdf_uninspectable" };
    // Limpio sin los bytes reconstruidos es un contrato roto: no se guarda el original en su lugar.
    if (!(pdf.output instanceof Uint8Array) || pdf.output.byteLength === 0) return { ok: false, code: "pdf_uninspectable" };
    // Lo reconstruido también tiene que caber en el tope (la base de datos y el bucket lo exigen sobre lo guardado).
    if (pdf.output.byteLength > MAX_FILE_BYTES) return { ok: false, code: "too_large" };
    return { ok: true, kind, bytes: pdf.output };
  }
  return { ok: true, kind, bytes };
}

/**
 * Subidas en curso en este proceso. Cada una retiene hasta ~10 MB (más copias), así que se acota por persona y por IP (se toman ANTES
 * de la ranura global: ni una cuenta ni varias cuentas desde una misma IP pueden llevarse todas, H5) y en total.
 */
export const MAX_UPLOADS_IN_FLIGHT = 4;
export const MAX_UPLOADS_PER_USER = 2;
export const MAX_UPLOADS_PER_IP = 2;
let inFlight = 0;
const perUser = new Map<string, number>();
const perIp = new Map<string, number>();
export const uploadsInFlightForIp = (ip: string) => perIp.get(ip) ?? 0;
export const uploadsInFlight = () => inFlight;
export const uploadsInFlightFor = (userId: string) => perUser.get(userId) ?? 0;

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
  const writer = deps.writer();
  if (!writer) return respond(docFail(lang, "unavailable"), { "Retry-After": "60" });
  // Primero la ranura de la persona, después la de la IP (H5: varias cuentas desde una misma IP no se llevan todas las ranuras) y
  // al final la global. Se toman las tres juntas, sin esperas entre medias.
  const mine = perUser.get(access.userId) ?? 0;
  if (mine >= MAX_UPLOADS_PER_USER) return respond(docFail(lang, "too_many"), { "Retry-After": "10" });
  const ip = deps.ip?.(req) ?? null;
  const fromIp = ip === null ? 0 : (perIp.get(ip) ?? 0);
  if (ip !== null && fromIp >= MAX_UPLOADS_PER_IP) return respond(docFail(lang, "too_many"), { "Retry-After": "10" });
  if (inFlight >= MAX_UPLOADS_IN_FLIGHT) return respond(docFail(lang, "unavailable"), { "Retry-After": "5" });
  perUser.set(access.userId, mine + 1);
  if (ip !== null) perIp.set(ip, fromIp + 1);
  inFlight += 1;
  try {
    return await upload(req, deps, writer, lang, access, entityId, contentType);
  } catch {
    return respond(docFail(lang, "failed"));
  } finally {
    inFlight -= 1;
    const left = (perUser.get(access.userId) ?? 1) - 1;
    if (left <= 0) perUser.delete(access.userId);
    else perUser.set(access.userId, left);
    if (ip !== null) {
      const ipLeft = (perIp.get(ip) ?? 1) - 1;
      if (ipLeft <= 0) perIp.delete(ip);
      else perIp.set(ip, ipLeft);
    }
  }
}

/** Id de la fila de `documents` con esa ruta (la lee con la sesión de la persona: RLS), null si no hay y "unknown" si no se pudo comprobar. */
async function rowIdForPath(access: DocAccess, entityId: string, path: string): Promise<string | null | "unknown"> {
  try {
    const r = await access.supabase.from("documents").select("id").eq("entity_id", entityId).eq("storage_path", path).limit(1);
    if (r.error || !Array.isArray(r.data)) return "unknown";
    const id = (r.data[0] as { id?: unknown } | undefined)?.id;
    if (r.data.length === 0) return null;
    return typeof id === "string" && UUID_RE.test(id) ? id : "unknown";
  } catch {
    return "unknown";
  }
}

async function upload(req: Request, deps: UploadDeps, writer: DocumentWriter, lang: PlatformLang, access: DocAccess, entityId: string, contentType: string): Promise<Response> {
  const body = await readBytesCapped(req, MAX_REQUEST_BYTES, deps.readLimits);
  if (body === null) return respond(docFail(lang, "too_large"));
  if (body === "timeout") return respond(docFail(lang, "upload_failed"), { Connection: "close" }, 408);
  // Tope de partes ANTES de `formData()`: 10 MB de partes de un byte lo bloquearían segundos y reservarían cientos de MB. El formulario
  // trae 4 (file, title, category, expiresOn); un cuerpo con más, o sin `boundary` utilizable, es una petición mal formada.
  if (tooManyParts(body, contentType)) return respond(docFail(lang, "failed"), {}, 400);
  let form: FormData;
  try {
    form = await new Response(body as BodyInit, { headers: { "content-type": contentType } }).formData();
  } catch {
    return respond(docFail(lang, "failed"));
  }
  const file = form.get("file");
  if (!file || typeof file !== "object" || !("arrayBuffer" in file)) return respond(docFail(lang, "empty", "file"));
  const received = new Uint8Array(await (file as File).arrayBuffer());
  const check = await checkFile(received, deps.inspect);
  if (!check.ok) return respond(docFail(lang, check.code, "file"));
  // D-078: de aquí en adelante solo existen los bytes que comprobó `checkFile` (un PDF, el reconstruido por el servidor); el tamaño, el
  // hash, el objeto del bucket y el alta de la fila salen de ellos, nunca de lo que mandó el cliente.
  const bytes = check.bytes;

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
  // Duplicado (mismo contenido en la empresa): se avisa antes de subir diez megas. El índice único de la base de datos sigue siendo la garantía.
  try {
    const dup = await access.supabase.from("documents").select("id").eq("entity_id", entityId).eq("sha256", sha256).limit(1);
    if (!dup.error && Array.isArray(dup.data) && dup.data.length > 0) return respond(docFail(lang, "duplicate"));
  } catch {
    // La comprobación previa es un favor; el alta decide.
  }

  const path = `${entityId}/${deps.newId().toLowerCase()}.${KIND_EXT[check.kind]}`;
  const mime = KIND_MIME[check.kind];
  if (!(await writer.put(path, bytes, mime))) {
    // Un put que falla (también por plazo) puede haber dejado el objeto escrito: se intenta quitar. La ruta es un UUID del servidor y
    // `upsert` es false, así que no hay nada de nadie más en esa ruta; si el retiro también falla, lo barre el barrido de huérfanos.
    await writer.remove(path).catch(() => false);
    return respond(docFail(lang, "upload_failed"));
  }

  const registered = await writer.register({ entityId, userId: access.userId, path, title: meta.value.title, category: meta.value.category, mime, size: bytes.byteLength, sha256, expiresOn: meta.value.expiresOn });
  if (!registered.ok || !UUID_RE.test(registered.id)) {
    // H7: un alta «fallida» pudo haberse hecho (se perdió la respuesta): si la fila con esta ruta ya existe, la subida está hecha y NO
    // se quita el objeto (dejaría una fila sin archivo). Si no se puede saber, tampoco se quita: un objeto sin fila es invisible y
    // lo barre el barrido de huérfanos pendiente (docs/LAUNCH-PLAN.md); una fila sin objeto es un documento roto.
    const existing = await rowIdForPath(access, entityId, path);
    if (existing === "unknown") return respond(docFail(lang, registered.ok ? "failed" : classifyDocumentError(registered.error)));
    if (existing !== null) return Response.json({ ok: true, id: existing, title: meta.value.title }, { status: 201, headers: NO_STORE });
    // Sin fila no hay documento: se retira el objeto (un reintento).
    for (let attempt = 0; attempt < 2; attempt++) {
      if (await writer.remove(path).catch(() => false)) break;
    }
    return respond(docFail(lang, registered.ok ? "failed" : classifyDocumentError(registered.error)));
  }
  return Response.json({ ok: true, id: registered.id, title: meta.value.title }, { status: 201, headers: NO_STORE });
}
