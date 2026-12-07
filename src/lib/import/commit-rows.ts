/**
 * Del resultado de un lector de ventas (`ImportSuccess`) a la llamada de `sales_import_commit` (D7). Puro: sin E/S.
 *
 * `oss_sales` guarda UN importe no negativo por mes y país de destino en euros (`check net_amount_cents between 0 and 1e11`;
 * `ossThreshold` descarta lo que sea negativo). El lector deja los reembolsos restando dentro de su grupo; aquí se suman los
 * grupos que comparten mes y país y se aplica el suelo en cero: un mes y país con más devoluciones que ventas no se guarda
 * (se cuenta en `skipped.negative_total`, como grupos), de modo que nunca se resta de otros meses. Es el lado prudente para el
 * umbral (no lo rebaja de más). Con IMPORTS (`sales_aggregates`, `net_cents` con signo) esto dejará de hacer falta.
 *
 * Amazon y Shopify (unidad IMPORT-UI): el mismo modelo (un importe por mes y país de destino, en euros). Del agregado del lector se
 * dejan fuera, contando las filas por motivo, lo que no cuenta para el umbral de ventas a distancia: otra moneda, ventas a empresas
 * (con número de IVA), destino igual al país de establecimiento, proveedor presunto (esquema de proveedor presunto o IVA cobrado por el
 * mercado: el mercado declara) y las que no son ventas a distancia (nacionales, exportaciones, importaciones, traspasos entre almacenes
 * propios), y por último otra moneda. Las exclusiones deliberadas van ANTES de la moneda: una venta a una empresa en dólares se cuenta
 * como venta a empresa, no como «moneda que no es euro» (esa sí avisa a la persona). Solo agregados: el lector ya descartó nombres,
 * direcciones, correos y números de pedido (lista blanca de columnas).
 *
 * Avisos que no descartan (`notes`, ImportNotes): filas con salida desde otro Estado de la UE distinto del de establecimiento (el umbral
 * de 10.000 € puede no aplicar, art. 73 LIVA; la fila SÍ cuenta) y, en Amazon, filas guardadas sin saber quién cobra el IVA.
 */
import { isEu27, normaliseCountry } from "@/rules/countries";
import type { ImportNotes, ImportSource, ImportSuccess, SkipReason } from "./types";

/** `oss_sales.net_amount_cents` admite hasta 100.000.000.000 céntimos por fila. */
export const MAX_STORED_CENTS = 100_000_000_000;

export interface CommitRow {
  year: number;
  month: number;
  destination_country: string;
  net_amount_cents: number;
}

export interface CommitPayload {
  source: ImportSource;
  parserVersion: string;
  fileSha256: string;
  fileBytes: number;
  periods: string[];
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  /** Avisos que no descartan filas; el escritor los guarda junto a `skipped` y la pantalla los explica. Vacío si no hay ninguno. */
  notes: ImportNotes;
  rows: CommitRow[];
}

export type CommitPayloadResult = { ok: true; payload: CommitPayload } | { ok: false; code: "bad_input" | "no_usable_rows" };

export interface CommitOptions {
  /** País de establecimiento de la empresa (ISO-2): en Amazon y Shopify, las filas con ese destino se dejan fuera (el CSV genérico ya lo hizo al leer). */
  ownCountry?: string | null;
}

/** Esquemas de Amazon que no son venta a distancia intracomunitaria. */
const NOT_DISTANCE: ReadonlySet<string> = new Set(["domestic", "export", "import", "stock_transfer"]);
const PERIOD_RE = /^20[2-9]\d-(0[1-9]|1[0-2])$/;

export function toCommitPayload(r: ImportSuccess, opts: CommitOptions = {}): CommitPayloadResult {
  const marketplace = r.source !== "csv_generic";
  const own = marketplace && opts.ownCountry ? normaliseCountry(opts.ownCountry.trim().toUpperCase()) : null;
  const skipped: Partial<Record<SkipReason, number>> = { ...r.skipped };
  let leftOut = 0;
  const notes: ImportNotes = {};
  const sums = new Map<string, number>();
  for (const a of r.aggregates) {
    if (!Number.isSafeInteger(a.netCents) || !PERIOD_RE.test(a.period) || !/^[A-Z]{2}$/.test(a.arrivalCountry)) return { ok: false, code: "bad_input" };
    if (!marketplace) {
      // El lector genérico solo emite euros; otra moneda aquí sería un fallo del lector, no algo que se pueda guardar.
      if (a.currency !== "EUR") return { ok: false, code: "bad_input" };
    } else {
      const rows = Math.max(1, a.txCount ?? 1);
      // Salida desde otro Estado de la UE: stock allí, y el umbral puede no aplicar. Se anota aunque la fila se deje fuera por otro motivo.
      const dep = a.departureCountry ? normaliseCountry(a.departureCountry.trim().toUpperCase()) : null;
      if (own !== null && dep !== null && dep !== own && isEu27(dep)) notes.departure_other_eu = (notes.departure_other_eu ?? 0) + rows;
      let why: SkipReason | null = null;
      if (a.customer === "b2b") why = "b2b_excluded";
      else if (own !== null && a.arrivalCountry === own) why = "own_country";
      else if (a.scheme === "deemed_supplier" || a.collectedBy === "marketplace") why = "deemed_supplier";
      else if (a.scheme && NOT_DISTANCE.has(a.scheme)) why = "not_distance_sale";
      else if (a.currency !== "EUR") why = "currency_not_eur";
      if (why) {
        skipped[why] = (skipped[why] ?? 0) + rows;
        leftOut += rows;
        continue;
      }
      if (r.source === "amazon_vtr" && a.collectedBy !== "seller") notes.collection_unknown = (notes.collection_unknown ?? 0) + rows;
    }
    const key = `${a.period}|${a.arrivalCountry}`;
    sums.set(key, (sums.get(key) ?? 0) + a.netCents);
  }
  const rows: CommitRow[] = [];
  for (const [key, cents] of [...sums.entries()].sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
    if (cents < 0) {
      skipped.negative_total = (skipped.negative_total ?? 0) + 1;
      continue;
    }
    if (cents === 0) continue;
    if (cents > MAX_STORED_CENTS) return { ok: false, code: "bad_input" };
    const [period, country] = key.split("|");
    rows.push({ year: Number(period.slice(0, 4)), month: Number(period.slice(5, 7)), destination_country: country, net_amount_cents: cents });
  }
  const rowsUsed = r.rowsUsed - leftOut;
  if (rowsUsed <= 0) return { ok: false, code: "no_usable_rows" };
  return {
    ok: true,
    payload: { source: r.source, parserVersion: r.parserVersion, fileSha256: r.fileSha256, fileBytes: r.fileBytes, periods: r.periods, rowsRead: r.rowsRead, rowsUsed, skipped, notes, rows },
  };
}

/** Lo que se enseña antes de guardar: totales por país y por mes de lo que quedaría en el contador. Solo importes y códigos de país. */
export interface ImportPreview {
  totalCents: number;
  byCountry: Array<{ country: string; cents: number }>;
  byMonth: Array<{ period: string; cents: number }>;
}

export function previewOf(rows: readonly CommitRow[]): ImportPreview {
  const byCountry = new Map<string, number>();
  const byMonth = new Map<string, number>();
  let total = 0;
  for (const r of rows) {
    const period = `${r.year}-${String(r.month).padStart(2, "0")}`;
    byCountry.set(r.destination_country, (byCountry.get(r.destination_country) ?? 0) + r.net_amount_cents);
    byMonth.set(period, (byMonth.get(period) ?? 0) + r.net_amount_cents);
    total += r.net_amount_cents;
  }
  return {
    totalCents: total,
    byCountry: [...byCountry.entries()].map(([country, cents]) => ({ country, cents })).sort((a, b) => b.cents - a.cents || (a.country < b.country ? -1 : 1)),
    byMonth: [...byMonth.entries()].map(([period, cents]) => ({ period, cents })).sort((a, b) => (a.period < b.period ? -1 : 1)),
  };
}
