/**
 * Entrada única de las importaciones de ventas: detecta si el CSV es un informe de transacciones de IVA de Amazon o una
 * exportación de pedidos de Shopify por sus cabeceras obligatorias y lo lee con el lector que corresponde. Un formato que no
 * es ninguno de los dos se rechaza con `unknown_format`; uno reconocido al que le faltan columnas, con `missing_columns`.
 */
import { AMAZON_SPEC } from "./amazon-vtr";
import { runSalesImport, type ImportTestHooks, type SalesImportOptions } from "./sales-common";
import { SHOPIFY_SPEC } from "./shopify-orders";
import type { CsvInput } from "./stream-csv";
import type { ImportResult } from "./types";

export function importSalesCsv(input: CsvInput, opts: SalesImportOptions = {}, hooks?: ImportTestHooks): Promise<ImportResult> {
  return runSalesImport(input, [AMAZON_SPEC, SHOPIFY_SPEC], opts, hooks);
}
