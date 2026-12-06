/**
 * Reglas puras de los documentos de la empresa (unidad D8, docs/APP-DESIGN.md §1.6): límites, categorías, nombres y fechas.
 * Sin Next, Supabase ni E/S: las usan la ruta de subida, las acciones, la pantalla y las pruebas. Los límites repiten los de la
 * migración de D1 (size_bytes ≤ 10 MB, título de 1 a 160, categorías); la base de datos los vuelve a exigir.
 */

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** Cuerpo máximo de la subida: el archivo más los campos del formulario y los límites de multipart. */
export const MAX_REQUEST_BYTES = MAX_FILE_BYTES + 256 * 1024;
export const MAX_TITLE_LENGTH = 160;

/** Categorías que el cliente puede elegir. Sin las del encargo (hoja de encargo, mandato, justificante de pago: las pone ECC). */
export const DOCUMENT_CATEGORIES = [
  "registration_certificate",
  "vat_certificate",
  "tax_residence_certificate",
  "power_of_attorney",
  "filing_receipt",
  "authority_letter",
  "product_technical",
  "declaration_of_conformity",
  "contract",
  "other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const isDocumentCategory = (v: unknown): v is DocumentCategory => typeof v === "string" && (DOCUMENT_CATEGORIES as readonly string[]).includes(v);

/** Todas las categorías que puede llevar una fila (la lista incluye las de ECC, que el cliente ve pero no elige ni edita). */
export const ALL_CATEGORIES = [...DOCUMENT_CATEGORIES, "mandate", "engagement_letter", "payment_receipt"] as const;

/**
 * Caracteres de control, de formato (incluidos los de dirección de texto que disfrazan una extensión) y los que rompen una cabecera o
 * un HTML (comilla doble, menor y mayor que, acento grave, barra invertida). El apóstrofo U+0027 NO está: es parte de nombres reales
 * (O'Brien, l'entreprise) y el título solo se pinta con el escape de React. Es el mismo conjunto que el CHECK `documents_title_safe` de
 * supabase/migrations/20261207170000_documents_client.sql (la prueba de paridad lo comprueba carácter a carácter; el SQL no lleva NUL:
 * PostgreSQL no admite ese carácter en un texto).
 */
export const UNSAFE_TITLE_CHARS = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb<>"`\\]/g;

/** Nombre original para mostrar: sin ruta, sin caracteres de control ni de dirección de texto, con los espacios recogidos y como mucho 160 caracteres. */
export function safeDisplayName(raw: unknown): string {
  const s = typeof raw === "string" ? raw : "";
  const base = s.split(/[/\\]/).pop() ?? "";
  // Un nombre con caracteres «sueltos» (emparejamientos rotos al cortar) no debe acabar en un surrogado partido.
  return Array.from(base.normalize("NFC").replace(UNSAFE_TITLE_CHARS, "").replace(/\s+/g, " ").trim()).slice(0, MAX_TITLE_LENGTH).join("").trim();
}

/** Título propuesto para un archivo: su nombre sin la extensión (y «Documento» si no queda nada). */
export function titleFromFileName(raw: unknown, fallback = "Document"): string {
  const name = safeDisplayName(raw).replace(/\.[A-Za-z0-9]{1,5}$/, "").trim();
  return name || fallback;
}

/** Título de usuario: recortado y sin caracteres de control. Null si queda vacío o pasa de 160. */
export function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFC").replace(UNSAFE_TITLE_CHARS, "").replace(/\s+/g, " ").trim();
  return s.length >= 1 && Array.from(s).length <= MAX_TITLE_LENGTH ? s : null;
}

const MIME_EXT: Readonly<Record<string, string>> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/**
 * Nombre del archivo que se descarga: solo ASCII seguro (letras, cifras, punto, guion y guion bajo), sin ruta, con la extensión que
 * corresponde al TIPO GUARDADO (nunca la que traía el nombre original) y como mucho 80 caracteres de base. Es lo que va en
 * Content-Disposition; el nombre original completo solo se enseña en pantalla.
 */
export function downloadFileName(title: unknown, mime: unknown): string {
  const ext = MIME_EXT[typeof mime === "string" ? mime : ""] ?? "bin";
  const base = (typeof title === "string" ? title : "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/\.{2,}/g, ".")
    .replace(/^[-_.]+|[-_.]+$/g, "")
    .slice(0, 80)
    .replace(/[-_.]+$/g, "");
  return `${base || "document"}.${ext}`;
}

/** AAAA-MM-DD válido de calendario (no 2026-02-30) entre 1990 y 2100. */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number) as [number, number, number];
  if (y < 1990 || y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export type DocumentField = "title" | "category" | "expiresOn" | "file";
export type MetaFailure = { ok: false; field: DocumentField; code: "title_required" | "title_long" | "category_invalid" | "date_invalid" };
export type DocumentMeta = { title: string; category: DocumentCategory; expiresOn: string | null };

/**
 * Datos que el cliente puede dar de un documento: título (de 1 a 160), categoría de la lista del cliente y caducidad opcional. La
 * ruta de subida y la edición validan con esto lo que llega del formulario; no hay texto libre fuera del título.
 */
export function parseDocumentMeta(raw: { title?: unknown; category?: unknown; expiresOn?: unknown }, fallbackTitle: string): { ok: true; value: DocumentMeta } | MetaFailure {
  const rawTitle = typeof raw.title === "string" && raw.title.trim() !== "" ? raw.title : fallbackTitle;
  const title = cleanTitle(rawTitle);
  if (!title) return { ok: false, field: "title", code: Array.from(String(rawTitle).trim()).length > MAX_TITLE_LENGTH ? "title_long" : "title_required" };
  if (!isDocumentCategory(raw.category)) return { ok: false, field: "category", code: "category_invalid" };
  const exp = typeof raw.expiresOn === "string" ? raw.expiresOn.trim() : "";
  if (exp !== "" && !isIsoDate(exp)) return { ok: false, field: "expiresOn", code: "date_invalid" };
  return { ok: true, value: { title, category: raw.category, expiresOn: exp === "" ? null : exp } };
}

/** Hoy en Madrid como AAAA-MM-DD (los plazos de ECC son de calendario español). */
export function madridToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export type ExpiryState = "none" | "ok" | "soon" | "expired";
/** Días de aviso previo a la caducidad. */
export const EXPIRY_SOON_DAYS = 30;

/** Estado de caducidad respecto a `today` (AAAA-MM-DD): sin fecha, vigente, a punto de caducar (≤ 30 días) o caducado. `days` es negativo si ya pasó. */
export function expiryStatus(expiresOn: string | null | undefined, today: string): { state: ExpiryState; days: number | null } {
  if (!expiresOn || !isIsoDate(expiresOn) || !isIsoDate(today)) return { state: "none", days: null };
  const days = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return { state: days < 0 ? "expired" : days <= EXPIRY_SOON_DAYS ? "soon" : "ok", days };
}

/**
 * Fecha para la pantalla: «2026-12-31» es un día de calendario (no cambia con la zona horaria) y un instante ISO con hora se pasa a
 * Madrid. Inglés «31 Dec 2026», español «31/12/2026».
 */
export function formatDay(iso: string | null | undefined, lang: "en" | "es" = "en"): string {
  if (!iso) return "";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(dateOnly ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return "";
  const es = lang === "es";
  return new Intl.DateTimeFormat(es ? "es-ES" : "en-GB", { timeZone: dateOnly ? "UTC" : "Europe/Madrid", day: es ? "2-digit" : "numeric", month: es ? "2-digit" : "short", year: "numeric" }).format(d);
}

/** Tamaño legible («2,0 MB», «340 KB»): un decimal en MB y entero en KB. */
export function formatBytes(bytes: number, lang: "en" | "es" = "en"): string {
  const n = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const nf = (v: number, d: number) => new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-GB", { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  if (n >= 1024 * 1024) return `${nf(n / (1024 * 1024), 1)} MB`;
  if (n >= 1024) return `${nf(n / 1024, 0)} KB`;
  return `${nf(n, 0)} B`;
}

/** Documentos por página en la lista (paginación en el servidor: la tabla nunca recorta filas con una altura máxima). */
export const DOCUMENTS_PAGE_SIZE = 20;

/** Número de página pedido (`?page=`): entero de 1 a 1000; cualquier otra cosa es la primera. */
export function parsePage(raw: unknown): number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v !== "string" || !/^\d{1,4}$/.test(v)) return 1;
  const n = Number(v);
  return n >= 1 && n <= 1000 ? n : 1;
}

/** Páginas que hay para `total` documentos (al menos una). */
export const pageCount = (total: number, size = DOCUMENTS_PAGE_SIZE): number => Math.max(1, Math.ceil((Number.isFinite(total) && total > 0 ? total : 0) / size));
