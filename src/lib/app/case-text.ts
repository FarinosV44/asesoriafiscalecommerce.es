/**
 * Texto de las solicitudes de servicio y de los mensajes de un expediente (unidad D9, docs/APP-DESIGN.md §2.12.1): recortado, sin
 * caracteres de control ni de dirección de texto, con tope en CARACTERES (puntos de código, como `length()` de Postgres). Módulo puro,
 * sin Next ni Supabase: lo usan el formulario (para avisar antes), el servidor (que vuelve a validar) y las pruebas. La base lo
 * repite con CHECK (migración `20261207160000_services.sql`): `title` y `body` con el mismo patrón, para que ningún camino que escriba
 * en `cases` o `case_messages` (ni el personal) guarde lo que aquí se rechaza.
 *
 * Los mensajes son TEXTO PLANO: nunca se interpretan como HTML ni Markdown; la pantalla los pinta como texto de React (escapado).
 */
export const CASE_TITLE_MAX = 200;
/** Tope de lo que escribe la persona (la base admite 10.000 para las respuestas del personal). */
export const CASE_BODY_MAX = 4000;

/**
 * Controles C0 (salvo tabulación, salto de línea y retorno), DEL y C1, marcas de dirección (U+200E, U+200F, U+061C), embebidos y
 * aislados bidi (U+202A–U+202E, U+2066–U+2069), separadores de línea y párrafo (U+2028, U+2029) y la marca de orden de bytes (U+FEFF).
 */
// eslint-disable-next-line no-control-regex
const CONTROL_AND_BIDI = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u{200e}\u{200f}\u{061c}\u{2028}\u{2029}\u{202a}-\u{202e}\u{2066}-\u{2069}\u{feff}]/u;
/** Como el anterior, pero sin permitir la tabulación ni el salto de línea (una línea). */
// eslint-disable-next-line no-control-regex
const CONTROL_AND_BIDI_SINGLE_LINE = /[\u0000-\u001f\u007f-\u009f\u{200e}\u{200f}\u{061c}\u{2028}\u{2029}\u{202a}-\u{202e}\u{2066}-\u{2069}\u{feff}]/u;
const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

export type CleanTextResult = { ok: true; value: string } | { ok: false; reason: "empty" | "too_long" | "chars" };

function clean(raw: unknown, max: number, bad: RegExp, normaliseBreaks: boolean): CleanTextResult {
  if (typeof raw !== "string") return { ok: false, reason: "empty" };
  const text = (normaliseBreaks ? raw.replace(/\r\n?/g, "\n") : raw).trim();
  if (text.length === 0) return { ok: false, reason: "empty" };
  if (bad.test(text) || LONE_SURROGATE.test(text)) return { ok: false, reason: "chars" };
  if ([...text].length > max) return { ok: false, reason: "too_long" };
  return { ok: true, value: text };
}

/** Cuerpo de una solicitud o de un mensaje: varias líneas permitidas. */
export function cleanCaseText(raw: unknown, max: number = CASE_BODY_MAX): CleanTextResult {
  return clean(raw, max, CONTROL_AND_BIDI, true);
}

/** Título de un expediente: una sola línea. */
export function cleanCaseTitle(raw: unknown, max: number = CASE_TITLE_MAX): CleanTextResult {
  return clean(raw, max, CONTROL_AND_BIDI_SINGLE_LINE, false);
}
