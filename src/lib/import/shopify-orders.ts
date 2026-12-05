/**
 * Lector de la exportación de pedidos de Shopify (Pedidos > Exportar > CSV). Docs/APP-DESIGN.md §5.4.
 *
 * VERIFIED = false. Los nombres de cabecera (`Name`, `Financial Status`, `Paid at`, `Created at`, `Currency`, `Subtotal`,
 * `Shipping`, `Taxes`, `Total`, `Refunded Amount`, `Canceled at`, `Shipping Country`, `Billing Country`) figuran en la tabla
 * «Order export CSV structure» de la ayuda oficial (help.shopify.com/en/manual/orders/export-orders, consultada el
 * 05/12/2026), pero NO se han contrastado con una exportación real: la ayuda no dice si los países vienen como código ISO o
 * como nombre (se admiten ambos), si `Subtotal` ya descuenta los descuentos, ni en qué formato salen las fechas. Tampoco hay
 * columna de fecha de reembolso ni de número de IVA del comprador. Hay que confirmarlo con la exportación anonimizada que
 * aporte el propietario.
 *
 * LISTA BLANCA: solo se leen las columnas de `SHOPIFY_HEADER_MAP`. `Name` (número de pedido) solo sirve para reconocer el
 * formato y NUNCA se lee en una fila: una fila de pedido se distingue de una línea adicional del mismo pedido porque trae
 * `Subtotal`. No se leen `Email`, nombres, direcciones, teléfono, `Notes`, `Note Attributes`, `Tags`, `Payment Reference`,
 * `Employee`, `Discount Code` ni líneas de producto.
 *
 * Criterio: base = `Subtotal` + `Shipping` (el envío forma parte de la base del IVA), menos `Taxes` si los precios de la tienda
 * incluyen el IVA (`pricesIncludeVat`). Los reembolsos no traen fecha: se imputan al mes del pedido y su base e IVA se reparten
 * en proporción al importe reembolsado sobre el total del pedido (estimación, con aviso). Un pedido cancelado, o sin pagar
 * (`pending`, `authorized`, `voided`, `expired`), se descarta.
 */
import { MAX_ROW_CENTS, runSalesImport, type Columns, type Contribution, type ImportTestHooks, type RowMapper, type SalesImportOptions, type SourceSpec } from "./sales-common";
import type { CsvInput } from "./stream-csv";
import type { ImportResult, ImportWarning } from "./types";
import { parseCountry, parseCurrency, parseDateParts, parseMoneyCents } from "./values";

/** Pendiente de contrastar con una exportación real anonimizada del cliente (docs/LAUNCH-PLAN.md §2.3). */
export const SHOPIFY_VERIFIED = false as const;

export const SHOPIFY_PARSER_VERSION = "shopify-orders-1";

const UNPAID_STATUSES = new Set(["pending", "authorized", "voided", "expired"]);

/** Campo canónico -> cabeceras normalizadas, por prioridad. Es la ÚNICA lista de columnas que se leen. */
export const SHOPIFY_HEADER_MAP = {
  /** Solo para reconocer el formato: el valor del pedido no se lee nunca. */
  name: ["name"],
  status: ["financial_status"],
  date: ["paid_at", "created_at"],
  currency: ["currency"],
  subtotal: ["subtotal"],
  shipping: ["shipping"],
  taxes: ["taxes"],
  total: ["total"],
  refunded: ["refunded_amount"],
  canceled: ["canceled_at", "cancelled_at"],
  country: ["shipping_country", "billing_country"],
} as const satisfies Record<string, readonly string[]>;

const SIGNATURE = ["name", "subtotal"] as const;
const REQUIRED = ["name", "subtotal", "currency", "country", "date"] as const;

/** round(a * b / c) con enteros grandes exactos (a*b puede pasar de 2^53). */
function mulDivRound(a: number, b: number, c: number): number {
  const num = BigInt(a) * BigInt(b);
  const den = BigInt(c);
  return Number((2n * num + den) / (2n * den));
}

function amount(raw: string): number | null {
  if (raw === "") return 0;
  const v = parseMoneyCents(raw);
  return v === null || Math.abs(v) > MAX_ROW_CENTS ? null : v;
}

function makeMapper(cols: Columns, opts: SalesImportOptions): RowMapper {
  const includeVat = opts.pricesIncludeVat === true;
  const hasTaxes = cols.has("taxes");
  const hasRefunded = cols.has("refunded");
  return (cells) => {
    // Las líneas adicionales de un pedido no traen importes de pedido: no son pedidos.
    const rawSubtotal = cols.get(cells, "subtotal");
    if (rawSubtotal === "") return { skip: "line_item_row" };
    if (cols.get(cells, "canceled") !== "") return { skip: "cancelled" };
    if (UNPAID_STATUSES.has(cols.get(cells, "status").toLowerCase())) return { skip: "unpaid" };

    const rawDate = cols.get(cells, "date");
    if (rawDate === "") return { skip: "missing_date" };
    const date = parseDateParts(rawDate);
    if (!date) return { skip: "bad_date" };

    const rawCountry = cols.get(cells, "country");
    if (rawCountry === "") return { skip: "missing_country" };
    const country = parseCountry(rawCountry);
    if (!country) return { skip: "bad_country" };

    const rawCurrency = cols.get(cells, "currency");
    if (rawCurrency === "") return { skip: "missing_currency" };
    const currency = parseCurrency(rawCurrency);
    if (!currency) return { skip: "bad_currency" };

    const subtotal = amount(rawSubtotal);
    const shipping = amount(cols.get(cells, "shipping"));
    const taxes = hasTaxes ? amount(cols.get(cells, "taxes")) : undefined;
    const total = amount(cols.get(cells, "total"));
    const refunded = hasRefunded ? amount(cols.get(cells, "refunded")) : 0;
    if (subtotal === null || shipping === null || taxes === null || total === null || refunded === null) return { skip: "bad_amount" };

    // Ningún importe de un pedido puede ser negativo (tampoco el reembolso): se descarta en vez de ignorarlo.
    if (subtotal < 0 || shipping < 0 || (taxes !== undefined && taxes < 0) || total < 0 || refunded < 0) return { skip: "bad_amount" };

    const tax = taxes;
    const net = subtotal + shipping - (includeVat ? (tax ?? 0) : 0);
    if (net < 0 || net > MAX_ROW_CENTS) return { skip: "bad_amount" };

    // Shopify no informa del comprador (B2B) ni del país de salida; el IVA lo cobra el vendedor, no un mercado.
    const base = { arrivalCountry: country, date, currency, customer: "unknown", collectedBy: "seller" } as const;
    const contributions: Contribution[] = [{ ...base, netCents: net, ...(tax !== undefined ? { vatCents: tax } : {}) }];
    const warnings: ImportWarning[] = [];

    if (refunded > 0) {
      const gross = total > 0 ? total : net + (tax ?? 0);
      if (gross > 0) {
        const refundNet = Math.min(net, mulDivRound(refunded, net, gross));
        const refundTax = tax === undefined ? undefined : Math.min(tax, mulDivRound(refunded, tax, gross));
        contributions.push({ ...base, sameRow: true, netCents: -refundNet, ...(refundTax !== undefined ? { vatCents: -refundTax } : {}) });
        warnings.push("refund_month_approximate");
      }
    }
    return { contributions, warnings };
  };
}

export const SHOPIFY_SPEC: SourceSpec = {
  source: "shopify_orders",
  parserVersion: SHOPIFY_PARSER_VERSION,
  headerMap: SHOPIFY_HEADER_MAP,
  signature: SIGNATURE,
  required: REQUIRED,
  staticWarnings(cols) {
    // Shopify no informa de si el comprador es una empresa con número de IVA.
    const w: ImportWarning[] = ["b2b_unknown"];
    if (!cols.has("taxes")) w.push("tax_column_missing");
    return w;
  },
  validate(cols, opts) {
    // Con precios con IVA incluido la base sale de restar los impuestos: sin la columna no se puede calcular.
    return opts.pricesIncludeVat === true && !cols.has("taxes") ? SHOPIFY_HEADER_MAP.taxes[0] : null;
  },
  makeMapper,
};

/** Lee una exportación de pedidos de Shopify (CSV) y devuelve solo agregados. */
export function readShopifyOrders(input: CsvInput, opts: SalesImportOptions = {}, hooks?: ImportTestHooks): Promise<ImportResult> {
  return runSalesImport(input, [SHOPIFY_SPEC], opts, hooks);
}
