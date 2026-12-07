/**
 * Motor común de los lectores de ventas (Amazon y Shopify). Recibe el CSV por flujo, detecta la fuente por sus cabeceras
 * obligatorias, pasa cada fila por el lector de la fuente (que solo conoce su LISTA BLANCA de columnas) y suma el resultado en
 * `SalesAggregate`. La fila se olvida en cuanto se lee: no se guardan nombres, direcciones, correos ni identificadores de
 * pedido, ni se retiene ninguna columna fuera de la lista blanca. Solo servidor.
 *
 * Fechas: las que no son ISO (`dd-mm-aaaa` frente a `mm-dd-aaaa`) no se pueden interpretar fila a fila. Se suman por fecha
 * exacta y el orden se decide al terminar el archivo entero: si algún primer número pasa de 12 es día primero; si lo pasa algún
 * segundo, mes primero; si hay las dos cosas o ninguna y hay fechas con los dos números distintos, el archivo se rechaza con
 * `date_format_ambiguous`. Las fechas ISO no tienen ambigüedad.
 */
import { createHash } from "node:crypto";
import { ImportError, streamCsv, type CsvInput, type StreamCsvOptions } from "./stream-csv";
import type { ImportResult, ImportSource, ImportWarning, SalesAggregate, SalesCollectedBy, SalesCustomer, SalesScheme, SkipReason } from "./types";
import { daysInPeriod, normaliseHeader, resolveDate, type DateOrder, type DateParts } from "./values";

/** Importe máximo por fila en céntimos (100 millones de unidades): con 300.000 filas la suma sigue siendo exacta. */
export const MAX_ROW_CENTS = 10_000_000_000;
/**
 * Topes de `sales_import_commit` (supabase/migrations/20261203230000_app_domain.sql): como mucho 36 periodos distintos y 2.000
 * filas por llamada. Una prueba compara estas constantes con el texto de la migración.
 */
export const MAX_PERIODS = 36;
export const MAX_GROUPS = 2000;
/** Fechas distintas posibles en 36 meses; más que eso ya no cabe en `MAX_PERIODS`. */
const MAX_DATES = 36 * 31;
/** Grupos por fecha exacta que se admiten mientras se lee (antes de fundirlos por mes). */
const MAX_RAW_GROUPS = 100_000;

/** Aportación de una fila a un agregado. Los importes llevan signo (reembolsos en negativo). */
export interface Contribution {
  date: DateParts;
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
  /**
   * La fila trae solo el mes (CSV genérico: `2026-03`), no un día: el mes cuenta como completo y no genera aviso de mes parcial.
   * La fecha va como `{ iso: true, year, a: mes, b: 1 }`.
   */
  wholePeriod?: boolean;
}

export type RowOutcome = { skip: SkipReason } | { contributions: Contribution[]; warnings?: ImportWarning[] };

/** Acceso a las celdas de la lista blanca por nombre de campo canónico; lo demás no es alcanzable. */
export interface Columns {
  has(field: string): boolean;
  /** Primer valor no vacío entre los alias del campo, por orden de prioridad; `""` si no hay. */
  get(cells: readonly string[], field: string): string;
}

export type RowMapper = (cells: readonly string[]) => RowOutcome;

/** Opciones públicas. Los límites y el reloj no se pueden pasar por aquí: ver el tercer parámetro de los lectores. */
export interface SalesImportOptions {
  /** Shopify: los precios de la tienda incluyen el IVA (por defecto, no). */
  pricesIncludeVat?: boolean;
  /** Cancela la lectura (acaba con `aborted`). */
  signal?: AbortSignal;
  /** CSV genérico: país de establecimiento de la empresa (ISO-2). Las filas con ese destino se descartan (`own_country`). */
  ownCountry?: string;
}

/**
 * SOLO PARA PRUEBAS: límites más bajos que los duros, reloj y separador. Los límites nunca suben por encima de
 * `STREAM_CSV_LIMITS`, así que aun llegando a producción no abren nada.
 */
export type ImportTestHooks = Omit<StreamCsvOptions, "signal">;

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

interface RawGroup {
  date: DateParts;
  arrivalCountry: string;
  departureCountry?: string;
  scheme?: SalesScheme;
  customer: SalesCustomer;
  collectedBy: SalesCollectedBy;
  currency: string;
  netCents: number;
  vatCents?: number;
  txCount: number;
  whole: boolean;
}

interface Finished {
  aggregates: SalesAggregate[];
  periods: string[];
  partialPeriods: string[];
  /** Filas cuya fecha no existe con el orden elegido (p. ej. 31-02): se descuentan como `bad_date`. */
  droppedRows: number;
  currencies: Set<string>;
}

class Aggregator {
  private readonly groups = new Map<string, RawGroup>();
  private readonly dates = new Set<string>();
  private dayFirstEvidence = false;
  private monthFirstEvidence = false;

  constructor(private readonly source: ImportSource) {}

  add(c: Contribution) {
    const d = c.date;
    const dateKey = `${d.iso ? "i" : "n"}${d.year}-${d.a}-${d.b}`;
    if (!this.dates.has(dateKey)) {
      if (this.dates.size >= MAX_DATES) throw new ImportError("too_many_periods");
      this.dates.add(dateKey);
      if (!d.iso) {
        if (d.a > 12) this.dayFirstEvidence = true;
        if (d.b > 12) this.monthFirstEvidence = true;
      }
    }
    const key = [dateKey, c.arrivalCountry, c.departureCountry ?? "", c.scheme ?? "", c.customer, c.collectedBy, c.currency].join("|");
    let g = this.groups.get(key);
    if (!g) {
      if (this.groups.size >= MAX_RAW_GROUPS) throw new ImportError("too_many_groups");
      g = { date: d, arrivalCountry: c.arrivalCountry, customer: c.customer, collectedBy: c.collectedBy, currency: c.currency, netCents: 0, txCount: 0, whole: false };
      if (c.departureCountry !== undefined) g.departureCountry = c.departureCountry;
      if (c.scheme !== undefined) g.scheme = c.scheme;
      this.groups.set(key, g);
    }
    g.netCents += c.netCents;
    if (c.vatCents !== undefined) g.vatCents = (g.vatCents ?? 0) + c.vatCents;
    if (!c.sameRow) g.txCount += 1;
    if (c.wholePeriod) g.whole = true;
  }

  /** Decide el orden de las fechas no ISO, funde por mes y comprueba los topes de `sales_import_commit`. */
  finish(): Finished {
    if (this.dayFirstEvidence && this.monthFirstEvidence) throw new ImportError("date_format_ambiguous");
    const order: DateOrder | null = this.dayFirstEvidence ? "dmy" : this.monthFirstEvidence ? "mdy" : null;

    const final = new Map<string, SalesAggregate>();
    const days = new Map<string, { min: number; max: number }>();
    const currencies = new Set<string>();
    let droppedRows = 0;
    for (const g of this.groups.values()) {
      const d = g.date;
      // Sin pruebas de orden: solo se aceptan las fechas cuyos dos números coinciden.
      if (!d.iso && order === null && d.a !== d.b) throw new ImportError("date_format_ambiguous");
      const when = resolveDate(d, order ?? "dmy");
      if (!when) {
        droppedRows += g.txCount;
        continue;
      }
      const key = [when.period, g.arrivalCountry, g.departureCountry ?? "", g.scheme ?? "", g.customer, g.collectedBy, g.currency].join("|");
      let a = final.get(key);
      if (!a) {
        a = { period: when.period, arrivalCountry: g.arrivalCountry, source: this.source, customer: g.customer, collectedBy: g.collectedBy, netCents: 0, currency: g.currency, txCount: 0 };
        if (g.departureCountry !== undefined) a.departureCountry = g.departureCountry;
        if (g.scheme !== undefined) a.scheme = g.scheme;
        final.set(key, a);
      }
      a.netCents += g.netCents;
      if (g.vatCents !== undefined) a.vatCents = (a.vatCents ?? 0) + g.vatCents;
      a.txCount = (a.txCount ?? 0) + g.txCount;
      currencies.add(g.currency);
      const dr = days.get(when.period);
      if (g.whole) {
        // Un mes dado entero (sin día) no es un mes parcial: cubre del día 1 al último.
        days.set(when.period, { min: 1, max: daysInPeriod(when.period) });
      } else if (dr) {
        dr.min = Math.min(dr.min, when.day);
        dr.max = Math.max(dr.max, when.day);
      } else {
        days.set(when.period, { min: when.day, max: when.day });
      }
    }
    if (final.size > MAX_GROUPS) throw new ImportError("too_many_groups");
    const periods = [...days.keys()].sort();
    if (periods.length > MAX_PERIODS) throw new ImportError("too_many_periods");

    const partialPeriods: string[] = [];
    if (periods.length > 0) {
      const first = periods[0];
      const last = periods[periods.length - 1];
      if ((days.get(first)?.min ?? 1) > 1) partialPeriods.push(first);
      if ((days.get(last)?.max ?? 31) < daysInPeriod(last) && !partialPeriods.includes(last)) partialPeriods.push(last);
    }

    const keyOf = (a: SalesAggregate) => [a.period, a.arrivalCountry, a.departureCountry ?? "", a.scheme ?? "", a.customer ?? "", a.collectedBy ?? "", a.currency ?? ""].join("|");
    const aggregates = [...final.values()].sort((x, y) => (keyOf(x) < keyOf(y) ? -1 : keyOf(x) > keyOf(y) ? 1 : 0));
    return { aggregates, periods, partialPeriods, droppedRows, currencies };
  }
}

/** Lee el archivo con las fuentes candidatas (una sola en los lectores de cada fuente, dos en la detección automática). */
export async function runSalesImport(
  input: CsvInput,
  specs: readonly SourceSpec[],
  opts: SalesImportOptions = {},
  hooks: ImportTestHooks = {},
): Promise<ImportResult> {
  const hash = createHash("sha256");
  let fileBytes = 0;
  const rows = streamCsv(input, {
    ...hooks,
    signal: opts.signal,
    onBytes: (chunk) => {
      hash.update(chunk);
      fileBytes += chunk.length;
      hooks.onBytes?.(chunk);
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
    const done = agg.finish();
    if (done.droppedRows > 0) {
      rowsUsed -= done.droppedRows;
      skipped.bad_date = (skipped.bad_date ?? 0) + done.droppedRows;
    }
    if (rowsUsed <= 0 || done.aggregates.length === 0) throw new ImportError("no_usable_rows");
    if (done.currencies.size > 1) warnings.add("multiple_currencies");
    if (done.partialPeriods.length > 0) warnings.add("partial_period");
    return {
      ok: true,
      source: spec.source,
      parserVersion: spec.parserVersion,
      aggregates: done.aggregates,
      periods: done.periods,
      partialPeriods: done.partialPeriods,
      fileBytes,
      // La huella identifica «este archivo con estas opciones»: el mismo archivo con «los precios incluyen IVA» da otros importes y no es un duplicado.
      fileSha256: (opts.pricesIncludeVat === true ? hash.update("|pricesIncludeVat=1") : hash).digest("hex"),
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
