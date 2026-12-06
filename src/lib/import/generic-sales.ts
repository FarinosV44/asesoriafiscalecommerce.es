/**
 * Lector del CSV genérico de ventas (D7, docs/APP-DESIGN.md §5.2): la plantilla descargable de `/app/ventas/`. Una fila por venta
 * o por total mensual a consumidores de otro país, con el mes (o la fecha), el país de destino y la base imponible en euros.
 *
 * La plantilla es nuestra: los nombres de columna son un contrato propio y no una suposición sobre el informe de un tercero (a
 * diferencia de Amazon y Shopify, sin verificar). Se admiten los nombres de la plantilla en inglés y en español y unos pocos
 * sinónimos; todo lo demás se ignora sin leerlo.
 *
 * LISTA BLANCA: solo se leen las columnas de `GENERIC_HEADER_MAP`. Cualquier otra columna del archivo (nombres, direcciones,
 * correos, números de pedido, números de IVA del comprador…) se descarta al leer la fila y no se conserva, ni siquiera en
 * memoria más allá de ella. ECC actúa como encargado del tratamiento: se minimiza (APP-DESIGN §5.5).
 *
 * Criterio:
 *  - Mes `AAAA-MM` o `MM/AAAA` (el mes cuenta entero) o fecha ISO o `dd/mm/aaaa` (el orden día/mes se decide por archivo, como en
 *    los demás lectores; un primer o último mes con días sueltos avisa de mes parcial).
 *  - Base imponible en euros, sin IVA, con coma o punto decimal; las devoluciones o abonos van en negativo y restan dentro de su
 *    mes y país. Más de dos decimales se redondean al céntimo. `1,234` y `1.234` se rechazan por ambiguos (véase `values.ts`).
 *  - Moneda opcional: si hay columna, solo vale EUR (nada se convierte). Tipo de cliente opcional (B2C/B2B): B2B se descarta.
 *  - Un destino igual al país de establecimiento (`opts.ownCountry`) se descarta: no es una venta a distancia intracomunitaria.
 *    El resto de países (también fuera de la UE) se guardan: `ossThreshold` los cuenta o los excluye con su propio criterio.
 */
import { normaliseCountry } from "@/rules/countries";
import { GENERIC_SALES_LIMITS } from "./limits";
import { MAX_ROW_CENTS, runSalesImport, type Columns, type Contribution, type ImportTestHooks, type RowMapper, type SalesImportOptions, type SourceSpec } from "./sales-common";
import type { CsvInput } from "./stream-csv";
import type { ImportResult } from "./types";
import { IMPORT_MAX_YEAR, IMPORT_MIN_YEAR, parseCountry, parseCurrency, parseDateParts, parseMoneyCents, type DateParts } from "./values";

export const GENERIC_PARSER_VERSION = "csv-generic-1";

/** Campo canónico -> cabeceras normalizadas, por prioridad. Es la ÚNICA lista de columnas que se leen. */
export const GENERIC_HEADER_MAP = {
  period: ["month", "mes", "period", "periodo", "date", "fecha"],
  country: ["destination_country", "pais_destino", "país_destino", "country", "pais", "país"],
  net: ["net_amount", "base_imponible", "net", "importe_neto"],
  currency: ["currency", "moneda"],
  customer: ["customer_type", "tipo_cliente"],
} as const satisfies Record<string, readonly string[]>;

const REQUIRED = ["period", "country", "net"] as const;

const B2C = new Set(["b2c", "consumer", "consumidor", "particular"]);
const B2B = new Set(["b2b", "business", "empresa"]);

/** Mes dado entero (`AAAA-MM` o `MM/AAAA`): fecha del día 1 marcada como mes completo. */
function parseWholeMonth(raw: string): DateParts | null {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})$/.exec(s);
  const eu = /^(\d{1,2})[/-](\d{4})$/.exec(s);
  const year = iso ? Number(iso[1]) : eu ? Number(eu[2]) : NaN;
  const month = iso ? Number(iso[2]) : eu ? Number(eu[1]) : NaN;
  if (!Number.isInteger(year) || !Number.isInteger(month) || year < IMPORT_MIN_YEAR || year > IMPORT_MAX_YEAR || month < 1 || month > 12) return null;
  return { iso: true, year, a: month, b: 1 };
}

function makeMapper(cols: Columns, opts: SalesImportOptions): RowMapper {
  const hasCurrency = cols.has("currency");
  const hasCustomer = cols.has("customer");
  const own = opts.ownCountry ? normaliseCountry(opts.ownCountry.trim().toUpperCase()) : null;
  return (cells) => {
    const rawPeriod = cols.get(cells, "period");
    if (rawPeriod === "") return { skip: "missing_date" };
    const whole = parseWholeMonth(rawPeriod);
    const date = whole ?? parseDateParts(rawPeriod);
    if (!date) return { skip: "bad_date" };

    const rawCountry = cols.get(cells, "country");
    if (rawCountry === "") return { skip: "missing_country" };
    const country = parseCountry(rawCountry);
    if (!country) return { skip: "bad_country" };

    if (hasCurrency) {
      const rawCurrency = cols.get(cells, "currency");
      if (rawCurrency === "") return { skip: "missing_currency" };
      const currency = parseCurrency(rawCurrency);
      if (!currency) return { skip: "bad_currency" };
      if (currency !== "EUR") return { skip: "currency_not_eur" };
    }

    if (hasCustomer) {
      const kind = cols.get(cells, "customer").toLowerCase();
      if (B2B.has(kind)) return { skip: "b2b_excluded" };
      if (kind !== "" && !B2C.has(kind)) return { skip: "bad_customer" };
    }

    const net = parseMoneyCents(cols.get(cells, "net"));
    if (net === null || Math.abs(net) > MAX_ROW_CENTS) return { skip: "bad_amount" };

    if (own !== null && country === own) return { skip: "own_country" };

    const c: Contribution = { date, arrivalCountry: country, currency: "EUR", customer: hasCustomer ? "b2c" : "unknown", collectedBy: "seller", netCents: net };
    if (whole) c.wholePeriod = true;
    return { contributions: [c] };
  };
}

export const GENERIC_SPEC: SourceSpec = {
  source: "csv_generic",
  parserVersion: GENERIC_PARSER_VERSION,
  headerMap: GENERIC_HEADER_MAP,
  // Sin firma: este lector se elige a propósito (no se detecta entre fuentes) y un archivo al que le falta algo recibe `missing_columns`.
  signature: [],
  required: REQUIRED,
  staticWarnings(cols) {
    // Sin columna de tipo de cliente no se puede saber si hay ventas a empresas: el aviso pide revisar que solo haya consumidores.
    return cols.has("customer") ? [] : ["b2b_unknown"];
  },
  makeMapper,
};

/** Lee el CSV genérico (plantilla de `/app/ventas/`) y devuelve solo agregados mensuales por país de destino, en euros. */
export function readGenericSales(input: CsvInput, opts: SalesImportOptions = {}, hooks: ImportTestHooks = {}): Promise<ImportResult> {
  // Topes propios del CSV genérico (`limits.ts`): las pruebas pueden bajarlos aún más, nunca subirlos.
  const maxBytes = Math.min(hooks.maxBytes ?? Infinity, GENERIC_SALES_LIMITS.maxBytes);
  const maxRows = Math.min(hooks.maxRows ?? Infinity, GENERIC_SALES_LIMITS.maxRows);
  return runSalesImport(input, [GENERIC_SPEC], opts, { ...hooks, maxBytes, maxRows });
}
