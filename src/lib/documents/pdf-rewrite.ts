import type { PDFDict as PdfDictType, PDFDocument as PdfDocumentType } from "@cantoo/pdf-lib";
import type { PdfInfo, PdfInflater } from "./pdf-scan";

/**
 * Reescritura de un PDF por el servidor (D-078, unidad D8). Tras cuatro rondas de divergencias entre lo que lee el escáner y lo que lee
 * un lector (pdf.js, Acrobat, MuPDF), todo PDF aceptado se RECONSTRUYE con una biblioteca de confianza y solo se guardan los bytes
 * reconstruidos: lo que ve el lector es un PDF que escribió el servidor, de una sola sección, sin flujos de objetos ni flujos de
 * referencias, con páginas que solo llevan tamaño, giro, recursos y contenido. Lo que el archivo original ocultara a un lector da
 * igual porque el lector nunca lo lee.
 *
 * Este módulo exporta dos funciones AUTOCONTENIDAS (no usan nada de fuera de su cuerpo salvo tipos): `pdf-inspect.ts` las serializa con
 * `toString()` para ejecutarlas en el hilo con plazo, igual que `scanPdf`. Reciben la biblioteca como argumento para no cargarla en el
 * hilo principal ni en el empaquetado de Next.
 */

/** Topes de la reescritura (una sola fuente: el hilo los recibe serializados y las pruebas los importan). */
export const PDF_REWRITE_LIMITS = {
  /** Páginas máximas de un PDF aceptado. */
  maxPages: 500,
  /** Tamaño máximo de la entrada (el mismo que `MAX_FILE_BYTES`). */
  maxInputBytes: 10 * 1024 * 1024,
  /** Tamaño máximo de lo reconstruido, comprobado ANTES de pedir el búfer de escritura. */
  maxOutputBytes: 10 * 1024 * 1024,
  /** Bytes que puede producir la descompresión de UN flujo (flujos de objetos y de referencias al cargar). */
  maxDecodedPerStream: 64 * 1024 * 1024,
  /** Bytes que puede producir la descompresión de todos los flujos juntos en una revisión. */
  maxDecodedTotal: 192 * 1024 * 1024,
} as const;

export type PdfRewriteLimits = typeof PDF_REWRITE_LIMITS;

/** Resultado: el de la revisión (`PdfInfo`), los bytes reconstruidos si se aceptó y, si no, un código de motivo SIN datos del archivo. */
export interface PdfRewriteResult extends PdfInfo {
  output?: Uint8Array;
  detail?: string;
}

/** Estado del tope de descompresión instalado en la biblioteca. */
export interface DecodeGuard {
  /** Verdadero si algún flujo superó un tope (el error que lanza la biblioteca puede ser tragado por el lector de objetos: esto no). */
  tripped(): boolean;
}

/**
 * Tope de descompresión (el riesgo principal de cargar un PDF hostil con una biblioteca). Los `Uint8Array` que crea el inflado viven
 * FUERA del montón de V8, así que `resourceLimits` no los acota: un archivo de 1,5 MB llegó a 2 GB de memoria residente en 4 s. Todo
 * flujo decodificado de la biblioteca (Flate, LZW, ASCII85, ASCIIHex, RunLength, predictores) pide su memoria a
 * `DecodeStream.prototype.ensureBuffer`; aquí se envuelve esa función con un tope por flujo y un tope total. No se modifica
 * `node_modules`: se parchea el prototipo en memoria, en el módulo que la biblioteca carga de verdad (el hilo lo localiza por ruta
 * absoluta porque el `exports` del paquete no deja entrar a `core/streams/`).
 *
 * Falla cerrado: si `ensureBuffer` ya no existe, o una subclase de flujo la redefine (una actualización de la biblioteca), lanza, y el
 * hilo termina en error (archivo rechazado). Una prueba construye bombas y exige el rechazo por este tope y en menos de 1,5 s.
 */
export function installDecodeGuard(
  DecodeStream: { prototype: Record<string, unknown> },
  streams: Array<{ prototype: object }>,
  limits: { maxDecodedPerStream: number; maxDecodedTotal: number },
): DecodeGuard {
  const proto = DecodeStream.prototype as { ensureBuffer?: ((n: number) => Uint8Array) & { eccGuard?: DecodeGuard } };
  const original = proto.ensureBuffer;
  if (typeof original !== "function") throw new Error("guard_unavailable");
  // Ninguna subclase puede saltarse el tope redefiniendo el método.
  for (const s of streams) if (Object.prototype.hasOwnProperty.call(s.prototype, "ensureBuffer")) throw new Error("guard_bypassed");
  if (original.eccGuard) return original.eccGuard;
  let tripped = false;
  let used = 0;
  const guarded = function (this: { buffer: Uint8Array; minBufferLength: number }, requested: number): Uint8Array {
    const have = this.buffer.byteLength;
    if (requested <= have) return this.buffer;
    // `!(x <= tope)` también rechaza NaN e Infinity.
    if (!(requested <= limits.maxDecodedPerStream)) {
      tripped = true;
      throw new Error("decode_limit");
    }
    let size = this.minBufferLength;
    while (size < requested) size *= 2;
    used += size - have;
    if (!(size <= limits.maxDecodedPerStream) || used > limits.maxDecodedTotal) {
      tripped = true;
      throw new Error("decode_limit");
    }
    return (original as (n: number) => Uint8Array).call(this, requested);
  } as ((n: number) => Uint8Array) & { eccGuard?: DecodeGuard };
  const guard: DecodeGuard = { tripped: () => tripped };
  guarded.eccGuard = guard;
  proto.ensureBuffer = guarded;
  return guard;
}

/**
 * Reconstruye `input` y revisa lo reconstruido. AUTOCONTENIDA (ver arriba). `deps.lib` es `@cantoo/pdf-lib`, `deps.scan` es `scanPdf`
 * y `deps.guard` el tope de descompresión ya instalado en esa misma biblioteca.
 *
 * 1. Tamaño y cabecera `%PDF-` en el primer kilobyte.
 * 2. Carga sin contraseña (`ignoreEncryption` apagado: un PDF cifrado se rechaza como cifrado) y con `throwOnInvalidObject`.
 * 3. Sin páginas, con más de `maxPages` o sin raíz o árbol de páginas: se rechaza.
 * 4. Cada página de origen se deja en una lista blanca (Type, MediaBox, CropBox, Rotate, Resources, Contents, UserUnit) con el tamaño,
 *    el giro y los recursos HEREDADOS ya escritos en la propia página, y las páginas se copian a un documento nuevo.
 * 5. Se recorren TODOS los objetos del documento nuevo (diccionarios y diccionarios de flujos, a cualquier profundidad): se borran las
 *    claves de acciones, formularios, adjuntos, enlaces y metadatos (y, en los flujos, las de datos externos: /F, /FFilter, /FDecodeParms),
 *    se retira lo que queda sin alcanzar y si queda un flujo de adjuntos, de objetos o de referencias, un
 *    /Filespec, una /Annot o una acción peligrosa, se rechaza como activo.
 * 6. Se guarda con tabla de referencias clásica (sin flujos de objetos) y se comprueba la cola: una sola `startxref` y un solo `%%EOF`,
 *    sin nada detrás.
 * 7. El escáner revisa la SALIDA; cualquier hallazgo la rechaza.
 */
export async function rewritePdf(
  input: Uint8Array,
  deps: {
    lib: typeof import("@cantoo/pdf-lib");
    guard: DecodeGuard;
    scan: (bytes: Uint8Array, zlib: PdfInflater) => PdfInfo;
    zlib: PdfInflater;
    limits: { maxPages: number; maxInputBytes: number; maxOutputBytes: number };
  },
): Promise<PdfRewriteResult> {
  const { lib, guard, scan, zlib, limits } = deps;
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFStream, PDFNumber, PDFRef, EncryptedPDFError } = lib;
  const reject = (detail: string): PdfRewriteResult => ({ encrypted: false, active: false, uninspectable: true, detail });
  const KEEP = new Set(["Type", "MediaBox", "CropBox", "Rotate", "Resources", "Contents", "UserUnit"]);
  const DENY_KEYS = new Set([
    "AA", "A", "AF", "JS", "OpenAction", "Launch", "URI", "XFA", "AcroForm", "Names", "EF", "FS", "RichMedia", "Rendition", "PieceInfo", "OPI", "Ref", "Dest", "Annots", "Metadata", "Thumb", "B",
  ]);
  const EXTERNAL_STREAM_KEYS = new Set(["F", "FFilter", "FDecodeParms"]);
  const BAD_TYPES = new Set(["EmbeddedFile", "ObjStm", "XRef", "Filespec", "Annot"]);
  const BAD_S = new Set([
    "JavaScript", "Launch", "URI", "SubmitForm", "ImportData", "GoToR", "GoToE", "Rendition", "Movie", "Sound", "ResetForm", "Hide", "Named", "SetOCGState", "GoTo3DView", "RichMediaExecute",
  ]);

  if (input.byteLength === 0 || input.byteLength > limits.maxInputBytes) return reject("size");
  let headerAt = -1;
  const headEnd = Math.min(input.byteLength, 1024) - 4;
  for (let i = 0; i < headEnd && headerAt < 0; i++) {
    if (input[i] === 0x25 && input[i + 1] === 0x50 && input[i + 2] === 0x44 && input[i + 3] === 0x46 && input[i + 4] === 0x2d) headerAt = i;
  }
  if (headerAt < 0) return reject("no_header");

  let src: PdfDocumentType;
  try {
    src = await PDFDocument.load(input, { updateMetadata: false, throwOnInvalidObject: true, parseSpeed: lib.ParseSpeeds.Fastest });
  } catch (e) {
    if (e instanceof EncryptedPDFError) return { encrypted: true, active: false, uninspectable: false, detail: "encrypted" };
    return reject(guard.tripped() ? "decode_limit" : "load_failed");
  }
  // El lector de objetos de la biblioteca puede tragarse el error de un flujo de objetos: el tope se mira siempre aparte.
  if (guard.tripped()) return reject("decode_limit");

  let pages: ReturnType<typeof src.getPages>;
  try {
    const pagesDict = src.catalog.lookupMaybe(PDFName.of("Pages"), PDFDict);
    if (!pagesDict) return reject("no_pages");
    pages = src.getPages();
  } catch {
    return reject(guard.tripped() ? "decode_limit" : "bad_page_tree");
  }
  if (guard.tripped()) return reject("decode_limit");
  if (pages.length === 0) return reject("no_pages");
  if (pages.length > limits.maxPages) return reject("too_many_pages");
  // Un mismo nodo de página repetido en /Kids: el copiador lo registra una vez por entrada y cada copia arrastra sus objetos directos.
  // pdf.js tampoco lo acepta.
  if (new Set(pages.map((p) => p.node)).size !== pages.length) return reject("duplicate_pages");

  const ctx = src.context;
  // Un /Resources DIRECTO heredado se registra una sola vez como objeto indirecto y todas las páginas llevan su referencia: puesto
  // directo en cada página, el copiador lo deduplica por identidad pero el escritor lo cuenta (y lo escribe) una vez por página.
  const registered = new Map<unknown, unknown>();
  const finite = (n: number) => typeof n === "number" && Number.isFinite(n);
  try {
    for (const page of pages) {
      const node = page.node;
      const mb = page.getMediaBox();
      if (![mb.x, mb.y, mb.width, mb.height].every(finite) || mb.width === 0 || mb.height === 0 || Math.abs(mb.width) > 1e6 || Math.abs(mb.height) > 1e6) return reject("bad_mediabox");
      const cb = page.getCropBox();
      const cropOk = [cb.x, cb.y, cb.width, cb.height].every(finite) && cb.width !== 0 && cb.height !== 0;
      const rawAngle = page.getRotation().angle;
      const angle = finite(rawAngle) && rawAngle % 90 === 0 ? ((rawAngle % 360) + 360) % 360 : 0;
      // Lo heredado se lee ANTES de vaciar la página. Se conserva la referencia al diccionario de recursos (si la tiene) para que el
      // copiador lo comparta entre páginas en lugar de repetirlo.
      const rawResources = node.getInheritableAttribute(PDFName.of("Resources"));
      const resolvedResources = ctx.lookupMaybe(rawResources, PDFDict);
      const rawContents = node.get(PDFName.of("Contents"));
      const contents: unknown = rawContents === undefined ? undefined : ctx.lookup(rawContents);
      const userUnit = ctx.lookupMaybe(node.get(PDFName.of("UserUnit")), PDFNumber);
      let keptContents: unknown;
      if (contents instanceof PDFStream) keptContents = rawContents;
      else if (contents instanceof PDFArray) {
        const refs: unknown[] = [];
        for (let i = 0; i < contents.size(); i++) {
          const item = contents.get(i);
          if (item instanceof PDFRef && ctx.lookup(item) instanceof PDFStream) refs.push(item);
        }
        keptContents = ctx.obj(refs as never);
      }
      for (const k of node.keys()) if (!KEEP.has(k.decodeText())) node.delete(k);
      node.set(PDFName.of("Type"), PDFName.of("Page"));
      node.set(PDFName.of("MediaBox"), ctx.obj([mb.x, mb.y, mb.x + mb.width, mb.y + mb.height]));
      node.set(PDFName.of("CropBox"), ctx.obj(cropOk ? [cb.x, cb.y, cb.x + cb.width, cb.y + cb.height] : [mb.x, mb.y, mb.x + mb.width, mb.y + mb.height]));
      node.set(PDFName.of("Rotate"), ctx.obj(angle));
      if (resolvedResources) {
        let resRef = rawResources instanceof PDFRef ? rawResources : registered.get(resolvedResources);
        if (!resRef) {
          resRef = ctx.register(resolvedResources);
          registered.set(resolvedResources, resRef);
        }
        node.set(PDFName.of("Resources"), resRef as never);
      }
      else node.delete(PDFName.of("Resources"));
      if (keptContents) node.set(PDFName.of("Contents"), keptContents as never);
      else node.delete(PDFName.of("Contents"));
      if (userUnit && finite(userUnit.asNumber()) && userUnit.asNumber() > 0) node.set(PDFName.of("UserUnit"), ctx.obj(userUnit.asNumber()));
      else node.delete(PDFName.of("UserUnit"));
    }
  } catch {
    return reject(guard.tripped() ? "decode_limit" : "bad_page");
  }

  let bytes: Uint8Array;
  try {
    const out = await PDFDocument.create({ updateMetadata: false });
    const copies = await out.copyPages(src, src.getPageIndices());
    for (const p of copies) out.addPage(p);
    if (guard.tripped()) return reject("decode_limit");

    // Limpieza de la salida, en dos pasadas. 1) Desde la raíz, a cualquier profundidad (lo directo dentro de diccionarios, arrays y
    // diccionarios de flujos, y lo indirecto siguiendo las referencias): ANTES de seguir una referencia se borran las claves de
    // acciones, formularios, adjuntos, enlaces y metadatos del diccionario que la lleva, de modo que lo que solo colgaba de ellas
    // (un /Filespec, un flujo de adjunto, una acción) queda sin alcanzar, y todo objeto sin alcanzar se retira del documento (si no, se
    // guardaría igualmente). 2) Sobre TODOS los objetos que quedan: si hay un flujo de adjuntos, de objetos o de referencias, un
    // /Filespec, una /Annot o una acción peligrosa, se rechaza como activo.
    const octx = out.context;
    let remaining = 0;
    let shared = false;
    const nameValue = (v: unknown): string | null => {
      const r = v instanceof PDFRef ? octx.lookup(v) : v;
      return r instanceof PDFName ? r.decodeText() : null;
    };
    const visitDict = (d: PdfDictType, stack: unknown[], isStream: boolean) => {
      for (const k of d.keys()) if (DENY_KEYS.has(k.decodeText())) d.delete(k);
      // Un flujo con /F lee sus datos de un archivo externo: el flujo guarda los suyos o no es de este servidor.
      if (isStream) for (const k of d.keys()) if (EXTERNAL_STREAM_KEYS.has(k.decodeText())) d.delete(k);
      const type = nameValue(d.get(PDFName.of("Type")));
      if (type !== null && BAD_TYPES.has(type)) remaining++;
      const s = nameValue(d.get(PDFName.of("S")));
      if (s !== null && BAD_S.has(s)) remaining++;
      for (const k of d.keys()) stack.push(d.get(k));
    };
    const walk = (starts: unknown[], follow: boolean, reached: Set<unknown>) => {
      const seen = new Set<unknown>();
      const stack = starts.slice();
      while (stack.length > 0) {
        const o = stack.pop();
        if (o instanceof PDFRef) {
          if (follow && !reached.has(o)) {
            reached.add(o);
            stack.push(octx.lookup(o));
          }
          continue;
        }
        if (o === null || typeof o !== "object") continue;
        // Un contenedor DIRECTO (diccionario, array o flujo) alcanzado dos veces está compartido por identidad: el escritor lo cuenta
        // y lo escribe una vez por sitio (y su tamaño es exponencial si se comparten niveles encadenados). Una salida legítima no los
        // comparte (el /Resources heredado ya va por referencia), así que se rechaza. Nombres y números internados no cuentan.
        const container = o instanceof PDFStream || o instanceof PDFDict || o instanceof PDFArray;
        if (seen.has(o)) {
          if (container) shared = true;
          continue;
        }
        seen.add(o);
        if (o instanceof PDFStream) visitDict(o.dict, stack, true);
        else if (o instanceof PDFDict) visitDict(o, stack, false);
        else if (o instanceof PDFArray) for (let i = 0; i < o.size(); i++) stack.push(o.get(i));
      }
    };
    const reached = new Set<unknown>();
    walk([octx.trailerInfo.Root], true, reached);
    for (const [ref] of octx.enumerateIndirectObjects()) if (!reached.has(ref)) octx.delete(ref);
    remaining = 0;
    walk(
      octx.enumerateIndirectObjects().map(([, obj]) => obj),
      false,
      reached,
    );
    if (shared) return reject("shared_direct");
    if (remaining > 0) return { encrypted: false, active: true, uninspectable: false, detail: "rewrite_active" };

    // Tamaño de lo que se va a escribir, ANTES de pedir el búfer: el escritor reserva `new Uint8Array(size)` de una vez y cuenta un
    // objeto directo compartido una vez por cada sitio en que aparece (con 500 páginas que comparten 10 MB serían 5 GB). Misma
    // aritmética que `PDFWriter.computeBufferSize`, sin reservar nada; se corta en cuanto pasa del tope.
    let planned = 0;
    for (const [ref, obj] of octx.enumerateIndirectObjects()) {
      planned += ref.sizeInBytes() + 3 + obj.sizeInBytes() + 9 + 32;
      if (planned > limits.maxOutputBytes) return reject("output_too_large");
    }

    bytes = await out.save({ useObjectStreams: false, addDefaultPage: false });
  } catch {
    return reject(guard.tripped() ? "decode_limit" : "rewrite_failed");
  }
  if (guard.tripped()) return reject("decode_limit");

  // La cola de lo escrito: una sola `startxref`, un solo `%%EOF` y nada detrás (un lector parte del último y lee hacia atrás).
  const out = new Uint8Array(bytes);
  const txt = Buffer.from(out.buffer, out.byteOffset, out.byteLength).toString("latin1");
  if (txt.split("startxref").length !== 2 || txt.split("%%EOF").length !== 2 || !/startxref\r?\n\d+\r?\n%%EOF\r?\n?$/.test(txt)) return reject("bad_tail");
  if (out.byteLength > limits.maxOutputBytes) return reject("output_too_large");

  const verdict = scan(out, zlib);
  if (verdict.encrypted || verdict.active || verdict.uninspectable) return { encrypted: false, active: verdict.active, uninspectable: !verdict.active, detail: "output_scan" };
  return { encrypted: false, active: false, uninspectable: false, output: out };
}
