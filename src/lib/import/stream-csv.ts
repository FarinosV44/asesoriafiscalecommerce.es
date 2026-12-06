/**
 * Lector CSV por flujo para las importaciones de ventas de Amazon y Shopify (docs/APP-DESIGN.md §5.1, Fase 2).
 *
 * Portado y ampliado del `parseCsv` de Asesoría Fiscal Digital (`autonomos/src/lib/import/csv-parse.ts`, que no se toca):
 * mismas reglas de comillas dobles escapadas, CRLF/LF/CR, BOM y separador detectado en la cabecera, pero incremental. Lee
 * trozos de bytes, los decodifica y entrega UN registro cada vez como `AsyncGenerator<string[]>`: nada se acumula, así que la
 * memoria queda acotada por el trozo, la celda más larga (`maxCell`) y las columnas (`maxColumns`), no por el archivo.
 *
 * Todo lo que entra se trocea en porciones de 64 KB (`subarray`, sin copiar) ANTES de decodificar o analizar, también cuando
 * llega de una vez (`File.stream()` o `arrayBuffer()` de una petición de 30 MB): así los límites se aplican con la memoria
 * de una porción y no con la del archivo.
 *
 * Los límites son duros: `maxBytes` (30 MB), `maxRows` (300.000 filas de datos), `maxColumns`, `maxCell` y `maxMillis` solo
 * pueden BAJARSE con las opciones (`Math.min`), nunca subirse. Las filas se cuentan y el reloj se mira dentro del propio
 * analizador, y el plazo es real: compite con cada lectura del flujo, de modo que un flujo parado también acaba en `timeout`.
 * `now` y las opciones de límite existen para las pruebas. Al saltar un límite se lanza `ImportError` y se cancela el flujo;
 * sus mensajes son fijos y no contienen ningún fragmento del archivo (nada que una hoja de cálculo evalúe como fórmula).
 *
 * El primer registro es la cabecera. Codificación: UTF-8 (con o sin BOM) o UTF-16 con BOM. Un archivo en Windows-1252 se
 * decodifica sin error (los bytes no UTF-8 pasan a U+FFFD), lo que solo afecta a columnas de texto libre que los lectores
 * nunca leen. Solo servidor; sin dependencias.
 */
import type { ImportErrorCode } from "./types";

export const STREAM_CSV_LIMITS = {
  maxBytes: 30 * 1024 * 1024,
  maxRows: 300_000,
  maxColumns: 150,
  /** Caracteres por celda: una celda mayor es un error, no se recorta en silencio. */
  maxCell: 1000,
  maxMillis: 20_000,
} as const;

/** Tamaño de las porciones en que se trocea todo lo que entra. */
export const STREAM_SLICE_BYTES = 64 * 1024;
/** Longitud máxima de la primera línea mientras se detecta el separador. */
const MAX_HEADER_LINE = 64 * 1024;
/** Cada cuántos registros se mira el reloj. */
const CLOCK_EVERY = 256;

export const IMPORT_ERROR_MESSAGES: Record<ImportErrorCode, string> = {
  file_too_large: "The file is larger than the allowed size. Split it by month.",
  too_many_rows: "The file has more rows than allowed. Split it by month.",
  too_many_columns: "The file has more columns than allowed.",
  cell_too_long: "A cell is longer than allowed: this does not look like a sales export.",
  timeout: "Reading the file took too long. Split it by month.",
  aborted: "The import was cancelled.",
  empty_file: "The file is empty.",
  not_text: "The file does not look like a text CSV.",
  unclosed_quotes: "The file has an unclosed quotation mark.",
  header_missing: "The header row with the column names was not found.",
  unknown_format: "The file is not a recognised Amazon VAT Transactions Report or Shopify orders export.",
  missing_columns: "The file is missing required columns.",
  no_usable_rows: "No usable rows were found in the file.",
  too_many_periods: "The file covers more than 36 months. Split it.",
  too_many_groups: "The file has too many distinct country, month and classification combinations. Split it by month.",
  date_format_ambiguous: "The day and month order of the dates cannot be determined from this file. Export it with ISO dates (YYYY-MM-DD).",
  bad_input: "The input could not be read.",
};

/** Error de importación con código estable y mensaje fijo. `detail` (opcional) solo lleva nombres de columna propios. */
export class ImportError extends Error {
  readonly code: ImportErrorCode;
  constructor(code: ImportErrorCode, detail?: string) {
    super(detail ? `${IMPORT_ERROR_MESSAGES[code]} ${detail}` : IMPORT_ERROR_MESSAGES[code]);
    this.name = "ImportError";
    this.code = code;
  }
}

export type CsvInput = string | Uint8Array | ArrayBuffer | ReadableStream<Uint8Array> | AsyncIterable<Uint8Array>;

export type CsvDelimiter = "," | ";" | "\t";

export interface StreamCsvOptions {
  /** Los cinco límites solo pueden bajar respecto de `STREAM_CSV_LIMITS`. */
  maxBytes?: number;
  /** Filas de datos admitidas (la cabecera no cuenta). */
  maxRows?: number;
  maxColumns?: number;
  maxCell?: number;
  maxMillis?: number;
  /** Reloj en milisegundos; solo para pruebas. */
  now?: () => number;
  /** Separador fijado por quien llama; si no, se detecta en la primera línea. */
  delimiter?: CsvDelimiter;
  /** Recibe cada porción de bytes tal como se lee, en orden (para el sha-256 y el recuento de tamaño). */
  onBytes?: (chunk: Uint8Array) => void;
  /** Cancela la lectura: acaba con `aborted`. */
  signal?: AbortSignal;
}

const noop = () => undefined;

/**
 * Cede el bucle de eventos (una macrotarea): sin esto, un archivo ya en memoria se analizaría de una vez entre dos esperas de
 * microtareas, congelando el proceso (1,4 a 2,7 s con 30 MB, auditoría de D7, M1) e impidiendo que el plazo `maxMillis` venza.
 */
const yieldToEventLoop = (): Promise<void> =>
  new Promise((resolve) => (typeof setImmediate === "function" ? setImmediate(resolve) : setTimeout(resolve, 0)));

/** Origen de porciones con lectura que se puede cancelar. */
interface Source {
  next(): Promise<IteratorResult<Uint8Array>>;
  close(): void;
}

function* sliceBytes(bytes: Uint8Array): Generator<Uint8Array> {
  for (let off = 0; off < bytes.length; off += STREAM_SLICE_BYTES) yield bytes.subarray(off, off + STREAM_SLICE_BYTES);
}

function openSource(input: CsvInput): Source {
  if (typeof input === "string" || input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input instanceof ArrayBuffer ? new Uint8Array(input) : input;
    // Un único bloque ya en memoria: se entrega por porciones, sin copiar.
    const it = sliceBytes(bytes);
    return { next: () => Promise.resolve(it.next()), close: noop };
  }
  if (typeof (input as ReadableStream<Uint8Array>).getReader === "function") {
    const reader = (input as ReadableStream<Uint8Array>).getReader();
    return {
      next: () => reader.read() as Promise<IteratorResult<Uint8Array>>,
      close: () => {
        reader.cancel().catch(noop);
      },
    };
  }
  if (typeof (input as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === "function") {
    const it = (input as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
    return {
      next: () => it.next(),
      close: () => {
        try {
          void Promise.resolve(it.return?.()).catch(noop);
        } catch {
          // Un generador que ya terminó o falla al cerrar no cambia el resultado.
        }
      },
    };
  }
  throw new ImportError("bad_input");
}

/** Espera `p` como mucho `ms` milisegundos y sale antes si se cancela `signal`. El perdedor de la carrera se ignora. */
function raceDeadline<T>(p: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  p.catch(noop);
  if (signal?.aborted) return Promise.reject(new ImportError("aborted"));
  if (ms <= 0) return Promise.reject(new ImportError("timeout"));
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new ImportError("timeout")), ms);
    if (signal) {
      onAbort = () => reject(new ImportError("aborted"));
      signal.addEventListener("abort", onAbort, { once: true });
    }
  });
  guard.catch(noop);
  return Promise.race([p, guard]).finally(() => {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener("abort", onAbort);
  });
}

/**
 * Recorre la primera línea una sola vez (sin volver a empezar con cada porción) con las mismas reglas de comillas que el
 * analizador, y cuenta los separadores fuera de comillas para elegir el del archivo.
 */
class HeaderScanner {
  private pos = 0;
  private inQuotes = false;
  private quoteSeen = false;
  private atCellStart = true;
  private readonly counts: Record<CsvDelimiter, number> = { "\t": 0, ";": 0, ",": 0 };

  /** `true` cuando `head` ya contiene la línea completa. */
  scan(head: string): boolean {
    for (; this.pos < head.length; this.pos += 1) {
      const ch = head[this.pos];
      if (this.quoteSeen) {
        this.quoteSeen = false;
        if (ch === '"') continue;
        this.inQuotes = false;
      }
      if (this.inQuotes) {
        if (ch === '"') this.quoteSeen = true;
      } else if (ch === '"' && this.atCellStart) {
        this.inQuotes = true;
        this.atCellStart = false;
      } else if (ch === "," || ch === ";" || ch === "\t") {
        this.counts[ch] += 1;
        this.atCellStart = true;
      } else if (ch === "\n" || ch === "\r") {
        return true;
      } else {
        this.atCellStart = false;
      }
    }
    return false;
  }

  /** Mayor recuento; en un empate gana el tabulador (Amazon), luego «;» y por último «,». Sin ninguno: «;». */
  delimiter(): CsvDelimiter {
    let best: CsvDelimiter = ";";
    let n = 0;
    for (const d of ["\t", ";", ","] as const) {
      if (this.counts[d] > n) {
        best = d;
        n = this.counts[d];
      }
    }
    return best;
  }
}

interface ParserLimits {
  maxCell: number;
  maxColumns: number;
  /** Filas de datos admitidas; el primer registro (cabecera) no cuenta. */
  maxRows: number;
  /** Se llama cada `CLOCK_EVERY` registros desde dentro de `feed`. */
  tick(): void;
}

class CsvParser {
  private inQuotes = false;
  /** Se vio una comilla dentro de un campo entrecomillado y falta saber si abre un «""» o cierra el campo. */
  private quoteSeen = false;
  private atCellStart = true;
  /** El último carácter fue CR: un LF siguiente es parte del mismo salto. */
  private skipLF = false;
  private cell = "";
  private row: string[] = [];
  private records = 0;

  constructor(
    private readonly delimiter: CsvDelimiter,
    private readonly lim: ParserLimits,
  ) {}

  private endCell() {
    this.row.push(this.cell);
    if (this.row.length > this.lim.maxColumns) throw new ImportError("too_many_columns");
    this.cell = "";
    this.atCellStart = true;
  }

  private endRow(out: string[][]) {
    this.endCell();
    const row = this.row;
    this.row = [];
    // Registro totalmente vacío (línea en blanco): se ignora.
    for (let i = 0; i < row.length; i += 1) {
      if (row[i].trim() !== "") {
        out.push(row);
        this.records += 1;
        if (this.records - 1 > this.lim.maxRows) throw new ImportError("too_many_rows");
        if (this.records % CLOCK_EVERY === 0) this.lim.tick();
        return;
      }
    }
  }

  feed(text: string): string[][] {
    const out: string[][] = [];
    const maxCell = this.lim.maxCell;
    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (this.skipLF) {
        this.skipLF = false;
        if (ch === "\n") continue;
      }
      if (this.quoteSeen) {
        this.quoteSeen = false;
        if (ch === '"') {
          this.cell += '"';
          continue;
        }
        this.inQuotes = false;
      }
      if (this.inQuotes) {
        if (ch === '"') this.quoteSeen = true;
        else this.cell += ch;
      } else if (ch === '"' && this.atCellStart) {
        this.inQuotes = true;
        this.atCellStart = false;
      } else if (ch === this.delimiter) {
        this.endCell();
      } else if (ch === "\r") {
        this.skipLF = true;
        this.endRow(out);
      } else if (ch === "\n") {
        this.endRow(out);
      } else {
        this.cell += ch;
        this.atCellStart = false;
      }
      if (this.cell.length > maxCell) throw new ImportError("cell_too_long");
    }
    return out;
  }

  end(): string[][] {
    const out: string[][] = [];
    if (this.quoteSeen) {
      this.quoteSeen = false;
      this.inQuotes = false;
    }
    if (this.inQuotes) throw new ImportError("unclosed_quotes");
    if (this.cell !== "" || this.row.length > 0) this.endRow(out);
    return out;
  }
}

/** Elige el decodificador por los primeros bytes: UTF-16 con BOM o UTF-8 (que quita su BOM). */
function makeDecoder(first: Uint8Array): TextDecoder {
  if (first.length >= 2 && first[0] === 0xff && first[1] === 0xfe) return new TextDecoder("utf-16le");
  if (first.length >= 2 && first[0] === 0xfe && first[1] === 0xff) return new TextDecoder("utf-16be");
  return new TextDecoder("utf-8");
}

const concat = (a: Uint8Array | undefined, b: Uint8Array): Uint8Array => {
  if (!a) return b;
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
};

/**
 * Entrega los registros del CSV uno a uno; el primero es la cabecera. Lanza `ImportError` al saltar un límite, al vencer el
 * plazo o al cancelarse `signal`. Si quien llama deja de iterar, el flujo de entrada se cancela.
 */
/** Límite efectivo: el del llamante solo si es un número finito y no supera el máximo (NaN, Infinity o texto → máximo). */
function capLimit(v: number | undefined, max: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(v, max) : max;
}

export async function* streamCsv(input: CsvInput, opts: StreamCsvOptions = {}): AsyncGenerator<string[], void, undefined> {
  const L = STREAM_CSV_LIMITS;
  const maxBytes = capLimit(opts.maxBytes, L.maxBytes);
  const maxRows = capLimit(opts.maxRows, L.maxRows);
  const maxColumns = capLimit(opts.maxColumns, L.maxColumns);
  const maxCell = capLimit(opts.maxCell, L.maxCell);
  const maxMillis = capLimit(opts.maxMillis, L.maxMillis);
  const now = opts.now ?? Date.now;
  const started = now();
  const remaining = () => maxMillis - (now() - started);
  const checkClock = () => {
    if (opts.signal?.aborted) throw new ImportError("aborted");
    if (remaining() < 0) throw new ImportError("timeout");
  };
  const lim: ParserLimits = { maxCell, maxColumns, maxRows, tick: checkClock };

  const source = openSource(input);
  let decoder: TextDecoder | undefined;
  let lead: Uint8Array | undefined;
  let parser: CsvParser | undefined;
  let scanner: HeaderScanner | undefined;
  let head = "";
  let bytes = 0;
  let sawText = false;

  /** Procesa texto ya decodificado; hasta que se conoce el separador, acumula solo la primera línea. */
  function* feedText(text: string): Generator<string[]> {
    if (text === "") return;
    if (text.includes("\0")) throw new ImportError("not_text");
    if (text.trim() !== "") sawText = true;
    if (!parser) {
      if (opts.delimiter) {
        parser = new CsvParser(opts.delimiter, lim);
        yield* parser.feed(text);
        return;
      }
      scanner ??= new HeaderScanner();
      head += text;
      if (!scanner.scan(head)) {
        if (head.length > MAX_HEADER_LINE) throw new ImportError("header_missing");
        return;
      }
      parser = new CsvParser(scanner.delimiter(), lim);
      const buffered = head;
      head = "";
      yield* parser.feed(buffered);
      return;
    }
    yield* parser.feed(text);
  }

  function* handle(slice: Uint8Array): Generator<string[]> {
    decoder ??= makeDecoder(slice);
    yield* feedText(decoder.decode(slice, { stream: true }));
  }

  try {
    for (;;) {
      checkClock();
      const r = await raceDeadline(source.next(), remaining(), opts.signal);
      if (r.done) break;
      const chunk = r.value;
      if (!(chunk instanceof Uint8Array)) throw new ImportError("bad_input");
      bytes += chunk.length;
      if (bytes > maxBytes) throw new ImportError("file_too_large");
      checkClock();
      for (const slice of sliceBytes(chunk)) {
        opts.onBytes?.(slice);
        if (!decoder && slice.length + (lead?.length ?? 0) < 2) {
          // Un BOM de UTF-16 partido entre porciones: se espera al segundo byte antes de elegir decodificador.
          lead = concat(lead, slice);
          continue;
        }
        yield* handle(lead ? concat(lead, slice) : slice);
        lead = undefined;
        // Entre porción y porción (64 KB, unos pocos milisegundos de análisis) el bucle de eventos respira y el plazo puede vencer.
        await yieldToEventLoop();
        checkClock();
      }
    }
    if (lead) {
      yield* handle(lead);
      lead = undefined;
    }
    if (decoder) {
      yield* feedText(decoder.decode());
    }
    if (!sawText) throw new ImportError("empty_file");
    if (!parser) {
      // El archivo acabó antes de la primera línea completa.
      parser = new CsvParser(opts.delimiter ?? (scanner ?? new HeaderScanner()).delimiter(), lim);
      yield* parser.feed(head);
      head = "";
    }
    yield* parser.end();
  } finally {
    source.close();
  }
}
