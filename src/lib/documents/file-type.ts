import { inflateSync } from "node:zlib";

/**
 * Tipo real de un archivo subido por sus primeros bytes («magic bytes»), nunca por la extensión ni por el tipo que declara el
 * navegador, y revisión de un PDF por dentro. Portado de Asesoría Fiscal Digital sin lo de HEIC, el recuento de páginas y la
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

export interface PdfInfo {
  /** PDF cifrado o con contraseña. */
  encrypted: boolean;
  /** Contenido activo o externo (JavaScript, acciones automáticas, formularios, adjuntos, XFA…). */
  active: boolean;
  /** Algún flujo no se ha podido inspeccionar (filtro desconocido, compresión rota o demasiado grande): falla cerrado. */
  uninspectable: boolean;
}

const MAX_STREAMS = 300;
const MAX_INFLATED_TOTAL = 24 * 1024 * 1024;
const MAX_INFLATED_ONE = 6 * 1024 * 1024;

/** Claves que delatan contenido activo o externo. Se buscan con los nombres ya decodificados (#xx). /URI (enlaces) se permite: muchas facturas legítimas los llevan y el servidor nunca abre ni muestra el PDF. */
const ACTIVE_KEYS = /\/(JavaScript|JS|AA|OpenAction|Launch|SubmitForm|ImportData|EmbeddedFile|EmbeddedFiles|XFA|RichMedia|GoToR|GoToE)(?![A-Za-z0-9])/;
/** Filtros de imagen: su contenido no puede esconder objetos PDF y no hace falta descomprimirlos. */
const IMAGE_FILTERS = new Set(["DCTDecode", "JPXDecode", "CCITTFaxDecode", "JBIG2Decode"]);
const NAME_TOKEN = /\/[^\s/[\]<>(){}%]*/g;

/** Decodifica las secuencias #xx de los nombres PDF (/Java#53cript es /JavaScript). */
export function decodePdfNames(s: string): string {
  return s.replace(NAME_TOKEN, (name) => (name.includes("#") ? name.replace(/#([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))) : name));
}

/** Filtros declarados en el diccionario de un flujo (el texto entre «<<» y «stream»). */
function streamFilters(dict: string): string[] {
  const m = /\/Filter\s*(\[[^\]]*\]|\/[A-Za-z0-9]+)/.exec(dict);
  if (!m) return [];
  return [...m[1]!.matchAll(/\/([A-Za-z0-9]+)/g)].map((x) => x[1]!);
}

/**
 * Lectura mínima de un PDF sin dependencias y con límites estrictos: busca contenido activo en el texto y en los flujos
 * comprimidos (FlateDecode, donde los PDF modernos guardan los objetos). Falla CERRADO: un flujo con un filtro que no sabemos
 * leer (salvo imágenes) o que no se descomprime dentro de los topes deja el PDF como «no inspeccionable».
 */
export function inspectPdf(buf: Uint8Array): PdfInfo {
  const raw = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  const head = raw.toString("latin1");
  const texts = [decodePdfNames(head)];
  let total = 0;
  let streams = 0;
  let uninspectable = false;
  let from = 0;
  while (!uninspectable) {
    const s = raw.indexOf("stream", from, "latin1");
    if (s < 0) break;
    let start = s + 6;
    if (raw[start] === 0x0d) start += 1;
    if (raw[start] === 0x0a) start += 1;
    const end = raw.indexOf("endstream", start, "latin1");
    if (end < 0) {
      uninspectable = true;
      break;
    }
    from = end + 9;
    // «endstream» también contiene «stream»: se salta.
    if (s >= 3 && raw.toString("latin1", s - 3, s) === "end") continue;
    streams += 1;
    if (streams > MAX_STREAMS) {
      uninspectable = true;
      break;
    }
    const dictStart = head.lastIndexOf("<<", s);
    const filters = streamFilters(decodePdfNames(head.slice(Math.max(0, dictStart), s)));
    // Sin compresión su texto ya está en `head`; las imágenes no pueden esconder objetos.
    if (filters.length === 0 || filters.every((f) => IMAGE_FILTERS.has(f))) continue;
    if (filters.length !== 1 || filters[0] !== "FlateDecode") {
      uninspectable = true;
      break;
    }
    try {
      const out = inflateSync(raw.subarray(start, end), { maxOutputLength: MAX_INFLATED_ONE });
      total += out.length;
      if (total > MAX_INFLATED_TOTAL) {
        uninspectable = true;
        break;
      }
      texts.push(decodePdfNames(out.toString("latin1")));
    } catch {
      uninspectable = true;
      break;
    }
  }
  const all = texts.join("\n");
  return { encrypted: /\/Encrypt(?![A-Za-z0-9])/.test(texts[0]!), active: ACTIVE_KEYS.test(all), uninspectable };
}
