/**
 * Lector CSV por flujo para las importaciones de ventas de Amazon y Shopify (docs/APP-DESIGN.md §5.1, Fase 2).
 *
 * Portado y ampliado del `parseCsv` de Asesoría Fiscal Digital (`autonomos/src/lib/import/csv-parse.ts`, que no se toca):
 * mismas reglas de comillas dobles escapadas, CRLF/LF/CR, BOM y separador detectado en la cabecera, pero incremental. Lee
 * trozos de bytes, los decodifica y entrega UN registro cada vez como `AsyncGenerator<string[]>`: nada se acumula, así que la
 * memoria queda acotada por el trozo, la celda más larga (`maxCell`) y las columnas (`maxColumns`), no por el archivo.
 *
 * Los límites se aplican MIENTRAS se lee: tamaño (30 MB), filas de datos (300.000), columnas, celda y tiempo (reloj
 * inyectable). Al saltar un límite se lanza `ImportError` sin leer más del flujo. Los mensajes de `ImportError` son fijos y no
 * contienen ningún fragmento del archivo (nada que una hoja de cálculo pueda evaluar como fórmula).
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
  empty_file: "The file is empty.",
  not_text: "The file does not look like a text CSV.",
  unclosed_quotes: "The file has an unclosed quotation mark.",
  header_missing: "The header row with the column names was not found.",
  unknown_format: "The file is not a recognised Amazon VAT Transactions Report or Shopify orders export.",
  missing_columns: "The file is missing required columns.",
  no_usable_rows: "No usable rows were found in the file.",
  too_many_periods: "The file covers more than 36 months. Split it.",
  too_many_groups: "The file has too many distinct country, month and currency combinations.",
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
  maxBytes?: number;
  /** Filas de datos admitidas (la cabecera no cuenta). */
  maxRows?: number;
  maxColumns?: number;
  maxCell?: number;
  maxMillis?: number;
  /** Reloj en milisegundos; inyectable en pruebas. */
  now?: () => number;
  /** Separador fijado por quien llama; si no, se detecta en la primera línea. */
  delimiter?: CsvDelimiter;
  /** Recibe cada trozo de bytes tal como llega (para el sha-256 y el recuento de tamaño). */
  onBytes?: (chunk: Uint8Array) => void;
}

async function* toChunks(input: CsvInput): AsyncGenerator<Uint8Array> {
  if (typeof input === "string") {
    yield new TextEncoder().encode(input);
  } else if (input instanceof Uint8Array) {
    yield input;
  } else if (input instanceof ArrayBuffer) {
    yield new Uint8Array(input);
  } else if (typeof (input as ReadableStream<Uint8Array>).getReader === "function") {
    const reader = (input as ReadableStream<Uint8Array>).getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  } else if (typeof (input as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === "function") {
    yield* input as AsyncIterable<Uint8Array>;
  } else {
    throw new ImportError("bad_input");
  }
}

/** Separador más probable según la primera línea (fuera de comillas). Empate o ninguno: «;» (Excel en español). */
function detectDelimiter(head: string): CsvDelimiter {
  const counts: Record<CsvDelimiter, number> = { ",": 0, ";": 0, "\t": 0 };
  let inQuotes = false;
  for (const ch of head) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === "\n" || ch === "\r") break;
      if (ch === "," || ch === ";" || ch === "\t") counts[ch] += 1;
    }
  }
  const best = (Object.entries(counts) as Array<[CsvDelimiter, number]>).sort((a, b) => b[1] - a[1])[0];
  return best[1] === 0 ? ";" : best[0];
}

/** ¿Hay ya una línea completa (salto fuera de comillas) en `head`? */
function hasFullLine(head: string): boolean {
  let inQuotes = false;
  for (let i = 0; i < head.length; i += 1) {
    const ch = head[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) return true;
  }
  return false;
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

  constructor(
    private readonly delimiter: CsvDelimiter,
    private readonly maxCell: number,
    private readonly maxColumns: number,
  ) {}

  private endCell() {
    this.row.push(this.cell);
    if (this.row.length > this.maxColumns) throw new ImportError("too_many_columns");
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
        return;
      }
    }
  }

  feed(text: string): string[][] {
    const out: string[][] = [];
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
      if (this.cell.length > this.maxCell) throw new ImportError("cell_too_long");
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

/**
 * Entrega los registros del CSV uno a uno; el primero es la cabecera. Lanza `ImportError` al saltar un límite.
 * Si quien llama deja de iterar, el flujo de entrada se cancela.
 */
export async function* streamCsv(input: CsvInput, opts: StreamCsvOptions = {}): AsyncGenerator<string[], void, undefined> {
  const maxBytes = opts.maxBytes ?? STREAM_CSV_LIMITS.maxBytes;
  const maxRows = opts.maxRows ?? STREAM_CSV_LIMITS.maxRows;
  const maxColumns = opts.maxColumns ?? STREAM_CSV_LIMITS.maxColumns;
  const maxCell = opts.maxCell ?? STREAM_CSV_LIMITS.maxCell;
  const maxMillis = opts.maxMillis ?? STREAM_CSV_LIMITS.maxMillis;
  const now = opts.now ?? Date.now;
  const started = now();

  let decoder: TextDecoder | undefined;
  let parser: CsvParser | undefined;
  let head = "";
  let bytes = 0;
  let sawText = false;
  let records = 0; // incluida la cabecera

  const checkClock = () => {
    if (now() - started > maxMillis) throw new ImportError("timeout");
  };

  function* emit(batch: string[][]): Generator<string[]> {
    for (const rec of batch) {
      records += 1;
      if (records - 1 > maxRows) throw new ImportError("too_many_rows");
      if (records % CLOCK_EVERY === 0) checkClock();
      yield rec;
    }
  }

  const start = (text: string) => {
    parser = new CsvParser(opts.delimiter ?? detectDelimiter(text), maxCell, maxColumns);
  };

  for await (const chunk of toChunks(input)) {
    if (!(chunk instanceof Uint8Array)) throw new ImportError("bad_input");
    bytes += chunk.length;
    if (bytes > maxBytes) throw new ImportError("file_too_large");
    if (chunk.length === 0) continue;
    checkClock();
    opts.onBytes?.(chunk);
    decoder ??= makeDecoder(chunk);
    const text = decoder.decode(chunk, { stream: true });
    if (text.includes("\0")) throw new ImportError("not_text");
    if (text.trim() !== "") sawText = true;
    if (!parser) {
      head += text;
      if (!opts.delimiter && !hasFullLine(head)) {
        if (head.length > MAX_HEADER_LINE) throw new ImportError("header_missing");
        continue;
      }
      start(head);
      const buffered = head;
      head = "";
      yield* emit(parser!.feed(buffered));
    } else {
      yield* emit(parser.feed(text));
    }
  }
  if (decoder) {
    const tail = decoder.decode();
    if (tail.includes("\0")) throw new ImportError("not_text");
    if (tail !== "") {
      sawText = true;
      if (!parser) head += tail;
      else yield* emit(parser.feed(tail));
    }
  }
  if (!sawText) throw new ImportError("empty_file");
  if (!parser) {
    start(head);
    yield* emit(parser!.feed(head));
  }
  yield* emit(parser!.end());
}
