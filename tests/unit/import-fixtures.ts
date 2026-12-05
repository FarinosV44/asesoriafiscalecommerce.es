/**
 * Fixtures SINTÉTICOS de las importaciones de ventas: todo inventado, ningún dato real. Los valores personales llevan el
 * prefijo `FAKEPII_` para que las pruebas puedan comprobar que no sobreviven en ninguna salida.
 */

export const PII_MARK = "FAKEPII_";

export function csvLine(cells: readonly string[], delimiter: string): string {
  return cells
    .map((c) => (c.includes(delimiter) || c.includes('"') || c.includes("\n") ? `"${c.replace(/"/g, '""')}"` : c))
    .join(delimiter);
}

export function toCsv(header: readonly string[], rows: ReadonlyArray<Record<string, string>>, delimiter: string, eol = "\r\n"): string {
  return [csvLine(header, delimiter), ...rows.map((r) => csvLine(header.map((h) => r[h] ?? ""), delimiter))].join(eol) + eol;
}

/* ---------------------------------- Amazon ---------------------------------- */

export const AMAZON_HEADER = [
  "UNIQUE_ACCOUNT_IDENTIFIER",
  "ACTIVITY_PERIOD",
  "SALES_CHANNEL",
  "MARKETPLACE",
  "PROGRAM_TYPE",
  "TRANSACTION_TYPE",
  "TRANSACTION_EVENT_ID",
  "ACTIVITY_TRANSACTION_ID",
  "TAX_CALCULATION_DATE",
  "TRANSACTION_COMPLETE_DATE",
  "SELLER_SKU",
  "ASIN",
  "ITEM_DESCRIPTION",
  "QTY",
  "TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL",
  "TOTAL_ACTIVITY_VALUE_VAT_AMT",
  "TRANSACTION_CURRENCY_CODE",
  "SALE_DEPART_COUNTRY",
  "SALE_ARRIVAL_COUNTRY",
  "ARRIVAL_ADDRESS",
  "ARRIVAL_CITY",
  "ARRIVAL_POST_CODE",
  "BUYER_NAME",
  "BUYER_VAT_NUMBER",
  "SUPPLIER_NAME",
  "VAT_INV_NUMBER",
  "INVOICE_URL",
  "TAX_REPORTING_SCHEME",
  "TAX_COLLECTION_RESPONSIBILITY",
] as const;

export type AmazonRow = Partial<Record<(typeof AMAZON_HEADER)[number], string>>;

let seq = 0;
export function amazonRow(over: AmazonRow = {}): AmazonRow {
  seq += 1;
  return {
    UNIQUE_ACCOUNT_IDENTIFIER: `${PII_MARK}ACCOUNT_${seq}`,
    ACTIVITY_PERIOD: "2026-01",
    SALES_CHANNEL: "amazon.de",
    MARKETPLACE: "amazon.de",
    PROGRAM_TYPE: "Amazon FBA",
    TRANSACTION_TYPE: "SALE",
    TRANSACTION_EVENT_ID: `${PII_MARK}EVT_${seq}`,
    ACTIVITY_TRANSACTION_ID: `${PII_MARK}ACT_${seq}`,
    TAX_CALCULATION_DATE: "15-01-2026",
    TRANSACTION_COMPLETE_DATE: "16-01-2026",
    SELLER_SKU: `${PII_MARK}SKU_${seq}`,
    ASIN: `${PII_MARK}ASIN${seq}`,
    ITEM_DESCRIPTION: `${PII_MARK}Invented widget ${seq}`,
    QTY: "1",
    TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "100.00",
    TOTAL_ACTIVITY_VALUE_VAT_AMT: "19.00",
    TRANSACTION_CURRENCY_CODE: "EUR",
    SALE_DEPART_COUNTRY: "ES",
    SALE_ARRIVAL_COUNTRY: "DE",
    ARRIVAL_ADDRESS: `${PII_MARK}1 Invented Street`,
    ARRIVAL_CITY: `${PII_MARK}Faketown`,
    ARRIVAL_POST_CODE: `${PII_MARK}00000`,
    BUYER_NAME: `${PII_MARK}Jane Doe ${seq}`,
    BUYER_VAT_NUMBER: "",
    SUPPLIER_NAME: `${PII_MARK}Fake Supplier`,
    VAT_INV_NUMBER: `${PII_MARK}INV-${seq}`,
    INVOICE_URL: `https://invalid.example/${PII_MARK}inv`,
    TAX_REPORTING_SCHEME: "REGULAR",
    TAX_COLLECTION_RESPONSIBILITY: "SELLER",
    ...over,
  };
}

export function amazonCsv(rows: AmazonRow[], opts: { header?: readonly string[]; delimiter?: string } = {}): string {
  return toCsv(opts.header ?? AMAZON_HEADER, rows as Array<Record<string, string>>, opts.delimiter ?? "\t");
}

/* ---------------------------------- Shopify --------------------------------- */

export const SHOPIFY_HEADER = [
  "Name",
  "Email",
  "Financial Status",
  "Paid at",
  "Fulfillment Status",
  "Created at",
  "Currency",
  "Subtotal",
  "Shipping",
  "Taxes",
  "Total",
  "Discount Code",
  "Discount Amount",
  "Refunded Amount",
  "Canceled at",
  "Lineitem name",
  "Lineitem requires shipping",
  "Billing Name",
  "Billing Street",
  "Billing City",
  "Billing Zip",
  "Billing Country",
  "Shipping Name",
  "Shipping Street",
  "Shipping City",
  "Shipping Zip",
  "Shipping Country",
  "Phone",
  "Notes",
  "Note Attributes",
  "Tags",
  "Payment Reference",
  "Employee",
] as const;

export type ShopifyRow = Partial<Record<(typeof SHOPIFY_HEADER)[number], string>>;

let orderSeq = 0;
export function shopifyOrder(over: ShopifyRow = {}): ShopifyRow {
  orderSeq += 1;
  return {
    Name: `#${PII_MARK}${1000 + orderSeq}`,
    Email: `${PII_MARK}buyer${orderSeq}@invalid.example`,
    "Financial Status": "paid",
    "Paid at": "2026-02-10 10:30:00 +0100",
    "Created at": "2026-02-10 10:29:00 +0100",
    Currency: "EUR",
    Subtotal: "80.00",
    Shipping: "10.00",
    Taxes: "0.00",
    Total: "90.00",
    "Discount Amount": "0.00",
    "Refunded Amount": "0.00",
    "Lineitem name": `${PII_MARK}Invented item`,
    "Lineitem requires shipping": "true",
    "Billing Name": `${PII_MARK}Billing Person`,
    "Billing Street": `${PII_MARK}2 Fake Road`,
    "Billing City": `${PII_MARK}Nowhere`,
    "Billing Zip": `${PII_MARK}11111`,
    "Billing Country": "FR",
    "Shipping Name": `${PII_MARK}Shipping Person`,
    "Shipping Street": `${PII_MARK}3 Fake Road`,
    "Shipping City": `${PII_MARK}Elsewhere`,
    "Shipping Zip": `${PII_MARK}22222`,
    "Shipping Country": "FR",
    Phone: `${PII_MARK}+00 000 000`,
    Notes: `${PII_MARK}note`,
    "Note Attributes": `${PII_MARK}attr`,
    Tags: `${PII_MARK}tag`,
    "Payment Reference": `${PII_MARK}ref`,
    Employee: `${PII_MARK}staff`,
    ...over,
  };
}

/** Segunda y siguientes líneas de un pedido: repiten el nombre y NO traen importes de pedido. */
export function shopifyLineRow(order: ShopifyRow): ShopifyRow {
  return { Name: order.Name, "Lineitem name": `${PII_MARK}Second item`, "Lineitem requires shipping": "true" };
}

export function shopifyCsv(rows: ShopifyRow[], opts: { header?: readonly string[]; delimiter?: string } = {}): string {
  return toCsv(opts.header ?? SHOPIFY_HEADER, rows as Array<Record<string, string>>, opts.delimiter ?? ",");
}
