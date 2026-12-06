/**
 * Cuenta las partes de un cuerpo multipart/form-data ANTES de entregárselo a `formData()`.
 *
 * Por qué: el analizador de `formData()` trabaja por parte. Un cuerpo de 10 MB con ~140.000 partes de un byte bloquea el bucle de
 * eventos varios segundos y reserva cientos de MB, aunque el tamaño total esté dentro del tope. El tope de bytes no basta; hace falta
 * también un tope de partes, y comprobarlo cuesta una búsqueda de bytes nativa (`Buffer.indexOf`), sin construir nada por parte.
 *
 * Qué cuenta: las líneas `--boundary` que ABREN una parte (al principio del cuerpo o tras un salto de línea, y sin `--` detrás: eso
 * es el delimitador de cierre). Es lo mismo que cuenta el analizador, porque el delimitador solo vale al principio de línea; un
 * `--boundary` dentro de los datos de una parte es imposible por definición (el emisor elige un `boundary` que no aparece en ellos).
 *
 * Uso compartido: la subida de documentos (D8) y la importación. Si cambia el criterio, cambia para las dos.
 */

/** Máximo de partes que aceptan las subidas con un archivo y tres campos de texto (file, title, category, expiresOn). */
export const MAX_MULTIPART_PARTS = 4;

/** RFC 2046 §5.1.1: 1 a 70 caracteres. Sin comillas no admite espacios ni separadores. */
const BOUNDARY_QUOTED = /;\s*boundary\s*=\s*"([^"\r\n]{1,70})"/i;
const BOUNDARY_TOKEN = /;\s*boundary\s*=\s*([^\s;",]{1,70})(?=\s*(?:;|$))/i;

/** El `boundary` de la cabecera Content-Type, o null si falta, está vacío o pasa de 70 caracteres. */
export function multipartBoundary(contentType: string): string | null {
  if (typeof contentType !== "string" || contentType.length > 1024) return null;
  const m = BOUNDARY_QUOTED.exec(contentType) ?? BOUNDARY_TOKEN.exec(contentType);
  const boundary = m?.[1] ?? null;
  if (boundary === null || boundary.length === 0 || /\s$/.test(boundary)) return null;
  return boundary;
}

/**
 * Número de partes del cuerpo, o null si el Content-Type no trae un `boundary` utilizable.
 * `stopAfter` corta la búsqueda en cuanto se supera: el coste queda acotado por ese tope y no por lo que mande el cliente
 * (con el tope por defecto, `MAX_MULTIPART_PARTS + 1`, devuelve como mucho 5).
 */
export function countMultipartParts(body: Uint8Array, contentType: string, stopAfter: number = MAX_MULTIPART_PARTS + 1): number | null {
  const boundary = multipartBoundary(contentType);
  if (boundary === null) return null;
  const buf = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const needle = Buffer.from(`--${boundary}`, "latin1");
  let count = 0;
  let from = 0;
  while (count < stopAfter) {
    const at = buf.indexOf(needle, from);
    if (at === -1) break;
    from = at + needle.length;
    const startsLine = at === 0 || buf[at - 1] === 0x0a;
    if (!startsLine) continue;
    // `--boundary--` cierra el cuerpo: no abre una parte.
    if (buf[from] === 0x2d && buf[from + 1] === 0x2d) continue;
    count += 1;
  }
  return count;
}

/**
 * true si el cuerpo no se debe analizar: pasa de `maxParts` partes o no se puede saber cuántas trae (sin `boundary` utilizable;
 * `formData()` lo rechazaría igualmente, así que se cierra el paso aquí en lugar de dejarlo entrar).
 */
export function tooManyParts(body: Uint8Array, contentType: string, maxParts: number = MAX_MULTIPART_PARTS): boolean {
  const n = countMultipartParts(body, contentType, maxParts + 1);
  return n === null || n > maxParts;
}
