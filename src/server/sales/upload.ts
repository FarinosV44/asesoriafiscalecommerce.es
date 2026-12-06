import { salesCopy, type UiImportCode } from "@/content/platform/sales-copy";
import { readAmazonVtr } from "@/lib/import/amazon-vtr";
import { previewOf, toCommitPayload, type ImportPreview } from "@/lib/import/commit-rows";
import { readGenericSales } from "@/lib/import/generic-sales";
import { tooManyParts } from "@/lib/http/multipart-guard";
import { GENERIC_SALES_LIMITS, IMPORT_SOURCES, limitsFor, type UploadSource } from "@/lib/import/limits";
import { readShopifyOrders } from "@/lib/import/shopify-orders";
import { STREAM_SLICE_BYTES } from "@/lib/import/stream-csv";
import type { ImportErrorCode, ImportNotes, ImportResult, ImportSuccess, SkipReason, ImportWarning } from "@/lib/import/types";
import type { PlatformLang } from "@/lib/platform-lang";
import { UUID_RE, type EntityRole } from "@/server/app/entity-core";
import { groupIpKey } from "@/server/auth/ip-group";
import { classifyDbError } from "@/server/db-errors";
import type { SalesCommitter } from "./commit";

/**
 * POST /api/app/upload/ventas/?entity=<uuid>[&source=csv_generic|amazon_vtr|shopify_orders][&mode=save|preview]: importación de ventas de UNA
 * empresa (multipart: `file`, `notice`, `confirmPartial`, y `pricesIncludeVat` solo en Shopify). Sin `source` es el CSV genérico y sin `mode`
 * guarda (el comportamiento de D7). `mode=preview` hace la misma guarda y la misma lectura pero NO escribe: devuelve el resumen (filas leídas,
 * descartadas por motivo, totales por país y mes) para que la persona confirme y reenvíe el archivo con `mode=save` (unidad IMPORT-UI).
 * Amazon y Shopify piden la función del plan `csv_marketplaces` y tienen topes propios (`MARKETPLACE_SALES_LIMITS`: 20 MB y 100.000 filas). Va
 * por una ruta y no por una acción de servidor porque el proxy copia en memoria el cuerpo de cada petición con un tope (128 KB) y
 * truncaría el archivo: esta ruta queda fuera del proxy (matcher de `src/proxy.ts`), así que TODA la guarda es de aquí. Mismo patrón que la
 * subida de documentos de D8 (`src/server/documents/upload.ts`), con la misma guarda de partes (`src/lib/http/multipart-guard.ts`).
 *
 * Orden: mismo origen (403, CSRF) → sesión con 2FA y condiciones → límite por titular (429, ANTES de leer las pertenencias, como en
 * `requireEntityAccessLimited`) → pertenencia a la empresa con rol member o superior (403) → fuente y modo (422) → multipart (415) → Content-Length (413) → función del plan de
 * la fuente, `csv_generico` o `csv_marketplaces` (402; antes de leer el cuerpo) → escritor disponible (503; la vista previa no lo pide) → subidas simultáneas de la persona, de la IP y del proceso (429/503) → cuerpo leído en streaming con tope de
 * bytes y plazo (413 / 408) → número de partes del multipart (422; ANTES de `formData()`: un cuerpo
 * con cientos de miles de partes de un byte lo bloqueaba casi 5 s) → archivo presente (422) → AVISO DE ENCARGADO aceptado en el servidor (422) → lectura por
 * lista blanca de columnas con los topes de la fuente (CSV genérico 5 MB y 50.000 filas, `GENERIC_SALES_LIMITS`; Amazon y Shopify 20 MB y 100.000, `MARKETPLACE_SALES_LIMITS`; 20 s)
 * → meses parciales sin confirmar (409, solo al guardar) → `sales_import_commit` (cupo mensual
 * y plan otra vez en la base de datos, sustitución por periodo, una importación en curso por empresa, huella para no importar dos
 * veces el mismo archivo). El archivo NO se guarda: solo agregados, huella y recuentos. Ningún texto de la base de datos ni valor del
 * archivo sale en la respuesta.
 */
export interface SalesAccess {
  userId: string;
  role: EntityRole;
  /** País de establecimiento de la empresa (ISO-2): las filas con ese destino se dejan fuera. */
  country: string | null;
  /** Cliente de sesión de la persona: opaco para el manejador, lo devuelve `access` y lo usa `csvAllowed` para leer los derechos. */
  client?: unknown;
}

export interface SalesUploadDeps {
  lang(): Promise<PlatformLang>;
  /** Mismo origen: el Origin de la petición es el propio sitio. */
  sameOrigin(req: Request): boolean;
  /**
   * Sesión verificada → `allow(userId)` → pertenencia y rol, en ese orden (quien repite la subida no gasta lecturas de la base).
   * `"rate"` si el limitador la frena; null si no hay sesión, la empresa es ajena o falta rol.
   */
  access(entityId: unknown, minRole: EntityRole, allow: (userId: string) => boolean): Promise<SalesAccess | "rate" | null>;
  allow(userId: string): boolean;
  /** ¿Incluye el plan de la empresa la función `csv_generico`? (Con el cobro apagado, siempre.) */
  csvAllowed(access: SalesAccess, entityId: string): Promise<boolean>;
  /** ¿Incluye el plan la función `csv_marketplaces` (Amazon y Shopify)? Sin esta dependencia, esas fuentes se rechazan (cierra por defecto). */
  marketplacesAllowed?(access: SalesAccess, entityId: string): Promise<boolean>;
  /**
   * Escritor de la importación (clave de servicio): se llama DESPUÉS de origen, sesión, rol, plan y cabeceras, nunca antes.
   * Null si el servidor no la tiene: la importación no está disponible.
   */
  committer(): SalesCommitter | null;
  /** IP del cliente para el tope de subidas simultáneas por IP; null si no hay una identificable (entonces solo valen los demás topes). */
  ip?(req: Request): string | null;
  /** Plazos de lectura del cuerpo (por defecto `READ_LIMITS`); las pruebas los acortan. */
  readLimits?: ReadLimits;
  /** Límites del lector (solo pueden bajar respecto de los duros); las pruebas los acortan. */
  readerHooks?: Parameters<typeof readGenericSales>[2];
  log?(event: { op: string; code?: string }): void;
}

/**
 * Clave de IP de los topes de subidas simultáneas: IPv4 tal cual e IPv6 agrupada por /56 (la del calendario de D6), porque quien
 * controla un /64 cambia de /64 a voluntad y esquivaría un tope por /64. `null` si no hay IP identificable.
 */
export const uploadIpKey = (ipKey: string | null): string | null => (ipKey === null ? null : groupIpKey(ipKey, 56));

const NO_STORE = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } as const;

/** Cuerpo máximo del CSV genérico: el archivo más la sobrecarga del multipart. Por fuente: `maxFileBytes(source)` y `maxRequestBytes(source)`. */
export const MAX_FILE_BYTES = GENERIC_SALES_LIMITS.maxBytes;
export const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 64 * 1024;
export const maxFileBytes = (source: UploadSource): number => limitsFor(source).maxBytes;
export const maxRequestBytes = (source: UploadSource): number => maxFileBytes(source) + 64 * 1024;

type UploadStatusCode = UiImportCode;
const READER_STATUS: Partial<Record<ImportErrorCode, number>> = { file_too_large: 413, timeout: 408, aborted: 408 };
const STATUS: Partial<Record<UploadStatusCode, number>> = {
  sign_in: 401,
  too_many: 429,
  forbidden: 403,
  not_found: 404,
  bad_type: 415,
  too_large: 413,
  empty: 422,
  notice_required: 422,
  plan_limit: 402,
  plan_limit_marketplaces: 402,
  import_limit: 402,
  partial_period: 409,
  duplicate: 409,
  unavailable: 503,
  upload_failed: 502,
  failed: 500,
};

type Body = { ok: false; code: UiImportCode; message: string; field?: string; periods?: string[] };
function respond(lang: PlatformLang, code: UiImportCode, extra: { headers?: Record<string, string>; status?: number; field?: string; periods?: string[] } = {}): Response {
  const body: Body = { ok: false, code, message: salesCopy(lang).importCard.errors[code] };
  if (extra.field) body.field = extra.field;
  if (extra.periods) body.periods = extra.periods;
  const status = extra.status ?? STATUS[code] ?? READER_STATUS[code as ImportErrorCode] ?? 422;
  return Response.json(body, { status, headers: { ...NO_STORE, ...extra.headers } });
}

export interface ReadLimits {
  /** Tiempo máximo sin recibir ningún byte. */
  idleMs: number;
  /** Tiempo máximo total de lectura del cuerpo. */
  totalMs: number;
  /** Pasado este tiempo, el caudal medio debe ser al menos `minBytesPerSec`; si no, se corta (opcional: sin él no hay mínimo). */
  graceMs?: number;
  minBytesPerSec?: number;
}
/**
 * Un archivo de 5 MB cabe en 60 s con 85 KB/s; el mínimo de 16 KB/s tras 10 s solo corta a quien gotea (un byte cada pocos segundos
 * esquivaba el plazo de inactividad y retenía la ranura de la persona y de la IP los 120 s enteros; auditoría de D7, B2).
 */
export const READ_LIMITS: ReadLimits = { idleMs: 10_000, totalMs: 60_000, graceMs: 10_000, minBytesPerSec: 16 * 1024 };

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
    const elapsed = Date.now() - startedAt;
    if (limits.minBytesPerSec && elapsed > (limits.graceMs ?? 0) && (total * 1000) / elapsed < limits.minBytesPerSec) {
      await reader.cancel().catch(() => {});
      return "timeout";
    }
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
 * Importaciones en curso en este proceso. Cada una retiene hasta ~5 MB (el archivo, una sola copia mientras se analiza), así que se acota por
 * persona y por IP (se toman ANTES de la ranura global: ni una cuenta ni varias desde una misma IP se llevan todas) y en total.
 */
export const MAX_UPLOADS_IN_FLIGHT = 3;
export const MAX_UPLOADS_PER_USER = 1;
export const MAX_UPLOADS_PER_IP = 2;
let inFlight = 0;
const perUser = new Map<string, number>();
const perIp = new Map<string, number>();
export const uploadsInFlight = () => inFlight;
export const uploadsInFlightFor = (userId: string) => perUser.get(userId) ?? 0;
export const uploadsInFlightForIp = (ip: string) => perIp.get(ip) ?? 0;

export async function handleSalesUpload(req: Request, deps: SalesUploadDeps): Promise<Response> {
  const lang = await deps.lang();
  if (!deps.sameOrigin(req)) return respond(lang, "forbidden");
  const params = new URL(req.url).searchParams;
  const entityParam = params.get("entity");
  const entityId = entityParam && UUID_RE.test(entityParam) ? entityParam.toLowerCase() : null;
  const access = entityId ? await deps.access(entityId, "member", deps.allow) : null;
  if (access === "rate") return respond(lang, "too_many", { headers: { "Retry-After": "60" } });
  if (!access || !entityId) return respond(lang, "forbidden");
  // Fuente y modo salen de la dirección (no del cuerpo): así el plan y el tope de tamaño se aplican ANTES de leer ni un byte.
  const sourceParam = params.get("source") ?? "csv_generic";
  const modeParam = params.get("mode") ?? "save";
  if (!(IMPORT_SOURCES as readonly string[]).includes(sourceParam) || (modeParam !== "save" && modeParam !== "preview")) return respond(lang, "bad_input");
  const source = sourceParam as UploadSource;
  const preview = modeParam === "preview";
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) return respond(lang, "bad_type");
  if (Number(req.headers.get("content-length") ?? 0) > maxRequestBytes(source)) return respond(lang, "too_large");
  // La función de pago, antes de leer el cuerpo: Gratis recibe el aviso de plan sin retener nada. La base de datos la vuelve a exigir.
  let allowed: boolean;
  try {
    allowed = source === "csv_generic" ? await deps.csvAllowed(access, entityId) : ((await deps.marketplacesAllowed?.(access, entityId)) ?? false);
  } catch {
    return respond(lang, "failed");
  }
  if (!allowed) return respond(lang, source === "csv_generic" ? "plan_limit" : "plan_limit_marketplaces");
  // La vista previa no escribe: no pide el escritor (clave de servicio) ni falla si el servidor no lo tiene.
  const committer = preview ? null : deps.committer();
  if (!preview && !committer) return respond(lang, "unavailable", { headers: { "Retry-After": "60" } });

  // Primero la ranura de la persona, después la de la IP y al final la global. Se toman las tres juntas, sin esperas entre medias.
  const mine = perUser.get(access.userId) ?? 0;
  if (mine >= MAX_UPLOADS_PER_USER) return respond(lang, "too_many", { headers: { "Retry-After": "10" } });
  const ip = deps.ip?.(req) ?? null;
  const fromIp = ip === null ? 0 : (perIp.get(ip) ?? 0);
  if (ip !== null && fromIp >= MAX_UPLOADS_PER_IP) return respond(lang, "too_many", { headers: { "Retry-After": "10" } });
  if (inFlight >= MAX_UPLOADS_IN_FLIGHT) return respond(lang, "unavailable", { headers: { "Retry-After": "5" } });
  perUser.set(access.userId, mine + 1);
  if (ip !== null) perIp.set(ip, fromIp + 1);
  inFlight += 1;
  try {
    return await upload(req, deps, committer, lang, access, entityId, contentType, source);
  } catch {
    deps.log?.({ op: "sales_upload", code: "exception" });
    return respond(lang, "failed");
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

/** Lo que la pantalla enseña del resultado: recuentos y códigos, nunca valores del archivo. */
export interface UploadSummary {
  ok: true;
  outcome: "created" | "duplicate";
  importId: string;
  months: number;
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  warnings: ImportWarning[];
}

/** Lo que se necesita del multipart. El cuerpo leído y el `FormData` no salen de esta función: solo queda el archivo. */
const MAX_FORM_PARTS = 4;
type Parsed = { file: File; confirmed: boolean; pricesIncludeVat: boolean };

/**
 * Lee y parte el multipart. Devuelve la respuesta de error o el archivo. Al volver, el cuerpo en bruto y el formulario ya no se
 * referencian: durante el análisis queda UNA copia del archivo, no tres (auditoría de D7, B1; el presupuesto de bytes común con la
 * subida de documentos de D8 queda para la unidad IMPORTS). Antes de interpretar el cuerpo se cuentan sus partes.
 */
async function readForm(req: Request, deps: SalesUploadDeps, lang: PlatformLang, contentType: string, source: UploadSource): Promise<Parsed | Response> {
  const body = await readBytesCapped(req, maxRequestBytes(source), deps.readLimits);
  if (body === null) return respond(lang, "too_large");
  if (body === "timeout") return respond(lang, "upload_failed", { status: 408, headers: { Connection: "close" } });
  // Antes de `formData()`: un cuerpo de 20 MB con ~280.000 partes de un byte bloquea el bucle de eventos casi 5 s (revisión de seguridad, H1).
  // Campos: file, notice, confirmPartial y pricesIncludeVat. Más partes, o un boundary que no se puede leer, se rechazan sin analizar.
  if (tooManyParts(body, contentType, MAX_FORM_PARTS)) return respond(lang, "bad_input");
  let form: FormData;
  try {
    form = await new Response(body as BodyInit, { headers: { "content-type": contentType } }).formData();
  } catch {
    return respond(lang, "failed");
  }
  const file = form.get("file");
  if (!file || typeof file !== "object" || !("stream" in file)) return respond(lang, "empty", { field: "file" });
  // El aviso se exige en el servidor: la casilla del navegador solo orienta.
  if (form.get("notice") !== "accepted") return respond(lang, "notice_required", { field: "notice" });
  if (file.size === 0) return respond(lang, "empty", { field: "file" });
  if (file.size > maxFileBytes(source)) return respond(lang, "too_large", { field: "file" });
  return { file: file as File, confirmed: form.get("confirmPartial") === "1", pricesIncludeVat: source === "shopify_orders" && form.get("pricesIncludeVat") === "1" };
}

/**
 * Entrega el archivo por porciones de 64 KB. `File.stream()` de Node devuelve el archivo ENTERO en un solo bloque (otra copia de
 * hasta 5 MB viva durante todo el análisis) y `arrayBuffer()` también: cortando con `slice` solo hay una porción en memoria.
 */
async function* fileSlices(file: Blob): AsyncGenerator<Uint8Array, void, undefined> {
  for (let off = 0; off < file.size; off += STREAM_SLICE_BYTES) yield new Uint8Array(await file.slice(off, off + STREAM_SLICE_BYTES).arrayBuffer());
}

/** El lector de la fuente elegida, con los topes de esa fuente (las pruebas solo pueden bajarlos). */
function readerFor(source: UploadSource, parsed: Parsed, access: SalesAccess, hooks: SalesUploadDeps["readerHooks"]): Promise<ImportResult> {
  // Por porciones (`fileSlices`), no `arrayBuffer()`: no se materializa otra copia del archivo.
  const input = fileSlices(parsed.file);
  if (source === "csv_generic") return readGenericSales(input, { ...(access.country ? { ownCountry: access.country } : {}) }, hooks);
  const limits = limitsFor(source);
  const capped = { ...hooks, maxBytes: Math.min(hooks?.maxBytes ?? Infinity, limits.maxBytes), maxRows: Math.min(hooks?.maxRows ?? Infinity, limits.maxRows) };
  return source === "amazon_vtr" ? readAmazonVtr(input, {}, capped) : readShopifyOrders(input, { pricesIncludeVat: parsed.pricesIncludeVat }, capped);
}

async function upload(req: Request, deps: SalesUploadDeps, committer: SalesCommitter | null, lang: PlatformLang, access: SalesAccess, entityId: string, contentType: string, source: UploadSource): Promise<Response> {
  const parsed = await readForm(req, deps, lang, contentType, source);
  if (parsed instanceof Response) return parsed;
  const read = await readerFor(source, parsed, access, deps.readerHooks);
  if (!read.ok) return respond(lang, read.code);
  return finish(read, deps, committer, lang, access, entityId, parsed.confirmed);
}

/** Respuesta de la vista previa: lo que quedaría guardado, sin escribir nada. Solo recuentos, códigos de país y importes. */
export interface PreviewSummary extends ImportPreview {
  ok: true;
  outcome: "preview";
  source: UploadSource;
  months: number;
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  notes: ImportNotes;
  warnings: ImportWarning[];
  partialPeriods: string[];
}

async function finish(read: ImportSuccess, deps: SalesUploadDeps, committer: SalesCommitter | null, lang: PlatformLang, access: SalesAccess, entityId: string, confirmed: boolean): Promise<Response> {
  const preview = committer === null;
  // Un mes a medias sustituiría lo que decían los archivos anteriores sobre ese mes entero: se pide confirmación antes de guardar
  // (la vista previa no lo pide: lo enseña, y la persona lo confirma al guardar).
  if (!preview && read.partialPeriods.length > 0 && !confirmed) return respond(lang, "partial_period", { periods: read.partialPeriods });
  const payload = toCommitPayload(read, { ownCountry: access.country });
  if (!payload.ok) return respond(lang, payload.code === "no_usable_rows" ? "no_usable_rows" : "bad_input");
  if (preview) {
    const body: PreviewSummary = {
      ok: true,
      outcome: "preview",
      source: read.source,
      months: read.periods.length,
      rowsRead: read.rowsRead,
      rowsUsed: payload.payload.rowsUsed,
      skipped: payload.payload.skipped,
      notes: payload.payload.notes,
      warnings: read.warnings,
      partialPeriods: read.partialPeriods,
      ...previewOf(payload.payload.rows),
    };
    return Response.json(body, { status: 200, headers: NO_STORE });
  }

  const saved = await committer.commit(entityId, access.userId, payload.payload);
  if (!saved.ok) {
    const c = classifyDbError(saved.error);
    // Solo el tipo y el código SQLSTATE: el mensaje de la base de datos puede llevar nombres o valores.
    deps.log?.({ op: "sales_import_commit", code: c.detail ?? c.code ?? c.error });
    if (c.error === "plan_limit") return respond(lang, c.detail === "importsPerMonth" ? "import_limit" : c.detail === "csv_marketplaces" ? "plan_limit_marketplaces" : "plan_limit");
    if (c.error === "forbidden") return respond(lang, "forbidden");
    return respond(lang, "failed");
  }
  const summary: UploadSummary = {
    ok: true,
    outcome: saved.outcome,
    importId: saved.importId,
    months: read.periods.length,
    rowsRead: read.rowsRead,
    rowsUsed: payload.payload.rowsUsed,
    skipped: payload.payload.skipped,
    warnings: read.warnings,
  };
  return Response.json(summary, { status: saved.outcome === "created" ? 201 : 200, headers: NO_STORE });
}
