/**
 * Motor común de los lectores de ventas (Amazon y Shopify). Recibe el CSV por flujo, detecta la fuente por sus cabeceras
 * obligatorias, pasa cada fila por el lector de la fuente (que solo conoce su LISTA BLANCA de columnas) y suma el resultado en
 * `SalesAggregate`. La fila se olvida en cuanto se lee: no se guardan nombres, direcciones, correos ni identificadores de
 * pedido, ni se retiene ninguna columna fuera de la lista blanca. Solo servidor.
 */
import { createHash } from "node:crypto";
import { ImportError, streamCsv, type CsvInput, type StreamCsvOptions } from "./stream-csv";
import type { ImportResult, ImportSource, ImportWarning, SalesAggregate, SalesCollectedBy, SalesCustomer, SalesScheme, SkipReason } from "./types";
import { normaliseHeader } from "./values";

/** Importe máximo por fila en céntimos (100 millones de unidades): con 300.000 filas la suma sigue siendo exacta. */
export const MAX_ROW_CENTS = 10_000_000_000;
export const MAX_PERIODS = 36;
export const MAX_GROUPS = 20_000;

/** Aportación de una fila a un agregado. Los importes llevan signo (reembolsos en negativo). */
export interface Contribution {
  period: string;
  arrivalCountry: string;
  departureCountry?: string;
  currency: string;
  scheme?: SalesScheme;
  customer: SalesCustomer;
  collectedBy: SalesCollectedBy;
  netCents: number;
  vatCents?: number;
  /** No suma una fila más a `txCount` (segunda aportación de la misma fila, como el reembolso de un pedido de Shopify). */
  sameRow?: boolean;
}

export type RowOutcome = { skip: SkipReason } | { contributions: Contribution[]; warnings?: ImportWarning[] };

/** Acceso a las celdas de la lista blanca por nombre de campo canónico; lo demás no es alcanzable. */
export interface Columns {
  has(field: string): boolean;
  /** Primer valor no vacío entre los alias del campo, por orden de prioridad; `""` si no hay. */
  get(cells: readonly string[], field: string): string;
}

export type RowMapper = (cells: readonly string[]) => RowOutcome;

export interface SalesImportOptions extends StreamCsvOptions {
  /** Shopify: los precios de la tienda incluyen el IVA (por defecto, no). */
  pricesIncludeVat?: boolean;
}

export interface SourceSpec {
  source: ImportSource;
  parserVersion: string;
  /**
   * Campo canónico -> nombres de cabecera normalizados (minúsculas, guiones bajos), por orden de prioridad.
   * ÚNICA lista blanca de la fuente: una columna que no figure aquí no se lee nunca.
   */
  headerMap: Readonly<Record<string, readonly string[]>>;
  /** Campos que identifican el formato; si falta alguno el archivo es de otra fuente (`unknown_format`). */
  signature: readonly string[];
  /** Campos sin los que no se puede leer (`missing_columns`); incluye la firma. */
  required: readonly string[];
  /** Avisos fijos según las columnas presentes. */
  staticWarnings(cols: Columns): ImportWarning[];
  /** Falla con `missing_columns` si la combinación de opciones y columnas no permite leer. */
  validate?(cols: Columns, opts: SalesImportOptions): string | null;
  makeMapper(cols: Columns, opts: SalesImportOptions): RowMapper;
}

function buildColumns(headers: readonly string[], map: SourceSpec["headerMap"]): Columns {
  const index = new Map<string, number>();
  headers.forEach((h, i) => {
    if (h !== "" && !index.has(h)) index.set(h, i);
  });
  const resolved = new Map<string, number[]>();
  for (const [field, aliases] of Object.entries(map)) {
    const idx = aliases.map((a) => index.get(a)).filter((i): i is number => i !== undefined);
    if (idx.length > 0) resolved.set(field, idx);
  }
  return {
    has: (field) => resolved.has(field),
    get(cells, field) {
      const idx = resolved.get(field);
      if (!idx) return "";
      for (const i of idx) {
        const v = cells[i];
        if (v !== undefined && v.trim() !== "") return v.trim();
      }
      return "";
    },
  };
}

class Aggregator {
  private readonly groups = new Map<string, SalesAggregate>();
  readonly months = new Set<string>();
  readonly currencies = new Set<string>();

  constructor(private readonly source: ImportSource) {}

  add(c: Contribution) {
    const key = [c.period, c.arrivalCountry, c.departureCountry ?? "", c.scheme ?? "", c.customer, c.collectedBy, c.currency].join("|");
    let g = this.groups.get(key);
    if (!g) {
      if (this.groups.size >= MAX_GROUPS) throw new ImportError("too_many_groups");
      g = { period: c.period, arrivalCountry: c.arrivalCountry, source: this.source, customer: c.customer, collectedBy: c.collectedBy, netCents: 0, currency: c.currency, txCount: 0 };
      if (c.departureCountry !== undefined) g.departureCountry = c.departureCountry;
      if (c.scheme !== undefined) g.scheme = c.scheme;
      this.groups.set(key, g);
    }
    g.netCents += c.netCents;
    if (c.vatCents !== undefined) g.vatCents = (g.vatCents ?? 0) + c.vatCents;
    if (!c.sameRow) g.txCount = (g.txCount ?? 0) + 1;
    this.months.add(c.period);
    this.currencies.add(c.currency);
  }

  list(): SalesAggregate[] {
    const key = (a: SalesAggregate) => [a.period, a.arrivalCountry, a.departureCountry ?? "", a.scheme ?? "", a.customer ?? "", a.collectedBy ?? "", a.currency ?? ""].join("|");
    return [...this.groups.values()].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  }
}

/** Lee el archivo con las fuentes candidatas (una sola en los lectores de cada fuente, dos en la detección automática). */
export async function runSalesImport(input: CsvInput, specs: readonly SourceSpec[], opts: SalesImportOptions = {}): Promise<ImportResult> {
  const hash = createHash("sha256");
  let fileBytes = 0;
  const rows = streamCsv(input, {
    ...opts,
    onBytes: (chunk) => {
      hash.update(chunk);
      fileBytes += chunk.length;
      opts.onBytes?.(chunk);
    },
  });
  try {
    const first = await rows.next();
    if (first.done) throw new ImportError("empty_file");
    const headers = first.value.map(normaliseHeader);
    if (headers.every((h) => h === "")) throw new ImportError("header_missing");

    let chosen: { spec: SourceSpec; cols: Columns } | undefined;
    let missing: string[] | undefined;
    for (const spec of specs) {
      const cols = buildColumns(headers, spec.headerMap);
      if (!spec.signature.every((f) => cols.has(f))) continue;
      const lacking = spec.required.filter((f) => !cols.has(f));
      const extra = spec.validate?.(cols, opts);
      if (lacking.length === 0 && !extra) {
        chosen = { spec, cols };
        break;
      }
      // Formato reconocido pero incompleto: se nombran solo columnas propias (primer alias), nunca las del archivo.
      missing = [...lacking.map((f) => spec.headerMap[f][0]), ...(extra ? [extra] : [])];
    }
    if (!chosen) {
      if (missing) throw new ImportError("missing_columns", `Required: ${missing.join(", ")}.`);
      throw new ImportError("unknown_format");
    }

    const { spec, cols } = chosen;
    const mapRow = spec.makeMapper(cols, opts);
    const agg = new Aggregator(spec.source);
    const skipped: Partial<Record<SkipReason, number>> = {};
    const warnings = new Set<ImportWarning>(spec.staticWarnings(cols));
    let rowsRead = 0;
    let rowsUsed = 0;
    for (let r = await rows.next(); !r.done; r = await rows.next()) {
      rowsRead += 1;
      const out = mapRow(r.value);
      if ("skip" in out) {
        skipped[out.skip] = (skipped[out.skip] ?? 0) + 1;
        continue;
      }
      for (const c of out.contributions) agg.add(c);
      for (const w of out.warnings ?? []) warnings.add(w);
      rowsUsed += 1;
    }
    if (rowsUsed === 0) throw new ImportError("no_usable_rows");
    if (agg.months.size > MAX_PERIODS) throw new ImportError("too_many_periods");
    if (agg.currencies.size > 1) warnings.add("multiple_currencies");
    return {
      ok: true,
      source: spec.source,
      parserVersion: spec.parserVersion,
      aggregates: agg.list(),
      periods: [...agg.months].sort(),
      fileBytes,
      fileSha256: hash.digest("hex"),
      rowsRead,
      rowsUsed,
      skipped,
      warnings: [...warnings],
    };
  } catch (e) {
    if (e instanceof ImportError) return { ok: false, code: e.code, message: e.message };
    throw e;
  } finally {
    await rows.return(undefined);
  }
}
