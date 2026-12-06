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
 * desde un hilo, un archivo hostil como mucho agota el plazo (y se rechaza); además lleva un combustible global que acota el trabajo.
 *
 * Qué hace (D8, auditorías de seguridad F1, F4, H1 y H1-bis):
 *  1. ANCLA EN LA XREF (H1-bis). Un lector (pdf.js, Acrobat, MuPDF) no recorre el archivo hacia delante: parte de `startxref`, lee
 *     la cadena de secciones (tablas clásicas, flujos de referencias, /Prev y /XRefStm) y llega a cada objeto por su desplazamiento.
 *     Un recorrido hacia delante puede desincronizarse (comentarios, cadenas, un `endstream` falso) y dejar sin ver un ObjStm que el
 *     lector sí lee. Por eso: `startxref` tiene que estar en el último kilobyte; cada desplazamiento de objeto en uso tiene que
 *     coincidir con una cabecera «N G obj» leída en esa posición; cada objeto comprimido apunta a un flujo de objetos que se ha
 *     leído y que lo contiene; y todos los objetos que la xref señala se leen DESDE su desplazamiento, además del recorrido hacia
 *     delante. Sin xref, rota o que no cuadra: no inspeccionable.
 *  2. Recorrido hacia delante del primer nivel: los comentarios (`%` hasta el fin de línea) NO son cabeceras ni esconden nada. Un
 *     diccionario se lee con anidamiento equilibrado; cada paso avanza. Una palabra `stream` fuera de un objeto es no inspeccionable.
 *  3. Datos de cada flujo acotados por /Length (directo o resuelto por la xref) y comprobados contra `endstream`: tras los datos solo
 *     puede haber blancos. Si no cuadra o no se puede resolver, se busca `endstream` y el archivo queda como no inspeccionable.
 *  4. Nada que un lector lea como un objeto dentro de una cadena (literal o hexadecimal) ni de los datos crudos de un flujo: ni
 *     «N G obj», ni «2 0obj», ni cabeceras separadas por blancos o comentarios (comparador escrito a mano, lineal, sin retroceso).
 *     La palabra `stream` suelta en esos datos NO es motivo de rechazo («waste stream» en el XMP de un PDF/A).
 *  5. Contenido activo: nombres ya decodificados (`/Java#53cript`), en el texto del archivo y en lo que sale de inflar los flujos
 *     (FlateDecode, con su predictor PNG 10-15 o TIFF 2 de 8 bits deshecho). /OpenAction es un destino (lista) o una acción
 *     (diccionario o referencia, resuelta por la xref, también dentro de un flujo de objetos): solo /GoTo es inocua.
 *  6. Filtros: ninguno, de imagen (sin /N, /First ni /Extends, que son de un ObjStm) o exactamente FlateDecode, que el inflado tiene
 *     que consumir entero. Indirecto, desconocido, abreviado, repetido o en cadena: no inspeccionable.
 *  7. Topes: 300 flujos, 6 MB descomprimidos por flujo y 24 MB en total, profundidad 24, 1 M de entradas de xref.
 * El contenido activo, si lo hay, gana siempre sobre «no inspeccionable» en el resultado.
 */
export function scanPdf(input: Uint8Array, zlib: PdfInflater): PdfInfo {
  const MAX_STREAMS = 300;
  const MAX_TOTAL = 24 * 1024 * 1024;
  const MAX_ONE = 6 * 1024 * 1024;
  const MAX_DEPTH = 24;
  const MAX_ROW = 1 << 20;
  const MAX_XREF = 1 << 20;
  const MAX_SECTIONS = 64;
  const MAX_KEPT = 4096;
  const ACTIVE = /\/(JavaScript|JS|AA|Launch|SubmitForm|ImportData|EmbeddedFile|EmbeddedFiles|EF|FileAttachment|XFA|RichMedia|GoToR|GoToE)(?![A-Za-z0-9])/;
  const OPENACTION = /\/OpenAction(?![A-Za-z0-9])/;

  type V =
    | { t: "name"; v: string }
    | { t: "num"; v: number }
    | { t: "null" }
    | { t: "ref"; n: number }
    | { t: "other" }
    | { t: "arr"; a: V[]; trunc: boolean }
    | { t: "dict"; d: Record<string, V>; dup: boolean };
  type Hdr = { num: number; gen: number; start: number; end: number };
  type Ent = { t: number; a: number; b: number };

  const raw = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const head = raw.toString("latin1");
  const n = head.length;
  // Combustible global: todo bucle que avanza por el archivo lo gasta, así que ninguna entrada hostil obliga a más de un número
  // constante de pasadas (cinco o seis veces el tamaño), pase lo que pase con la estructura.
  let fuel = 16 * n + 4_000_000;
  let suspect = false; // algo no cuadra pero se sigue leyendo: el contenido activo, si lo hay, gana
  const FOUND = { found: true };
  const bad = (): never => {
    throw new Error("uninspectable");
  };
  // Clase de cada byte (latin1): 1 espacio, 2 delimitador, 0 regular. Una tabla es bastante más rápida que las comparaciones en cadena.
  const CLS = new Uint8Array(256);
  for (const c of [32, 10, 13, 9, 12, 0]) CLS[c] = 1;
  for (const c of [40, 41, 60, 62, 91, 93, 123, 125, 47, 37]) CLS[c] = 2;
  const isWs = (c: number) => CLS[c] === 1;
  const isDelim = (c: number) => CLS[c] === 2;
  const isDigit = (c: number) => c >= 48 && c <= 57;
  const isAlnum = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  // Solo los nombres con «#» necesitan decodificación: sin «#» en el texto no hay nada que hacer, y con él solo se llama a la función
  // en los nombres que lo llevan (no en cada nombre del archivo).
  const decodeNames = (s: string) =>
    s.indexOf("#") < 0
      ? s
      : s.replace(/\/[^\s/[\]<>(){}%]*#[^\s/[\]<>(){}%]*/g, (name) => name.replace(/#([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))));
  const decodeName = (s: string) => (s.includes("#") ? s.replace(/#([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))) : s);
  const oas: V[] = []; // valores de toda clave /OpenAction leída

  /** Lector de un texto (el archivo o un flujo de objetos descomprimido). Sin expresiones regulares sobre texto sin acotar. */
  const mk = (s: string) => {
    const m = s.length;
    const cc = (i: number) => s.charCodeAt(i);
    let eolFrom = -1;
    let eolAt = -1;
    /** Primer salto de línea desde `i` (o el fin). Un comentario que empieza dentro de otro ya medido reutiliza su final. */
    const lineEnd = (i: number): number => {
      if (eolFrom >= 0 && i >= eolFrom && i <= eolAt) return eolAt;
      let j = i;
      while (j < m) {
        const ch = cc(j);
        if (ch === 10 || ch === 13) break;
        j += 1;
      }
      fuel -= j - i + 1;
      if (fuel < 0) bad();
      eolFrom = i;
      eolAt = j;
      return j;
    };
    /** Salta espacios y comentarios (`%` hasta el fin de línea). */
    const skip = (i0: number, lim: number = m): number => {
      let i = i0;
      while (i < lim) {
        const ch = cc(i);
        if (isWs(ch)) {
          i += 1;
          fuel -= 1;
        } else if (ch === 37) {
          i = Math.min(lineEnd(i), lim);
          fuel -= 1;
        } else break;
      }
      if (fuel < 0) bad();
      return i;
    };
    /** Como `skip`, con un camino rápido para los blancos corrientes (solo cae a `skip` si hay un comentario). */
    const gap = (i0: number): number => {
      let i = i0;
      while (CLS[cc(i)] === 1) i += 1;
      fuel -= i - i0;
      return cc(i) === 37 ? skip(i) : i;
    };
    const regularEnd = (i0: number): number => {
      let j = i0;
      while (j < m && !isWs(cc(j)) && !isDelim(cc(j))) j += 1;
      fuel -= j - i0 + 1;
      if (fuel < 0) bad();
      return j;
    };
    /** Entero sin signo en `i` (tras espacios y comentarios). */
    const int = (i0: number): [number, number] | null => {
      const i = skip(i0);
      let j = i;
      while (j < m && isDigit(cc(j))) j += 1;
      fuel -= j - i + 1;
      if (j === i || j - i > 16) return null;
      return [Number(s.slice(i, j)), j];
    };
    /**
     * Cabecera de objeto en `i0`: número, blancos o comentarios, número, blancos o comentarios, `obj` (también «2 0obj» y las
     * separadas por comentarios). Lineal: cada tramo de blancos se recorre un número constante de veces.
     */
    const header = (i0: number, lim: number): Hdr | null => {
      let j = i0;
      while (j < lim && isDigit(cc(j))) j += 1;
      if (j === i0) return null;
      const k = skip(j, lim);
      if (k === j) return null;
      let q = k;
      while (q < lim && isDigit(cc(q))) q += 1;
      if (q === k) return null;
      const r = skip(q, lim);
      if (r + 3 <= lim && s.startsWith("obj", r) && !isAlnum(r + 3 < m ? cc(r + 3) : 32)) {
        return { num: Number(s.slice(i0, j)), gen: Number(s.slice(k, q)), start: i0, end: r + 3 };
      }
      return null;
    };
    /** ¿Hay algo que un lector leería como cabecera de objeto entre `a` y `b`? */
    const hasHeader = (a: number, b: number): boolean => {
      const stop = s.lastIndexOf("obj", b - 3);
      if (stop < a) return false;
      for (let i = a; i <= stop; i++) {
        fuel -= 1;
        const ch = cc(i);
        if (isDigit(ch) && (i === a || !isDigit(cc(i - 1)))) {
          if (header(i, b)) return true;
        }
      }
      if (fuel < 0) bad();
      return false;
    };
    /** 0: no es un número; 1: entero sin signo; 2: otro número (con signo o con punto). */
    const numKind = (a: number, b: number): number => {
      let i = a;
      let kind = 1;
      if (cc(i) === 43 || cc(i) === 45) {
        kind = 2;
        i += 1;
      }
      let digits = 0;
      for (; i < b; i++) {
        const ch = cc(i);
        if (ch >= 48 && ch <= 57) digits += 1;
        else if (ch === 46 && kind !== 3) kind = 3;
        else return 0;
      }
      return digits > 0 ? (kind === 1 ? 1 : 2) : 0;
    };

    const value = (i0: number, depth: number): [V, number] => {
      if (depth > MAX_DEPTH) return bad();
      const i = skip(i0);
      if (i >= m) return bad();
      const c = cc(i);
      if (c === 47) {
        const j = regularEnd(i + 1);
        return [{ t: "name", v: decodeName(s.slice(i + 1, j)) }, j];
      }
      if (c === 60) {
        if (cc(i + 1) === 60) return dict(i + 2, depth + 1);
        const j = s.indexOf(">", i + 1);
        if (j < 0) return bad();
        fuel -= j - i;
        if (hasHeader(i + 1, j)) suspect = true;
        return [{ t: "other" }, j + 1];
      }
      if (c === 40) {
        let level = 1;
        let j = i + 1;
        while (j < m) {
          const ch = cc(j);
          fuel -= 1;
          if (ch === 92) j += 2;
          else {
            if (ch === 40) level += 1;
            else if (ch === 41) {
              level -= 1;
              if (level === 0) {
                if (fuel < 0) bad();
                if (hasHeader(i + 1, j)) suspect = true;
                return [{ t: "other" }, j + 1];
              }
            }
            j += 1;
          }
        }
        return bad();
      }
      if (c === 91) {
        // Solo se guardan los primeros elementos (lo que se consulta: /W, /Index, /Filter son cortos); el resto se lee igual.
        const a: V[] = [];
        let trunc = false;
        let j = i + 1;
        for (;;) {
          j = skip(j);
          if (j >= m) return bad();
          if (cc(j) === 93) return [{ t: "arr", a, trunc }, j + 1];
          if (a.length >= MAX_KEPT && CLS[cc(j)] === 0) {
            // Elemento que ya no se guarda y es un token corriente (número, `R`, `true`…): se salta sin construir nada.
            trunc = true;
            j = regularEnd(j);
            continue;
          }
          const [v, next] = value(j, depth + 1);
          if (a.length < MAX_KEPT) a.push(v);
          else trunc = true;
          j = next;
        }
      }
      if (c === 62 || c === 41 || c === 93 || c === 123 || c === 125) return bad();
      const j = regularEnd(i);
      const kind = numKind(i, j);
      if (kind > 0) {
        if (kind === 1 && j - i <= 10) {
          // ¿«N G R»? El segundo número, uno o más blancos o comentarios, y la R.
          const a = gap(j);
          if (a > j) {
            let b = a;
            while (b < m && isDigit(cc(b))) b += 1;
            if (b > a && b - a <= 5) {
              const e = gap(b);
              if (cc(e) === 82 && !isAlnum(e + 1 < m ? cc(e + 1) : 32)) return [{ t: "ref", n: Number(s.slice(i, j)) }, e + 1];
            }
          }
        }
        if (kind === 1 && j - i <= 15) {
          let v = 0;
          for (let q = i; q < j; q++) v = v * 10 + (cc(q) - 48);
          return [{ t: "num", v }, j];
        }
        return [{ t: "num", v: parseFloat(s.slice(i, j)) }, j];
      }
      const tok = s.slice(i, j);
      return [tok === "null" ? { t: "null" } : { t: "other" }, j];
    };

    const dict = (i0: number, depth: number): [V, number] => {
      const d: Record<string, V> = Object.create(null);
      let dup = false;
      let j = i0;
      for (;;) {
        j = skip(j);
        if (j >= m) return bad();
        const c = cc(j);
        if (c === 62) return cc(j + 1) === 62 ? [{ t: "dict", d, dup }, j + 2] : bad();
        if (c !== 47) return bad();
        const k = regularEnd(j + 1);
        const key = decodeName(s.slice(j + 1, k));
        const [v, next] = value(k, depth);
        if (key in d) dup = true;
        d[key] = v;
        if (key === "OpenAction") oas.push(v);
        j = next;
      }
    };
    return { cc, skip, regularEnd, int, header, hasHeader, value, dict };
  };
  const P = mk(head);
  const cc = P.cc;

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

  /** Filtros del diccionario de un flujo (sin claves abreviadas ni repetidas). */
  const filtersOf = (d: Record<string, V>, dup: boolean): string[] => {
    if (dup || "F" in d || "DP" in d || "FFilter" in d || "FDecodeParms" in d) return bad();
    const f = d["Filter"];
    const filters: string[] = [];
    if (f !== undefined) {
      if (f.t === "name") filters.push(f.v);
      else if (f.t === "arr") {
        if (f.trunc) return bad();
        for (const x of f.a) {
          if (x.t !== "name") return bad();
          filters.push(x.v);
        }
      } else if (f.t !== "null") return bad();
    }
    return filters;
  };
  const parmsOf = (d: Record<string, V>): Record<string, V> | null => {
    let p = d["DecodeParms"];
    if (p !== undefined && p.t === "arr") {
      if (p.trunc || p.a.length !== 1) return bad();
      p = p.a[0]!;
    }
    if (p === undefined || p.t === "null") return null;
    return p.t === "dict" ? p.d : bad();
  };
  /** Tras `stream`: posición del primer byte de datos (CRLF o LF obligatorios). */
  const dataStart = (kw: number): number => {
    let start = kw + 6;
    if (raw[start] === 0x0d) {
      start += 1;
      if (raw[start] === 0x0a) start += 1;
    } else if (raw[start] === 0x0a) start += 1;
    else return bad();
    return start;
  };
  const wsEnd = (i0: number): number => {
    let i = i0;
    while (i < n && isWs(cc(i))) i += 1;
    fuel -= i - i0 + 1;
    if (fuel < 0) bad();
    return i;
  };
  const inflate = (data: Buffer, budget: number): { out: Buffer; used: number } => {
    const r = zlib.inflateSync(data, { maxOutputLength: budget, info: true }) as { buffer: Uint8Array; engine?: { bytesWritten?: unknown } };
    const used = r && r.engine ? r.engine.bytesWritten : undefined;
    // Si el motor no dice cuánto consumió no se puede saber qué queda tras el deflate: falla cerrado.
    if (typeof used !== "number" || !Number.isFinite(used) || used < 0 || used > data.length) return bad();
    return { out: Buffer.from(r.buffer), used };
  };
  let total = 0;

  // ── La xref: de `startxref` por la cadena de secciones (tablas, flujos de referencias, /Prev y /XRefStm) ─────────────────
  const xref = new Map<number, Ent>();
  const setEnt = (k: number, e: Ent) => {
    if (xref.has(k)) return;
    if (xref.size >= MAX_XREF) bad();
    xref.set(k, e);
  };
  const be = (b: Buffer, at: number, w: number): number => {
    let v = 0;
    for (let i = 0; i < w; i++) v = v * 256 + b[at + i]!;
    return v;
  };
  const optInt = (v: V | undefined): number | undefined => {
    if (v === undefined) return undefined;
    return v.t === "num" && Number.isInteger(v.v) && v.v >= 0 && v.v < n ? v.v : bad();
  };
  const section = (at: number): { prev?: number; stm?: number } => {
    let p = P.skip(at);
    if (p >= n) return bad();
    if (head.startsWith("xref", p) && !isAlnum(cc(p + 4))) {
      p += 4;
      for (;;) {
        p = P.skip(p);
        if (head.startsWith("trailer", p)) break;
        const f = P.int(p);
        if (!f) return bad();
        const c = P.int(f[1]);
        if (!c || c[0] > MAX_XREF) return bad();
        let q = c[1];
        for (let i = 0; i < c[0]; i++) {
          const o = P.int(q);
          if (!o) return bad();
          const g = P.int(o[1]);
          if (!g) return bad();
          q = P.skip(g[1]);
          const ty = cc(q);
          if (ty !== 110 && ty !== 102) return bad();
          if (isAlnum(q + 1 < n ? cc(q + 1) : 32)) return bad();
          q += 1;
          if (ty === 110) {
            if (o[0] === 0 || o[0] >= n) return bad();
            setEnt(f[0] + i, { t: 1, a: o[0], b: g[0] });
          } else setEnt(f[0] + i, { t: 0, a: 0, b: g[0] });
        }
        p = q;
      }
      p = P.skip(p + 7);
      if (!(cc(p) === 60 && cc(p + 1) === 60)) return bad();
      const [tv] = P.value(p, 0);
      if (tv.t !== "dict") return bad();
      return { prev: optInt(tv.d["Prev"]), stm: optInt(tv.d["XRefStm"]) };
    }
    const h = P.header(p, n);
    if (!h) return bad();
    const k = P.skip(h.end);
    if (!(cc(k) === 60 && cc(k + 1) === 60)) return bad();
    const [dv, dictEnd] = P.dict(k + 2, 1);
    if (dv.t !== "dict") return bad();
    const d = dv.d;
    const ty = d["Type"];
    if (!ty || ty.t !== "name" || ty.v !== "XRef") return bad();
    const kw = P.skip(dictEnd);
    if (!head.startsWith("stream", kw)) return bad();
    const start = dataStart(kw);
    const len = d["Length"];
    if (!len || len.t !== "num" || !Number.isInteger(len.v) || len.v < 0 || start + len.v > n) return bad();
    const data = raw.subarray(start, start + len.v);
    const filters = filtersOf(d, dv.dup);
    let rows: Buffer;
    if (filters.length === 0) rows = Buffer.from(data);
    else if (filters.length === 1 && filters[0] === "FlateDecode") {
      const r = inflate(data, Math.min(MAX_ONE, MAX_TOTAL - total));
      total += r.out.length;
      rows = unwind(r.out, parmsOf(d)) ?? r.out;
    } else return bad();
    const w = d["W"];
    if (!w || w.t !== "arr" || w.trunc || w.a.length !== 3) return bad();
    const ws = w.a.map((x) => (x.t === "num" && Number.isInteger(x.v) && x.v >= 0 && x.v <= 6 ? x.v : bad()));
    const rowLen = ws[0]! + ws[1]! + ws[2]!;
    if (rowLen === 0) return bad();
    const size = num(d, "Size", -1);
    if (size < 0 || size > MAX_XREF) return bad();
    const idx = d["Index"];
    const ranges: number[] = [];
    if (idx === undefined) ranges.push(0, size);
    else if (idx.t === "arr" && !idx.trunc && idx.a.length % 2 === 0) {
      for (const x of idx.a) ranges.push(x.t === "num" && Number.isInteger(x.v) && x.v >= 0 && x.v <= MAX_XREF * 8 ? x.v : bad());
    } else return bad();
    let p2 = 0;
    for (let r = 0; r < ranges.length; r += 2) {
      for (let i = 0; i < ranges[r + 1]!; i++) {
        if (p2 + rowLen > rows.length) return bad();
        const t = ws[0] === 0 ? 1 : be(rows, p2, ws[0]!);
        const a = be(rows, p2 + ws[0]!, ws[1]!);
        const b = be(rows, p2 + ws[0]! + ws[1]!, ws[2]!);
        p2 += rowLen;
        if (t === 0) setEnt(ranges[r]! + i, { t: 0, a: 0, b });
        else if (t === 1) {
          if (a === 0 || a >= n) return bad();
          setEnt(ranges[r]! + i, { t: 1, a, b });
        } else if (t === 2) setEnt(ranges[r]! + i, { t: 2, a, b });
      }
    }
    return { prev: optInt(d["Prev"]) };
  };
  const readXref = () => {
    const sx = head.lastIndexOf("startxref");
    // Los lectores buscan `startxref` en el último kilobyte; si no está ahí reconstruyen la xref a su manera y ven otra cosa.
    if (sx < 0 || sx < n - 1024) bad();
    const o = P.int(sx + 9);
    if (!o || o[0] >= n) return bad();
    const seen = new Set<number>();
    let at: number | undefined = o[0];
    while (at !== undefined) {
      if (seen.has(at) || seen.size >= MAX_SECTIONS) bad();
      seen.add(at);
      const r = section(at);
      if (r.stm !== undefined) {
        if (seen.has(r.stm)) bad();
        seen.add(r.stm);
        section(r.stm);
      }
      at = r.prev;
    }
  };

  // ── Objetos ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  const anchor = new Map<number, number>(); // número de objeto en uso -> inicio de su cabecera
  const anchorStarts = new Set<number>();
  const stmTargets = new Set<number>(); // inicios de cabecera de los flujos que contienen objetos comprimidos
  const done = new Set<number>();
  const stmInfo = new Map<number, { nums: number[]; offs: number[]; first: number; Q: ReturnType<typeof mk> }>();
  let streams = 0;

  /** /Length indirecto: un objeto entero en la xref («N G obj», número, `endobj`). -1 si no se puede resolver. */
  const lengthOf = (v: V | undefined): number => {
    if (v === undefined) return -1;
    if (v.t === "num") return Number.isInteger(v.v) && v.v >= 0 ? v.v : -1;
    if (v.t !== "ref") return -1;
    const at = anchor.get(v.n);
    if (at === undefined) return -1;
    const h = P.header(at, n);
    if (!h) return -1;
    const x = P.int(h.end);
    if (!x) return -1;
    const e = P.skip(x[1]);
    return head.startsWith("endobj", e) ? x[0] : -1;
  };

  const registerObjStm = (key: number, d: Record<string, V>, text: string) => {
    const N = num(d, "N", -1);
    const first = num(d, "First", -1);
    if (N < 0 || first < 0 || first > text.length || N > MAX_XREF) bad();
    const Q = mk(text);
    const nums: number[] = [];
    const offs: number[] = [];
    let p = 0;
    for (let i = 0; i < N; i++) {
      const a = Q.int(p);
      if (!a) return bad();
      const b = Q.int(a[1]);
      if (!b || b[0] > text.length - first) return bad();
      nums.push(a[0]);
      offs.push(b[0]);
      p = b[1];
    }
    if (Q.skip(p) > first) bad();
    // Las claves /OpenAction de los objetos comprimidos se leen con el mismo lector (su valor decide si es un destino o una acción).
    if (OPENACTION.test(decodeNames(text))) for (let i = 0; i < N; i++) Q.value(first + offs[i]!, 1);
    stmInfo.set(key, { nums, offs, first, Q });
  };

  const object = (h: Hdr): number => {
    if (anchorStarts.has(h.start)) done.add(h.start);
    const k = P.skip(h.end);
    if (k >= n) return n;
    if (!(cc(k) === 60 && cc(k + 1) === 60)) return P.value(k, 1)[1];
    const [dv, dictEnd] = P.dict(k + 2, 1);
    if (dv.t !== "dict") return bad();
    const e = P.skip(dictEnd);
    if (!(head.startsWith("stream", e) && !isAlnum(e + 6 < n ? cc(e + 6) : 32))) return dictEnd;
    const start = dataStart(e);
    streams += 1;
    if (streams > MAX_STREAMS) bad();
    const d = dv.d;

    // Datos del flujo acotados por /Length (directo o resuelto por la xref) y comprobados contra `endstream`: así lo lee un lector.
    // Lo que sobra hasta `endstream` solo puede ser blanco; si no cuadra, se busca `endstream` y el archivo queda como sospechoso.
    let end = -1;
    let after = -1;
    const L = lengthOf(d["Length"]);
    if (L >= 0 && start + L <= n) {
      const q = wsEnd(start + L);
      if (head.startsWith("endstream", q)) {
        end = start + L;
        after = q + 9;
      }
    }
    if (end < 0) {
      suspect = true;
      const f = raw.indexOf("endstream", start, "latin1");
      if (f < 0) return bad();
      end = f;
      after = f + 9;
    }
    // Nada que un lector pueda leer como un objeto dentro de los datos crudos (la palabra `stream` suelta ya no importa).
    if (P.hasHeader(start, end)) suspect = true;

    const ty = d["Type"];
    const asStm = (ty !== undefined && ty.t === "name" && ty.v === "ObjStm") || stmTargets.has(h.start);
    const filters = filtersOf(d, dv.dup);
    if (filters.length === 0) {
      if (asStm) registerObjStm(h.start, d, head.slice(start, end));
      return after;
    }
    if (filters.every((x) => x === "DCTDecode" || x === "JPXDecode" || x === "CCITTFaxDecode" || x === "JBIG2Decode")) {
      if (asStm || "N" in d || "First" in d || "Extends" in d) suspect = true;
      return after;
    }
    if (filters.length !== 1 || filters[0] !== "FlateDecode") return bad();
    const parms = parmsOf(d);
    const budget = Math.min(MAX_ONE, MAX_TOTAL - total);
    if (budget <= 0) return bad();
    const { out, used } = inflate(raw.subarray(start, end), budget);
    // Tras el final del deflate solo puede haber blancos; cualquier otra cosa son datos que otro lector podría leer.
    for (let q = start + used; q < end; q++) {
      if (!isWs(raw[q]!)) {
        suspect = true;
        break;
      }
    }
    total += out.length;
    if (ACTIVE.test(decodeNames(out.toString("latin1")))) throw FOUND;
    const plain = unwind(out, parms);
    if (plain) {
      total += plain.length;
      if (total > MAX_TOTAL) bad();
      if (ACTIVE.test(decodeNames(plain.toString("latin1")))) throw FOUND;
    }
    if (asStm) registerObjStm(h.start, d, (plain ?? out).toString("latin1"));
    return after;
  };

  /** Resuelve una referencia por la xref (objeto suelto o comprimido). */
  const resolveRef = (r: number): V | null => {
    const e = xref.get(r);
    if (!e) return null;
    if (e.t === 1) {
      const at = anchor.get(r);
      const h = at === undefined ? null : P.header(at, n);
      return h ? P.value(P.skip(h.end), 1)[0] : null;
    }
    if (e.t === 2) {
      const sa = anchor.get(e.a);
      const st = sa === undefined ? undefined : stmInfo.get(sa);
      if (!st || st.nums[e.b] !== r) return null;
      return st.Q.value(st.first + st.offs[e.b]!, 1)[0];
    }
    return null;
  };
  /** /OpenAction: una lista es un destino; un diccionario o una referencia a uno es una acción (solo /GoTo es inocua). */
  const judge = (v: V, depth: number): void => {
    if (depth > 6) {
      suspect = true;
      return;
    }
    if (v.t === "arr" || v.t === "null") return;
    if (v.t === "dict") {
      const s = v.d["S"];
      if (s && s.t === "name" && s.v === "GoTo") return;
      throw FOUND;
    }
    if (v.t === "ref") {
      const r = resolveRef(v.n);
      if (r === null) suspect = true;
      else judge(r, depth + 1);
      return;
    }
    suspect = true;
  };

  const encrypted = /\/Encrypt(?![A-Za-z0-9])/.test(decodeNames(head));
  const fail = (): PdfInfo => ({ encrypted, active: false, uninspectable: true });
  try {
    if (ACTIVE.test(decodeNames(head))) return { encrypted, active: true, uninspectable: false };
    readXref();
    for (const [k, e] of xref) {
      if (e.t !== 1) continue;
      const at = P.skip(e.a);
      const h = P.header(at, n);
      if (!h || h.num !== k || h.gen !== e.b) bad();
      anchor.set(k, at);
      anchorStarts.add(at);
    }
    for (const e of xref.values()) {
      if (e.t !== 2) continue;
      const sa = anchor.get(e.a);
      if (sa === undefined) bad();
      stmTargets.add(sa!);
    }

    // Recorrido hacia delante del primer nivel: los comentarios no son cabeceras; cada paso avanza.
    let pos = 0;
    while (pos < n) {
      pos = P.skip(pos);
      if (pos >= n) break;
      const ch = cc(pos);
      if (isDigit(ch)) {
        const h = P.header(pos, n);
        pos = h ? object(h) : P.regularEnd(pos);
      } else if ((ch === 60 && cc(pos + 1) === 60) || ch === 40) pos = P.value(pos, 0)[1];
      else if (ch === 47) pos = P.regularEnd(pos + 1);
      else if (isDelim(ch)) pos += 1;
      else {
        const e = P.regularEnd(pos);
        if (e === pos + 6 && head.startsWith("stream", pos)) bad(); // un flujo fuera de un objeto
        pos = e;
      }
    }
    // Los objetos que la xref señala y el recorrido no vio (cadenas, datos de otro flujo…) se leen desde su desplazamiento.
    for (const at of anchorStarts) {
      if (done.has(at)) continue;
      const h = P.header(at, n);
      if (!h) bad();
      object(h!);
    }
    // Todo objeto comprimido apunta a un flujo de objetos que se ha leído y que lo contiene.
    for (const [k, e] of xref) {
      if (e.t !== 2) continue;
      const st = stmInfo.get(anchor.get(e.a)!);
      if (!st || st.nums[e.b] !== k) bad();
    }
    for (const v of oas) judge(v, 0);
    return { encrypted, active: false, uninspectable: suspect };
  } catch (e) {
    if (e === FOUND) return { encrypted, active: true, uninspectable: false };
    return fail();
  }
}
