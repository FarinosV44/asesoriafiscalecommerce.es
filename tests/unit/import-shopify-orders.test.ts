import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { SHOPIFY_HEADER_MAP, SHOPIFY_VERIFIED, readShopifyOrders } from "@/lib/import/shopify-orders";
import type { ImportFailure, ImportSuccess } from "@/lib/import/types";
import { PII_MARK, SHOPIFY_HEADER, amazonCsv, amazonRow, shopifyCsv, shopifyLineRow, shopifyOrder } from "./import-fixtures";

async function ok(text: string, opts?: Parameters<typeof readShopifyOrders>[1], hooks?: Parameters<typeof readShopifyOrders>[2]): Promise<ImportSuccess> {
  const r = await readShopifyOrders(text, opts, hooks);
  if (!r.ok) throw new Error(`expected success, got ${r.code}`);
  return r;
}
async function fail(text: string, opts?: Parameters<typeof readShopifyOrders>[1], hooks?: Parameters<typeof readShopifyOrders>[2]): Promise<ImportFailure> {
  const r = await readShopifyOrders(text, opts, hooks);
  if (r.ok) throw new Error("expected failure");
  return r;
}

describe("Shopify: mapa de cabeceras", () => {
  it("está marcado como no verificado con una exportación real", () => {
    expect(SHOPIFY_VERIFIED).toBe(false);
  });
  it("la lista blanca no contiene ninguna columna personal ni el identificador del pedido", () => {
    const all = Object.values(SHOPIFY_HEADER_MAP).flat();
    for (const pii of ["email", "billing_name", "shipping_name", "shipping_street", "billing_street", "phone", "notes", "note_attributes", "tags", "payment_reference", "employee", "billing_company", "lineitem_name", "discount_code"]) {
      expect(all).not.toContain(pii);
    }
  });
});

describe("readShopifyOrders: agregados", () => {
  it("suma subtotal más envío por país de envío y mes de pago", async () => {
    const r = await ok(
      shopifyCsv([
        shopifyOrder(),
        shopifyOrder({ Subtotal: "20.00", Shipping: "0.00", Total: "20.00" }),
        shopifyOrder({ "Shipping Country": "DE", "Billing Country": "FR", Subtotal: "40.00", Shipping: "5.00" }),
        shopifyOrder({ "Paid at": "2026-03-01 00:00:10 +0100", Subtotal: "10.00", Shipping: "0.00" }),
      ]),
    );
    expect(r.source).toBe("shopify_orders");
    expect(r.periods).toEqual(["2026-02", "2026-03"]);
    expect(r.aggregates).toEqual([
      { period: "2026-02", arrivalCountry: "DE", source: "shopify_orders", customer: "unknown", collectedBy: "seller", netCents: 4500, currency: "EUR", vatCents: 0, txCount: 1 },
      { period: "2026-02", arrivalCountry: "FR", source: "shopify_orders", customer: "unknown", collectedBy: "seller", netCents: 11000, currency: "EUR", vatCents: 0, txCount: 2 },
      { period: "2026-03", arrivalCountry: "FR", source: "shopify_orders", customer: "unknown", collectedBy: "seller", netCents: 1000, currency: "EUR", vatCents: 0, txCount: 1 },
    ]);
    expect(r.warnings).toContain("b2b_unknown");
    expect(r.aggregates.every((a) => a.customer === "unknown" && a.scheme === undefined && a.departureCountry === undefined)).toBe(true);
  });

  it("las líneas de pedido sin importes de pedido no cuentan como pedidos y no duplican importes", async () => {
    const order = shopifyOrder();
    const r = await ok(shopifyCsv([order, shopifyLineRow(order), shopifyLineRow(order)]));
    expect(r.rowsRead).toBe(3);
    expect(r.rowsUsed).toBe(1);
    expect(r.skipped).toEqual({ line_item_row: 2 });
    expect(r.aggregates[0]).toMatchObject({ netCents: 9000, txCount: 1 });
  });

  it("usa el país de facturación si falta el de envío, y la fecha de creación si falta la de pago; admite nombres de país", async () => {
    const r = await ok(
      shopifyCsv([
        shopifyOrder({ "Shipping Country": "", "Billing Country": "Germany", "Paid at": "", "Created at": "2026-04-02 08:00:00 +0200" }),
        shopifyOrder({ "Shipping Country": "", "Billing Country": "" }),
      ]),
    );
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0]).toMatchObject({ arrivalCountry: "DE", period: "2026-04" });
    expect(r.skipped).toEqual({ missing_country: 1 });
  });

  it("IVA cobrado: precios sin IVA suman subtotal y envío, y taxCents sale de Taxes", async () => {
    const r = await ok(shopifyCsv([shopifyOrder({ Subtotal: "100.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00" })]));
    expect(r.aggregates[0]).toMatchObject({ netCents: 10000, vatCents: 2100 });
  });

  it("precios con IVA incluido: la base es subtotal más envío menos impuestos", async () => {
    const r = await ok(shopifyCsv([shopifyOrder({ Subtotal: "121.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00" })]), { pricesIncludeVat: true });
    expect(r.aggregates[0]).toMatchObject({ netCents: 10000, vatCents: 2100 });
  });

  it("precios con IVA incluido sin columna Taxes: faltan columnas", async () => {
    const header = SHOPIFY_HEADER.filter((h) => h !== "Taxes");
    const f = await fail(shopifyCsv([shopifyOrder()], { header }), { pricesIncludeVat: true });
    expect(f.code).toBe("missing_columns");
    expect(f.message).toContain("taxes");
    const r = await ok(shopifyCsv([shopifyOrder()], { header }));
    expect(r.aggregates[0].vatCents).toBeUndefined();
    expect(r.warnings).toContain("tax_column_missing");
  });

  it("reembolsos: restan con signo del mismo grupo, en proporción, y se avisa del mes aproximado", async () => {
    const r = await ok(shopifyCsv([shopifyOrder({ Subtotal: "100.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00", "Refunded Amount": "60.50" })]));
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0]).toMatchObject({ arrivalCountry: "FR", period: "2026-02", netCents: 10000 - 5000, vatCents: 2100 - 1050, txCount: 1 });
    expect(r.rowsUsed).toBe(1);
    expect(r.warnings).toContain("refund_month_approximate");
  });

  it("un reembolso mayor que el pedido se limita al pedido (el saldo queda en cero)", async () => {
    const r = await ok(shopifyCsv([shopifyOrder({ Subtotal: "100.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00", "Refunded Amount": "500.00" })]));
    expect(r.aggregates[0]).toMatchObject({ netCents: 0, vatCents: 0 });
  });

  it("sin reembolso, el grupo suma el pedido completo y no hay aviso", async () => {
    const r = await ok(shopifyCsv([shopifyOrder()]));
    expect(r.aggregates[0].netCents).toBe(9000);
    expect(r.warnings).not.toContain("refund_month_approximate");
  });

  it("descarta pedidos cancelados (con las dos grafías de la cabecera) y no pagados", async () => {
    const r = await ok(
      shopifyCsv([
        shopifyOrder(),
        shopifyOrder({ "Canceled at": "2026-02-11 09:00:00 +0100" }),
        shopifyOrder({ "Financial Status": "pending", "Paid at": "" }),
        shopifyOrder({ "Financial Status": "voided" }),
        shopifyOrder({ "Financial Status": "partially_refunded", "Refunded Amount": "10.00" }),
      ]),
    );
    expect(r.skipped).toEqual({ cancelled: 1, unpaid: 2 });
    expect(r.rowsUsed).toBe(2);
    const alt = await ok(shopifyCsv([shopifyOrder(), shopifyOrder({ "Canceled at": "2026-02-11" })]).replace("Canceled at", "Cancelled at"));
    expect(alt.skipped).toEqual({ cancelled: 1 });
  });

  it("varias monedas conviven y se avisa", async () => {
    const r = await ok(shopifyCsv([shopifyOrder(), shopifyOrder({ Currency: "GBP", "Shipping Country": "GB" }), shopifyOrder({ Currency: "usd", "Shipping Country": "US" })]));
    expect(r.aggregates.map((a) => a.currency).sort()).toEqual(["EUR", "GBP", "USD"]);
    expect(r.warnings).toContain("multiple_currencies");
  });

  it("importes con coma decimal y millares, entre comillas; los mal formados se descartan", async () => {
    const r = await ok(
      shopifyCsv([
        shopifyOrder({ Subtotal: "1.234,56", Shipping: "0,00", Taxes: "0,00" }),
        shopifyOrder({ Subtotal: "1,234.00", Shipping: "0.00" }),
        shopifyOrder({ Subtotal: "12,345" }),
        shopifyOrder({ Subtotal: "abc" }),
        shopifyOrder({ Shipping: "x" }),
      ]),
    );
    expect(r.aggregates[0].netCents).toBe(123456 + 123400);
    expect(r.skipped).toEqual({ bad_amount: 3 });
  });

  it("un reembolso, IVA, envío o subtotal negativos se descartan como bad_amount, no se ignoran", async () => {
    const r = await ok(
      shopifyCsv([
        shopifyOrder(),
        shopifyOrder({ "Refunded Amount": "-5.00" }),
        shopifyOrder({ Taxes: "-1.00" }),
        shopifyOrder({ Shipping: "-1.00" }),
        shopifyOrder({ Subtotal: "-10.00" }),
        shopifyOrder({ Total: "-1.00" }),
      ]),
    );
    expect(r.skipped).toEqual({ bad_amount: 5 });
    expect(r.rowsUsed).toBe(1);
  });

  it("calcula el sha-256 y el tamaño mientras lee", async () => {
    const csv = shopifyCsv([shopifyOrder()]);
    const r = await ok(csv);
    expect(r.fileSha256).toBe(createHash("sha256").update(csv).digest("hex"));
    expect(r.fileBytes).toBe(Buffer.byteLength(csv));
  });

  it("lee un BOM de UTF-8 delante de la cabecera", async () => {
    const r = await readShopifyOrders(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(shopifyCsv([shopifyOrder()]))]));
    expect(r.ok).toBe(true);
  });
});

describe("readShopifyOrders: privacidad", () => {
  it("ninguna columna personal, ni el nombre del pedido, llega a la salida", async () => {
    const orders = [shopifyOrder(), shopifyOrder({ "Refunded Amount": "5.00" })];
    const r = await ok(shopifyCsv([orders[0], shopifyLineRow(orders[0]), orders[1]]));
    const json = JSON.stringify(r);
    expect(json).not.toContain(PII_MARK);
    expect(json).not.toContain("invalid.example");
    expect(json).not.toContain("#");
    for (const a of r.aggregates) {
      expect(Object.keys(a).filter((k) => !["period", "arrivalCountry", "source", "customer", "collectedBy", "netCents", "vatCents", "currency", "txCount"].includes(k))).toEqual([]);
    }
  });

  it("los errores y descartes no repiten nada del archivo, con cadenas de inyección de fórmulas", async () => {
    const evil = "=cmd|' /C calc'!A0";
    const csv = shopifyCsv([
      shopifyOrder({ "Shipping Country": "=HYPERLINK(\"http://invalid.example\")", "Billing Country": "", Email: evil }),
      shopifyOrder({ Currency: "@SUM(1+1)" }),
      shopifyOrder({ Subtotal: "=1+1" }),
      shopifyOrder({ "Paid at": "+1-1-2026", "Created at": "" }),
      shopifyOrder({ "Billing Name": evil, Notes: evil, Tags: "-2+3" }),
    ]);
    const r = await ok(csv);
    const json = JSON.stringify(r);
    for (const bad of ["HYPERLINK", "cmd|", "calc", "SUM(", "=1+1", "invalid.example"]) expect(json).not.toContain(bad);
    expect(r.rowsUsed).toBe(1);
    expect(r.skipped).toEqual({ bad_country: 1, bad_currency: 1, bad_amount: 1, bad_date: 1 });
    const f = await fail(csv.replace("Subtotal", "=EVIL()"));
    expect(JSON.stringify(f)).not.toContain("EVIL");
  });
});

describe("readShopifyOrders: formato y errores", () => {
  it("rechaza un informe de Amazon como formato desconocido, sin citar sus cabeceras", async () => {
    const f = await fail(amazonCsv([amazonRow()]));
    expect(f.code).toBe("unknown_format");
    expect(f.message).not.toContain("TRANSACTION");
  });

  it("nombra solo columnas propias cuando faltan obligatorias", async () => {
    const header = SHOPIFY_HEADER.filter((h) => h !== "Currency" && h !== "Shipping Country" && h !== "Billing Country");
    const f = await fail(shopifyCsv([shopifyOrder()], { header }));
    expect(f.code).toBe("missing_columns");
    expect(f.message).toContain("currency");
    expect(f.message).toContain("shipping_country");
    expect(f.message).not.toContain(PII_MARK);
  });

  it("funciona solo con Billing Country si no hay Shipping Country", async () => {
    const header = SHOPIFY_HEADER.filter((h) => h !== "Shipping Country");
    const r = await ok(shopifyCsv([shopifyOrder()], { header }));
    expect(r.aggregates[0].arrivalCountry).toBe("FR");
  });

  it("no hay filas utilizables", async () => {
    expect((await fail(shopifyCsv([]))).code).toBe("no_usable_rows");
    expect((await fail(shopifyCsv([shopifyOrder({ "Canceled at": "2026-01-01" })]))).code).toBe("no_usable_rows");
  });

  it("aplica los límites de tamaño y filas mientras lee", async () => {
    const csv = shopifyCsv([shopifyOrder(), shopifyOrder(), shopifyOrder()]);
    expect((await fail(csv, undefined, { maxRows: 2 })).code).toBe("too_many_rows");
    expect((await fail(csv, undefined, { maxBytes: 300 })).code).toBe("file_too_large");
  });

  it("un archivo de 30.000 pedidos se lee y agrega sin acumular filas", async () => {
    const header = SHOPIFY_HEADER.join(",");
    const rowText = (i: number) => {
      const o = shopifyOrder({ "Shipping Country": i % 2 ? "FR" : "DE", Subtotal: "10.00", Shipping: "0.00" });
      return SHOPIFY_HEADER.map((h) => o[h] ?? "").join(",");
    };
    const lines = [header, ...Array.from({ length: 30_000 }, (_, i) => rowText(i))].join("\n");
    const r = await ok(lines);
    expect(r.rowsRead).toBe(30_000);
    expect(r.aggregates).toHaveLength(2);
    expect(r.aggregates[0].netCents).toBe(15_000 * 1000);
  });
});
