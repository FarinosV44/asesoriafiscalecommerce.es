import { compareCountries } from "@/rules/countries";
import type { Lang } from "@/rules/i18n/core";
import { OSS_SALE_SOURCES, type OssSaleSource } from "@/rules/registrations";
import type { OssSaleRow } from "@/rules/status";
import { parseImportNotes } from "@/lib/app/import-notes";
import { parseSkipped } from "@/lib/app/sales-uncounted";
import type { ImportNotes, SkipReason } from "@/lib/import/types";

/**
 * Filas de la base de datos → lo que pinta `/app/ventas/` (unidad D7). Puro: sin Next ni Supabase. Una fila malformada se descarta
 * (nunca se inventa un valor); el criterio del umbral NO está aquí: lo calcula `ossThreshold` (`src/rules/status.ts`) con las
 * mismas filas.
 */
type Row = Record<string, unknown>;
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);

export interface SaleEntry {
  id: string;
  year: number;
  /** null = total del año escrito a mano. */
  month: number | null;
  country: string;
  cents: number;
  source: OssSaleSource;
  importId: string | null;
}

export function saleEntries(data: unknown): SaleEntry[] {
  const out: SaleEntry[] = [];
  for (const r of rowsOf(data)) {
    const month = r.month == null ? null : Number(r.month);
    // PostgREST devuelve los bigint como número JSON: una cifra que no es un entero seguro se descarta, no se redondea.
    const cents = Number(r.net_amount_cents);
    if (typeof r.id !== "string" || typeof r.destination_country !== "string" || !(OSS_SALE_SOURCES as readonly unknown[]).includes(r.source)) continue;
    if (!Number.isInteger(Number(r.year)) || (month !== null && !Number.isInteger(month)) || !Number.isSafeInteger(cents)) continue;
    out.push({ id: r.id, year: Number(r.year), month, country: r.destination_country, cents, source: r.source as OssSaleSource, importId: typeof r.import_id === "string" ? r.import_id : null });
  }
  return out;
}

/** Entradas ordenadas: año más reciente primero; dentro del año, el total anual y después los meses de diciembre a enero; luego país. */
export function sortEntries(entries: readonly SaleEntry[], lang: Lang): SaleEntry[] {
  return [...entries].sort((a, b) => b.year - a.year || (b.month ?? 13) - (a.month ?? 13) || compareCountries(a.country, b.country, lang) || (a.source === b.source ? 0 : a.source === "manual" ? -1 : 1) || a.id.localeCompare(b.id));
}

/** Las mismas filas, con la forma que espera `ossThreshold`. */
export function toThresholdRows(entries: readonly SaleEntry[]): OssSaleRow[] {
  return entries.map((e) => ({ year: e.year, month: e.month, destination_country: e.country, net_amount_cents: e.cents, source: e.source }));
}

export interface ImportEntry {
  id: string;
  source: "csv_generic" | "amazon_vtr" | "shopify_orders";
  /** `AAAA-MM` ordenados. */
  periods: string[];
  rowsRead: number;
  rowsUsed: number;
  status: "completed" | "superseded";
  /** Filas descartadas por código (solo recuentos): de ahí sale el aviso de lo que no entró en el contador. */
  skipped: Partial<Record<SkipReason, number>>;
  /** Avisos que no descartan filas (salida desde otro Estado de la UE, cobro del IVA sin determinar), del mismo jsonb. */
  notes: ImportNotes;
  /** Instante ISO de la importación. */
  createdAt: string;
}

export function importEntries(data: unknown): ImportEntry[] {
  const out: ImportEntry[] = [];
  for (const r of rowsOf(data)) {
    if (typeof r.id !== "string" || (r.source !== "csv_generic" && r.source !== "amazon_vtr" && r.source !== "shopify_orders")) continue;
    if (r.status !== "completed" && r.status !== "superseded") continue;
    if (!Array.isArray(r.periods) || !r.periods.every((p) => typeof p === "string" && /^\d{4}-\d{2}$/.test(p))) continue;
    if (typeof r.created_at !== "string" || !Number.isInteger(Number(r.rows_read)) || !Number.isInteger(Number(r.rows_used))) continue;
    out.push({ id: r.id, source: r.source, periods: [...(r.periods as string[])].sort(), rowsRead: Number(r.rows_read), rowsUsed: Number(r.rows_used), status: r.status, skipped: parseSkipped(r.skipped), notes: parseImportNotes(r.skipped), createdAt: r.created_at });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
}
