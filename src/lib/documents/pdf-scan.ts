export interface PdfInfo {
  /** PDF cifrado o con contraseña. */
  encrypted: boolean;
  /** Contenido activo o externo (JavaScript, acciones automáticas, formularios, adjuntos, XFA…). */
  active: boolean;
  /** Algo no se ha podido inspeccionar (estructura rara, filtro desconocido o indirecto, compresión rota o demasiado grande): falla cerrado. */
  uninspectable: boolean;
}

/** Lo único que la revisión necesita de `node:zlib` (se inyecta para que la función no dependa de nada fuera de sí misma). */
export interface PdfInflater {
  /**
   * Con `info: true` devuelve `{ buffer, engine }` y `engine.bytesWritten` son los bytes de entrada que el inflado consumió. (El tipo
   * de retorno es `unknown` porque las sobrecargas de `node:zlib` no encajan en una firma única; `scanPdf` lo estrecha.)
   */
  inflateSync(buf: Uint8Array, opts: { maxOutputLength: number; info: true }): unknown;
}

/**
 * Revisión de un PDF por dentro, SIN dependencias y AUTOCONTENIDA: no usa nada de fuera de su cuerpo (ni constantes ni funciones del
 * módulo), porque `pdf-inspect.ts` la serializa con `toString()` para ejecutarla en un hilo aparte con plazo. Mientras la lea
 * desde un hilo, un archivo hostil como mucho agota el plazo (y se rechaza); aun así tiene coste lineal y topes propios.
 *
 * Qué hace (D8, auditoría de seguridad F1 y F4):
 *  1. Busca contenido activo en el texto del archivo y en lo que sale de descomprimir sus flujos (FlateDecode, donde los PDF modernos
 *     guardan los objetos), con los nombres ya decodificados (`/Java#53cript` es `/JavaScript`).
 *  2. Recorre el archivo HACIA DELANTE por objetos «N G obj»: el diccionario se lee con anidamiento equilibrado (cadenas, comentarios,
 *     diccionarios y listas anidados) desde su `<<` hasta su `>>`; nada de mirar hacia atrás ni de expresiones regulares sobre
 *     texto sin acotar. Cada paso avanza: el coste es lineal en el tamaño del archivo.
 *  3. Un flujo solo se acepta si pertenece a un objeto leído así. Una palabra `stream` fuera de un objeto (en un comentario, tras un
 *     comentario, en un objeto raro) es un flujo que un lector podría ver y nosotros no: no inspeccionable.
 *  4. Filtro del flujo: ninguno o solo de imagen (no esconden objetos), o exactamente FlateDecode, con su predictor deshecho (PNG
 *     10-15 y TIFF 2 de 8 bits; se revisa la salida con y sin predictor). Un filtro indirecto (`7 0 R`), desconocido, abreviado
 *     o con más de un paso, claves `/F` `/DP` `/FFilter` `/FDecodeParms`, claves repetidas, parámetros que no se entienden:
 *     no inspeccionable.
 *  5. Topes: 300 flujos, 6 MB descomprimidos por flujo y 24 MB en total, profundidad 24.
 *  6. Nada escondido dentro de los datos de un flujo (auditoría H1): un lector que localiza los objetos por la tabla xref ve un
 *     objeto aunque esté DENTRO de los datos crudos de otro flujo, donde este recorrido no entra. Por eso los datos crudos
 *     [start,end) de cada flujo no pueden contener una cabecera «N G obj» ni la palabra `stream`; un `/Length` entero directo tiene
 *     que cuadrar con los datos (con o sin el salto de línea previo a `endstream`); un flujo Flate tiene que ser consumido por
 *     completo por el inflado (solo blancos detrás); y un flujo con filtro de imagen solo se salta si no tiene `/N`, `/First` ni
 *     `/Extends` (los de un ObjStm). Cualquiera de esas cosas deja el archivo como no inspeccionable, pero el recorrido sigue para
 *     que el contenido activo, si lo hay, se informe como tal.
 */
export function scanPdf(input: Uint8Array, zlib: PdfInflater): PdfInfo {
  const MAX_STREAMS = 300;
  const MAX_TOTAL = 24 * 1024 * 1024;
  const MAX_ONE = 6 * 1024 * 1024;
  const MAX_DEPTH = 24;
  const MAX_ROW = 1 << 20;
  const ACTIVE = /\/(JavaScript|JS|AA|OpenAction|Launch|SubmitForm|ImportData|EmbeddedFile|EmbeddedFiles|XFA|RichMedia|GoToR|GoToE)(?![A-Za-z0-9])/;
  const OBJ = /(\d{1,10})[ \t\r\n\f\0]+(\d{1,5})[ \t\r\n\f\0]+obj(?![A-Za-z0-9])/g;
  const REF = /[ \t\r\n\f\0]+\d{1,5}[ \t\r\n\f\0]+R(?![A-Za-z0-9])/y;

  type V = { t: "name"; v: string } | { t: "num"; v: number } | { t: "null" } | { t: "ref" } | { t: "other" } | { t: "arr"; a: V[] } | { t: "dict"; d: Record<string, V>; dup: boolean };

  const raw = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const head = raw.toString("latin1");
  const n = head.length;
  const bad = (): never => {
    throw new Error("uninspectable");
  };
  const cc = (i: number) => head.charCodeAt(i);
  const isWs = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const isDelim = (c: number) => c === 40 || c === 41 || c === 60 || c === 62 || c === 91 || c === 93 || c === 123 || c === 125 || c === 47 || c === 37;
  const isAlnum = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const decodeNames = (s: string) =>
    s.replace(/\/[^\s/[\]<>(){}%]*/g, (name) => (name.includes("#") ? name.replace(/#([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))) : name));
  const decodeName = (s: string) => (s.includes("#") ? s.replace(/#([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))) : s);

  /** Salta espacios y comentarios (`%` hasta el fin de línea). */
  const skip = (i0: number): number => {
    let i = i0;
    while (i < n) {
      const c = cc(i);
      if (isWs(c)) i += 1;
      else if (c === 37) {
        while (i < n && cc(i) !== 10 && cc(i) !== 13) i += 1;
      } else break;
    }
    return i;
  };
  const regularEnd = (i0: number): number => {
    let j = i0;
    while (j < n && !isWs(cc(j)) && !isDelim(cc(j))) j += 1;
    return j;
  };

  const value = (i0: number, depth: number): [V, number] => {
    if (depth > MAX_DEPTH) return bad();
    const i = skip(i0);
    if (i >= n) return bad();
    const c = cc(i);
    if (c === 47) {
      const j = regularEnd(i + 1);
      return [{ t: "name", v: decodeName(head.slice(i + 1, j)) }, j];
    }
    if (c === 60) {
      if (cc(i + 1) === 60) return dict(i + 2, depth + 1);
      const j = head.indexOf(">", i + 1);
      return j < 0 ? bad() : [{ t: "other" }, j + 1];
    }
    if (c === 40) {
      let level = 1;
      let j = i + 1;
      while (j < n) {
        const ch = cc(j);
        if (ch === 92) j += 2;
        else {
          if (ch === 40) level += 1;
          else if (ch === 41) {
            level -= 1;
            if (level === 0) return [{ t: "other" }, j + 1];
          }
          j += 1;
        }
      }
      return bad();
    }
    if (c === 91) {
      const a: V[] = [];
      let j = i + 1;
      for (;;) {
        j = skip(j);
        if (j >= n) return bad();
        if (cc(j) === 93) return [{ t: "arr", a }, j + 1];
        const [v, next] = value(j, depth + 1);
        a.push(v);
        j = next;
      }
    }
    if (c === 62 || c === 41 || c === 93 || c === 123 || c === 125) return bad();
    const j = regularEnd(i);
    const tok = head.slice(i, j);
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok)) {
      if (/^\d{1,5}$/.test(tok)) {
        REF.lastIndex = j;
        if (REF.test(head)) return [{ t: "ref" }, REF.lastIndex];
      }
      return [{ t: "num", v: parseFloat(tok) }, j];
    }
    return [tok === "null" ? { t: "null" } : { t: "other" }, j];
  };

  const dict = (i0: number, depth: number): [V, number] => {
    const d: Record<string, V> = Object.create(null);
    let dup = false;
    let j = i0;
    for (;;) {
      j = skip(j);
      if (j >= n) return bad();
      const c = cc(j);
      if (c === 62) return cc(j + 1) === 62 ? [{ t: "dict", d, dup }, j + 2] : bad();
      if (c !== 47) return bad();
      const k = regularEnd(j + 1);
      const key = decodeName(head.slice(j + 1, k));
      const [v, next] = value(k, depth);
      if (key in d) dup = true;
      d[key] = v;
      j = next;
    }
  };

  /**
   * ¿Hay una palabra `stream` (delimitada) entre `from` y `to`? Los tramos se piden en orden creciente y sin solaparse; la
   * siguiente aparición de «stream» se recuerda para no buscarla desde cero en cada objeto (sería cuadrático).
   */
  let nextStream = -1; // primera aparición conocida (n + 1: no hay más); queda «vieja» cuando la posición la deja atrás
  const strayStream = (from: number, to: number): boolean => {
    let at = from;
    for (;;) {
      if (nextStream < at) {
        const found = head.indexOf("stream", at);
        nextStream = found < 0 ? n + 1 : found;
      }
      const idx = nextStream;
      if (idx >= to) return false;
      const before = idx > 0 ? cc(idx - 1) : 32;
      const after = idx + 6 < n ? cc(idx + 6) : 32;
      if (!isAlnum(before) && !isAlnum(after)) return true;
      at = idx + 6;
    }
  };

  const num = (d: Record<string, V>, key: string, dflt: number): number => {
    const v = d[key];
    if (v === undefined) return dflt;
    return v.t === "num" && Number.isFinite(v.v) && Number.isInteger(v.v) ? v.v : bad();
  };

  /** Deshace el predictor de un flujo Flate (PNG 10-15 o TIFF 2 de 8 bits). Null: sin predictor. */
  const unwind = (out: Buffer, parms: Record<string, V> | null): Buffer | null => {
    if (!parms) return null;
    const predictor = num(parms, "Predictor", 1);
    if (predictor === 1) return null;
    const colors = num(parms, "Colors", 1);
    const bpc = num(parms, "BitsPerComponent", 8);
    const columns = num(parms, "Columns", 1);
    if (colors < 1 || colors > 32 || ![1, 2, 4, 8, 16].includes(bpc) || columns < 1 || columns > 1 << 24) return bad();
    const rowBytes = Math.ceil((colors * bpc * columns) / 8);
    if (rowBytes > MAX_ROW) return bad();
    const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
    if (predictor === 2) {
      if (bpc !== 8) return bad();
      const res = Buffer.from(out);
      for (let i = 0; i < res.length; i++) {
        const col = i % rowBytes;
        if (col >= colors) res[i] = (res[i]! + res[i - colors]!) & 255;
      }
      return res;
    }
    if (predictor < 10 || predictor > 15) return bad();
    const stride = rowBytes + 1;
    const rows = Math.ceil(out.length / stride);
    const res = Buffer.alloc(rows * rowBytes);
    for (let r = 0; r < rows; r++) {
      const base = r * stride;
      const ft = out[base]!;
      if (ft > 4) return bad();
      for (let x = 0; x < rowBytes && base + 1 + x < out.length; x++) {
        const v = out[base + 1 + x]!;
        const at = r * rowBytes + x;
        const left = x >= bpp ? res[at - bpp]! : 0;
        const up = r > 0 ? res[at - rowBytes]! : 0;
        const ul = r > 0 && x >= bpp ? res[at - rowBytes - bpp]! : 0;
        let add = 0;
        if (ft === 1) add = left;
        else if (ft === 2) add = up;
        else if (ft === 3) add = (left + up) >> 1;
        else if (ft === 4) {
          const p = left + up - ul;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - ul);
          add = pa <= pb && pa <= pc ? left : pb <= pc ? up : ul;
        }
        res[at] = (v + add) & 255;
      }
    }
    return res;
  };

  const encrypted = /\/Encrypt(?![A-Za-z0-9])/.test(decodeNames(head));
  const fail = (): PdfInfo => ({ encrypted, active: false, uninspectable: true });
  try {
    if (ACTIVE.test(decodeNames(head))) return { encrypted, active: true, uninspectable: false };
    let total = 0;
    let streams = 0;
    let suspect = false; // H1: algo en los datos de un flujo no cuadra (se sigue leyendo: el contenido activo tiene prioridad)
    let pos = 0;
    OBJ.lastIndex = 0;
    for (;;) {
      OBJ.lastIndex = pos;
      const m = OBJ.exec(head);
      if (strayStream(pos, m ? m.index : n)) return fail();
      if (!m) break;
      const afterObj = m.index + m[0].length;
      const k = afterObj < n && isWs(cc(afterObj)) ? skip(afterObj) : afterObj;
      if (!(k + 1 < n && cc(k) === 60 && cc(k + 1) === 60)) {
        pos = afterObj;
        continue;
      }
      const [dv, dictEnd] = dict(k + 2, 1);
      if (dv.t !== "dict") return fail();
      let e = dictEnd;
      while (e < n && isWs(cc(e))) e += 1;
      if (!(head.startsWith("stream", e) && !isAlnum(e + 6 < n ? cc(e + 6) : 32))) {
        pos = dictEnd;
        continue;
      }
      let start = e + 6;
      if (raw[start] === 0x0d) {
        start += 1;
        if (raw[start] === 0x0a) start += 1;
      } else if (raw[start] === 0x0a) start += 1;
      else return fail();
      const end = raw.indexOf("endstream", start, "latin1");
      if (end < 0) return fail();
      pos = end + 9;
      streams += 1;
      if (streams > MAX_STREAMS) return fail();

      // H1: lo que hay entre start y end son los datos crudos del flujo; ahí no puede haber otro objeto ni otro flujo.
      OBJ.lastIndex = start;
      const inner = OBJ.exec(head);
      if ((inner !== null && inner.index < end) || strayStream(start, end)) suspect = true;

      const d = dv.d;
      const declared = d["Length"];
      if (declared !== undefined && declared.t === "num") {
        const size = end - start;
        let eol = 0;
        if (size >= 1 && raw[end - 1] === 0x0a) eol = size >= 2 && raw[end - 2] === 0x0d ? 2 : 1;
        else if (size >= 1 && raw[end - 1] === 0x0d) eol = 1;
        if (declared.v !== size && declared.v !== size - eol) suspect = true;
      }
      if (dv.dup || "F" in d || "DP" in d || "FFilter" in d || "FDecodeParms" in d) return fail();
      const f = d["Filter"];
      let filters: string[] = [];
      if (f !== undefined) {
        if (f.t === "name") filters = [f.v];
        else if (f.t === "arr") {
          for (const x of f.a) {
            if (x.t !== "name") return fail();
            filters.push(x.v);
          }
        } else if (f.t !== "null") return fail();
      }
      // Sin compresión su texto ya está en `head`; las imágenes no pueden esconder objetos, salvo que el diccionario sea el de un ObjStm.
      if (filters.length === 0) continue;
      if (filters.every((x) => x === "DCTDecode" || x === "JPXDecode" || x === "CCITTFaxDecode" || x === "JBIG2Decode")) {
        if ("N" in d || "First" in d || "Extends" in d) suspect = true;
        continue;
      }
      if (filters.length !== 1 || filters[0] !== "FlateDecode") return fail();

      let parms: Record<string, V> | null = null;
      let p = d["DecodeParms"];
      if (p !== undefined && p.t === "arr") {
        if (p.a.length !== 1) return fail();
        p = p.a[0]!;
      }
      if (p !== undefined) {
        if (p.t === "dict") parms = p.d;
        else if (p.t !== "null") return fail();
      }
      const budget = Math.min(MAX_ONE, MAX_TOTAL - total);
      if (budget <= 0) return fail();
      const inflated = zlib.inflateSync(raw.subarray(start, end), { maxOutputLength: budget, info: true }) as { buffer: Uint8Array; engine: { bytesWritten: number } };
      const out = Buffer.from(inflated.buffer);
      // H1: tras el final del deflate solo puede haber blancos (el salto de línea previo a endstream); cualquier otra cosa son datos
      // que este recorrido no lee y un lector que localiza los objetos por la xref sí podría leer.
      for (let q = start + inflated.engine.bytesWritten; q < end; q++) {
        if (!isWs(raw[q]!)) {
          suspect = true;
          break;
        }
      }
      total += out.length;
      if (ACTIVE.test(decodeNames(out.toString("latin1")))) return { encrypted, active: true, uninspectable: false };
      const plain = unwind(out, parms);
      if (plain) {
        total += plain.length;
        if (total > MAX_TOTAL) return fail();
        if (ACTIVE.test(decodeNames(plain.toString("latin1")))) return { encrypted, active: true, uninspectable: false };
      }
    }
    return { encrypted, active: false, uninspectable: suspect };
  } catch {
    return fail();
  }
}
