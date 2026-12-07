/**
 * Lector del informe de transacciones de IVA de Amazon (Amazon VAT Transactions Report, `GET_VAT_TRANSACTION_DATA` en la
 * SP-API; en Seller Central, «Informes > Pagos > Informes de IVA > Transacciones de IVA»). Docs/APP-DESIGN.md §5.3.
 *
 * VERIFIED = false. Los nombres de columna salen de la documentación pública de la SP-API
 * (developer-docs.amazon.com/sp-api/docs/tax-reports-attributes, minúsculas con guiones bajos; Seller Central los muestra
 * en mayúsculas, y aquí se comparan sin distinguir mayúsculas). NO se han contrastado con un informe real: la página no
 * define los valores de `transaction_type`, `tax_reporting_scheme` ni `tax_collection_responsibility`, ni el formato de las
 * fechas. Los valores de este lector (SALE, REFUND, FC_TRANSFER, MARKETPLACE, SELLER, fechas dd-mm-aaaa o ISO) son
 * los habituales en guías de vendedores y hay que confirmarlos con el informe anonimizado que aporte el propietario.
 * RETURN NO se lee (se cuenta como `transaction_type_other`): hasta ver un informe real no se sabe si es una devolución del cliente
 * (que ya trae su REFUND, y restar las dos veces dejaría las ventas por debajo de lo real) o un movimiento de logística. Es el lado
 * prudente para el umbral: no se resta lo que no se entiende.
 *
 * LISTA BLANCA: solo se leen las columnas de `AMAZON_HEADER_MAP`. No se leen `buyer_name`, `arrival_address`, `arrival_city`,
 * `arrival_post_code`, `invoice_url`, `vat_inv_number`, `supplier_name`, `item_description`, `transaction_event_id`,
 * `seller_sku`, `asin` ni ninguna otra. `buyer_vat_number` solo decide `b2b`; su valor se descarta en la misma fila.
 */
import { MAX_ROW_CENTS, runSalesImport, type Columns, type ImportTestHooks, type RowMapper, type SalesImportOptions, type SourceSpec } from "./sales-common";
import type { CsvInput } from "./stream-csv";
import { isEu27 } from "@/rules/countries";
import type { ImportResult, ImportWarning, SalesCollectedBy, SalesCustomer, SalesScheme } from "./types";
import { parseCountry, parseCurrency, parseDateParts, parseMoneyCents } from "./values";

/** Pendiente de contrastar con un informe real anonimizado del cliente (docs/LAUNCH-PLAN.md §2.3). */
export const AMAZON_VERIFIED = false as const;

export const AMAZON_PARSER_VERSION = "amazon-vtr-1";

/** Campo canónico -> cabeceras normalizadas, por prioridad. Es la ÚNICA lista de columnas que se leen. */
export const AMAZON_HEADER_MAP = {
  type: ["transaction_type"],
  /** Fecha del hecho: cálculo del IVA, y si falta, finalización o salida. */
  date: ["tax_calculation_date", "transaction_complete_date", "transaction_depart_date"],
  netAmount: ["total_activity_value_amt_vat_excl"],
  taxAmount: ["total_activity_value_vat_amt"],
  currency: ["transaction_currency_code"],
  arrivalCountry: ["sale_arrival_country", "arrival_country"],
  departureCountry: ["sale_depart_country", "departure_country"],
  /** Solo para fijar `b2b`; el valor no se conserva. */
  buyerVat: ["buyer_vat_number"],
  collection: ["tax_collection_responsibility"],
  scheme: ["tax_reporting_scheme"],
} as const satisfies Record<string, readonly string[]>;

const SIGNATURE = ["type", "netAmount"] as const;
const REQUIRED = ["type", "netAmount", "currency", "arrivalCountry", "date"] as const;

function makeMapper(cols: Columns): RowMapper {
  const hasTax = cols.has("taxAmount");
  const hasBuyerVat = cols.has("buyerVat");
  return (cells) => {
    const type = cols.get(cells, "type").toUpperCase();
    const isRefund = type === "REFUND";
    const isTransfer = type === "FC_TRANSFER";
    if (type !== "SALE" && !isRefund && !isTransfer) return { skip: "transaction_type_other" };

    const rawDate = cols.get(cells, "date");
    if (rawDate === "") return { skip: "missing_date" };
    const date = parseDateParts(rawDate);
    if (!date) return { skip: "bad_date" };

    const rawCountry = cols.get(cells, "arrivalCountry");
    if (rawCountry === "") return { skip: "missing_country" };
    const country = parseCountry(rawCountry);
    if (!country) return { skip: "bad_country" };

    const rawCurrency = cols.get(cells, "currency");
    if (rawCurrency === "") return { skip: "missing_currency" };
    const currency = parseCurrency(rawCurrency);
    if (!currency) return { skip: "bad_currency" };

    const net = parseMoneyCents(cols.get(cells, "netAmount"));
    if (net === null || Math.abs(net) > MAX_ROW_CENTS) return { skip: "bad_amount" };
    let tax: number | undefined;
    if (hasTax) {
      const rawTax = cols.get(cells, "taxAmount");
      const t = rawTax === "" ? 0 : parseMoneyCents(rawTax);
      if (t === null || Math.abs(t) > MAX_ROW_CENTS) return { skip: "bad_amount" };
      // La base y el IVA de una fila tienen el mismo signo: si no, el dato es incoherente y la fila se descarta.
      if (t !== 0 && net !== 0 && Math.sign(t) !== Math.sign(net)) return { skip: "bad_amount" };
      tax = t;
    }

    // Con signo: una venta suma o resta según el importe del archivo; un reembolso siempre resta,
    // venga el importe con el signo que venga (el tipo manda sobre el signo, y el IVA sigue a la base).
    const finalNet = isRefund ? -Math.abs(net) : net;
    const finalVat = tax === undefined ? undefined : isRefund ? -Math.abs(tax) : tax;
    const norm = (n: number) => (n === 0 ? 0 : n);

    const collection = cols.get(cells, "collection").toUpperCase();
    const collectedBy: SalesCollectedBy = collection === "MARKETPLACE" ? "marketplace" : collection === "SELLER" ? "seller" : "unknown";
    const customer: SalesCustomer = !hasBuyerVat ? "unknown" : cols.get(cells, "buyerVat") !== "" ? "b2b" : "b2c";
    const departure = parseCountry(cols.get(cells, "departureCountry")) ?? undefined;
    const sourceScheme = cols.get(cells, "scheme").toUpperCase();

    let scheme: SalesScheme | undefined;
    if (isTransfer) scheme = "stock_transfer";
    else if (sourceScheme.includes("DEEMED")) scheme = "deemed_supplier";
    else if (!isEu27(country) && country !== "XI") scheme = "export";
    else if (departure) {
      if (!isEu27(departure) && departure !== "XI") scheme = "import";
      else if (departure === country) scheme = "domestic";
      else scheme = customer === "b2b" ? "intra_eu_b2b" : "intra_eu_b2c_distance";
    }

    return {
      contributions: [
        {
          arrivalCountry: country,
          ...(departure ? { departureCountry: departure } : {}),
          date,
          currency,
          ...(scheme ? { scheme } : {}),
          customer,
          collectedBy,
          netCents: norm(finalNet),
          ...(finalVat !== undefined ? { vatCents: norm(finalVat) } : {}),
        },
      ],
    };
  };
}

export const AMAZON_SPEC: SourceSpec = {
  source: "amazon_vtr",
  parserVersion: AMAZON_PARSER_VERSION,
  headerMap: AMAZON_HEADER_MAP,
  signature: SIGNATURE,
  required: REQUIRED,
  staticWarnings(cols) {
    const w: ImportWarning[] = [];
    if (!cols.has("taxAmount")) w.push("tax_column_missing");
    if (!cols.has("buyerVat")) w.push("b2b_unknown");
    return w;
  },
  makeMapper: (cols) => makeMapper(cols),
};

/** Lee un informe de transacciones de IVA de Amazon (CSV o TSV) y devuelve solo agregados. */
export function readAmazonVtr(input: CsvInput, opts: SalesImportOptions = {}, hooks?: ImportTestHooks): Promise<ImportResult> {
  return runSalesImport(input, [AMAZON_SPEC], opts, hooks);
}
