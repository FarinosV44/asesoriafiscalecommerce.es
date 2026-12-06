/**
 * Del resultado de un lector de ventas (`ImportSuccess`) a la llamada de `sales_import_commit` (D7). Puro: sin E/S.
 *
 * `oss_sales` guarda UN importe no negativo por mes y país de destino en euros (`check net_amount_cents between 0 and 1e11`;
 * `ossThreshold` descarta lo que sea negativo). El lector deja los reembolsos restando dentro de su grupo; aquí se suman los
 * grupos que comparten mes y país y se aplica el suelo en cero: un mes y país con más devoluciones que ventas no se guarda
 * (se cuenta en `skipped.negative_total`, como grupos), de modo que nunca se resta de otros meses. Es el lado prudente para el
 * umbral (no lo rebaja de más). Con IMPORTS (`sales_aggregates`, `net_cents` con signo) esto dejará de hacer falta.
 */
import type { ImportSuccess, SkipReason } from "./types";

/** `oss_sales.net_amount_cents` admite hasta 100.000.000.000 céntimos por fila. */
export const MAX_STORED_CENTS = 100_000_000_000;

export interface CommitRow {
  year: number;
  month: number;
  destination_country: string;
  net_amount_cents: number;
}

export interface CommitPayload {
  source: "csv_generic";
  parserVersion: string;
  fileSha256: string;
  fileBytes: number;
  periods: string[];
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  rows: CommitRow[];
}

export type CommitPayloadResult = { ok: true; payload: CommitPayload } | { ok: false; code: "bad_input" | "no_usable_rows" };

export function toCommitPayload(r: ImportSuccess): CommitPayloadResult {
  if (r.source !== "csv_generic") return { ok: false, code: "bad_input" };
  const sums = new Map<string, number>();
  for (const a of r.aggregates) {
    // El lector genérico solo emite euros; otra moneda aquí sería un fallo del lector, no algo que se pueda guardar.
    if (a.currency !== "EUR" || !Number.isSafeInteger(a.netCents) || !/^20[2-9]\d-(0[1-9]|1[0-2])$/.test(a.period) || !/^[A-Z]{2}$/.test(a.arrivalCountry)) {
      return { ok: false, code: "bad_input" };
    }
    const key = `${a.period}|${a.arrivalCountry}`;
    sums.set(key, (sums.get(key) ?? 0) + a.netCents);
  }
  const skipped: Partial<Record<SkipReason, number>> = { ...r.skipped };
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
  if (r.rowsUsed <= 0) return { ok: false, code: "no_usable_rows" };
  return {
    ok: true,
    payload: { source: "csv_generic", parserVersion: r.parserVersion, fileSha256: r.fileSha256, fileBytes: r.fileBytes, periods: r.periods, rowsRead: r.rowsRead, rowsUsed: r.rowsUsed, skipped, rows },
  };
}
