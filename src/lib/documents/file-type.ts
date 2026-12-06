/**
 * Tipo real de un archivo subido por sus primeros bytes («magic bytes»), nunca por la extensión ni por el tipo que declara el
 * navegador. La revisión de un PDF por dentro está en `pdf-scan.ts` y se ejecuta en un hilo con plazo desde `src/server/documents/pdf-inspect.ts`. Portado de Asesoría Fiscal Digital sin lo de HEIC, el recuento de páginas y la
 * lectura con IA (D8 no lee los documentos). Solo se admiten PDF, JPEG, PNG y WebP: nada que se ejecute ni se muestre como HTML o
 * SVG. No hay antivirus: se restringe a formatos que el servidor no abre ni procesa.
 */
export type DocFileKind = "pdf" | "jpeg" | "png" | "webp";

export const KIND_MIME: Readonly<Record<DocFileKind, string>> = {
  pdf: "application/pdf",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};
/** Extensión de la ruta en el bucket (la comprueba también la base de datos: pdf, jpg, png, webp). */
export const KIND_EXT: Readonly<Record<DocFileKind, string>> = { pdf: "pdf", jpeg: "jpg", png: "png", webp: "webp" };

const ascii = (b: Uint8Array, start: number, len: number) => String.fromCharCode(...b.subarray(start, start + len));

/** Tipo por los primeros bytes, o null si no es uno de los admitidos (un SVG, HTML, ZIP, ejecutable o cualquier otra cosa). */
export function detectFileKind(b: Uint8Array): DocFileKind | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  if (ascii(b, 0, 5) === "%PDF-") return "pdf";
  return null;
}
