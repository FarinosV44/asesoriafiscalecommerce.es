/**
 * IMPORT-UI: del lector de Amazon o de Shopify al modelo que guarda D7 (un importe en euros por mes y país de destino). Fixtures sintéticos de
 * `import-fixtures.ts`: todo inventado y cada dato personal lleva el prefijo FAKEPII_ para comprobar que no sobrevive en ninguna salida.
 */
import { describe, expect, it } from "vitest";
import { previewOf, toCommitPayload } from "@/lib/import/commit-rows";
import { readAmazonVtr } from "@/lib/import/amazon-vtr";
import { readShopifyOrders } from "@/lib/import/shopify-orders";
import type { ImportSuccess } from "@/lib/import/types";
import { AMAZON_HEADER, amazonCsv, amazonRow, PII_MARK, shopifyCsv, shopifyOrder } from "./import-fixtures";

async function amazon(rows: Parameters<typeof amazonCsv>[0]): Promise<ImportSuccess> {
  const r = await readAmazonVtr(amazonCsv(rows));
  if (!r.ok) throw new Error(r.code);
  return r;
}
async function shopify(rows: Parameters<typeof shopifyCsv>[0], opts: Parameters<typeof readShopifyOrders>[1] = {}): Promise<ImportSuccess> {
  const r = await readShopifyOrders(shopifyCsv(rows), opts);
  if (!r.ok) throw new Error(r.code);
  return r;
}
const FEB = { TAX_CALCULATION_DATE: "05-02-2026", TRANSACTION_COMPLETE_DATE: "06-02-2026" };

describe("Amazon: del informe de transacciones de IVA al contador", () => {
  const rows = () => [
    amazonRow(), // ES → DE, 100,00
    amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "50.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "9.50" }), // ES → DE, 50,00
    amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "20.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "3.80" }), // devolución DE: resta
    amazonRow({ ...FEB, SALE_ARRIVAL_COUNTRY: "FR", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "6.00" }), // ES → FR en febrero
    amazonRow({ SALE_ARRIVAL_COUNTRY: "IT", BUYER_VAT_NUMBER: `${PII_MARK}IT00000000000` }), // a una empresa
    amazonRow({ SALE_ARRIVAL_COUNTRY: "US", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0.00" }), // exportación
    amazonRow({ TRANSACTION_TYPE: "FC_TRANSFER", SALE_ARRIVAL_COUNTRY: "DE" }), // traspaso entre almacenes propios
    amazonRow({ TRANSACTION_CURRENCY_CODE: "GBP" }), // otra moneda
    amazonRow({ SALE_ARRIVAL_COUNTRY: "ES" }), // en el propio país de la empresa
    amazonRow({ TAX_REPORTING_SCHEME: "DEEMED_RESELLER", TAX_COLLECTION_RESPONSIBILITY: "MARKETPLACE" }), // proveedor presunto
  ];

  it("suma ventas y resta devoluciones por mes y país, y deja fuera con su motivo lo que no cuenta para el umbral", async () => {
    const r = toCommitPayload(await amazon(rows()), { ownCountry: "ES" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.source).toBe("amazon_vtr");
    expect(r.payload.rows).toEqual([
      { year: 2026, month: 1, destination_country: "DE", net_amount_cents: 13_000 },
      { year: 2026, month: 2, destination_country: "FR", net_amount_cents: 3_000 },
    ]);
    expect(r.payload.skipped).toMatchObject({ b2b_excluded: 1, not_distance_sale: 2, currency_not_eur: 1, own_country: 1, deemed_supplier: 1 });
    // 10 filas leídas y usadas por el lector; 6 quedan fuera: cuentan 4.
    expect(r.payload.rowsRead).toBe(10);
    expect(r.payload.rowsUsed).toBe(4);
    expect(r.payload.periods).toEqual(["2026-01", "2026-02"]);
  });

  it("sin país de establecimiento no se puede dejar fuera el propio país: se guarda y ossThreshold decide; con él, se descarta", async () => {
    const sale = [amazonRow({ SALE_DEPART_COUNTRY: "DE", SALE_ARRIVAL_COUNTRY: "ES" })];
    const without = toCommitPayload(await amazon(sale), {});
    expect(without.ok && without.payload.rows).toEqual([{ year: 2026, month: 1, destination_country: "ES", net_amount_cents: 10_000 }]);
    expect(toCommitPayload(await amazon(sale), { ownCountry: "ES" })).toEqual({ ok: false, code: "no_usable_rows" });
  });

  it("solo ventas que no cuentan: no hay nada que guardar (no_usable_rows)", async () => {
    const r = toCommitPayload(await amazon([amazonRow({ SALE_ARRIVAL_COUNTRY: "US" }), amazonRow({ TRANSACTION_CURRENCY_CODE: "GBP" })]), { ownCountry: "ES" });
    expect(r).toEqual({ ok: false, code: "no_usable_rows" });
  });

  it("más devoluciones que ventas en un mes y país: no se guarda (suelo en cero, como el CSV genérico)", async () => {
    const r = toCommitPayload(await amazon([amazonRow({ TRANSACTION_TYPE: "REFUND" }), amazonRow({ ...FEB })]), { ownCountry: "ES" });
    expect(r.ok && r.payload.rows).toEqual([{ year: 2026, month: 2, destination_country: "DE", net_amount_cents: 10_000 }]);
    expect(r.ok && r.payload.skipped.negative_total).toBe(1);
  });

  it("no hay ningún dato personal en el resultado: ni en las filas, ni en los motivos, ni en el resumen", async () => {
    const r = toCommitPayload(await amazon(rows()), { ownCountry: "ES" });
    expect(JSON.stringify(r)).not.toContain(PII_MARK);
    expect(r.ok && JSON.stringify(previewOf(r.payload.rows))).not.toContain(PII_MARK);
  });
});

describe("Shopify: de la exportación de pedidos al contador", () => {
  it("cuenta el subtotal más el envío por país de envío y mes, deja fuera el propio país y otras monedas", async () => {
    const r = toCommitPayload(
      await shopify([
        shopifyOrder(), // FR, 80 + 10
        shopifyOrder({ "Shipping Country": "DE", Subtotal: "40.00", Shipping: "0.00", Total: "40.00" }),
        shopifyOrder({ "Shipping Country": "ES" }), // el propio país
        shopifyOrder({ Currency: "USD" }),
        shopifyOrder({ "Financial Status": "pending" }), // sin pagar: lo descarta el lector
      ]),
      { ownCountry: "ES" },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.source).toBe("shopify_orders");
    expect(r.payload.rows).toEqual([
      { year: 2026, month: 2, destination_country: "DE", net_amount_cents: 4_000 },
      { year: 2026, month: 2, destination_country: "FR", net_amount_cents: 9_000 },
    ]);
    expect(r.payload.skipped).toMatchObject({ own_country: 1, currency_not_eur: 1, unpaid: 1 });
    expect(r.payload.rowsUsed).toBe(2);
  });

  it("con precios con IVA incluido se resta el IVA del archivo", async () => {
    const order = shopifyOrder({ Subtotal: "121.00", Shipping: "0.00", Taxes: "21.00", Total: "121.00" });
    const incl = toCommitPayload(await shopify([order], { pricesIncludeVat: true }), { ownCountry: "ES" });
    const excl = toCommitPayload(await shopify([order]), { ownCountry: "ES" });
    expect(incl.ok && incl.payload.rows[0]?.net_amount_cents).toBe(10_000);
    expect(excl.ok && excl.payload.rows[0]?.net_amount_cents).toBe(12_100);
  });

  it("ningún nombre, correo, dirección, teléfono ni número de pedido llega al resultado", async () => {
    const r = toCommitPayload(await shopify([shopifyOrder(), shopifyOrder({ "Shipping Country": "DE" })]), { ownCountry: "ES" });
    expect(JSON.stringify(r)).not.toContain(PII_MARK);
    expect(r.ok && JSON.stringify(previewOf(r.payload.rows))).not.toContain(PII_MARK);
  });
});

describe("previewOf: totales por país y por mes", () => {
  it("suma, ordena los países de mayor a menor y los meses de más antiguo a más reciente", () => {
    const p = previewOf([
      { year: 2026, month: 2, destination_country: "FR", net_amount_cents: 100 },
      { year: 2026, month: 1, destination_country: "DE", net_amount_cents: 500 },
      { year: 2026, month: 2, destination_country: "DE", net_amount_cents: 250 },
    ]);
    expect(p.totalCents).toBe(850);
    expect(p.byCountry).toEqual([{ country: "DE", cents: 750 }, { country: "FR", cents: 100 }]);
    expect(p.byMonth).toEqual([{ period: "2026-01", cents: 500 }, { period: "2026-02", cents: 350 }]);
  });
  it("sin filas, todo a cero", () => {
    expect(previewOf([])).toEqual({ totalCents: 0, byCountry: [], byMonth: [] });
  });
});

describe("el CSV genérico no cambia", () => {
  it("un resultado genérico con otra moneda sigue siendo un fallo del lector (bad_input)", () => {
    const r = toCommitPayload({
      ok: true, source: "csv_generic", parserVersion: "csv-generic-1", periods: ["2026-01"], partialPeriods: [], fileBytes: 1, fileSha256: "a".repeat(64), rowsRead: 1, rowsUsed: 1, skipped: {}, warnings: [],
      aggregates: [{ period: "2026-01", arrivalCountry: "DE", source: "csv_generic", netCents: 100, currency: "GBP" }],
    });
    expect(r).toEqual({ ok: false, code: "bad_input" });
  });
});

describe("revisión de seguridad de IMPORT-UI: avisos y orden de las exclusiones", () => {
  it("M1: una venta que sale de otro Estado de la UE se guarda, se cuenta y deja un aviso (el umbral puede no aplicar, art. 73 LIVA)", async () => {
    const r = toCommitPayload(
      await amazon([
        amazonRow(), // ES → DE, sale del propio país
        amazonRow({ SALE_DEPART_COUNTRY: "PL", SALE_ARRIVAL_COUNTRY: "DE" }), // PL → DE: stock en Polonia
        amazonRow({ SALE_DEPART_COUNTRY: "PL", SALE_ARRIVAL_COUNTRY: "FR" }),
        amazonRow({ SALE_DEPART_COUNTRY: "GB", SALE_ARRIVAL_COUNTRY: "DE" }), // fuera de la UE: es una importación, no este aviso
      ]),
      { ownCountry: "ES" },
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.notes.departure_other_eu).toBe(2);
    // Las filas con salida desde Polonia SÍ cuentan en los totales.
    expect(r.payload.rows.find((x) => x.destination_country === "FR")?.net_amount_cents).toBe(10_000);
    expect(r.payload.rows.find((x) => x.destination_country === "DE")?.net_amount_cents).toBe(20_000);
  });

  it("M1: sin país de establecimiento no se puede saber si la salida es de otro Estado; sin salida desde otro Estado no hay aviso", async () => {
    const unknown = toCommitPayload(await amazon([amazonRow({ SALE_DEPART_COUNTRY: "PL" })]), {});
    expect(unknown.ok && unknown.payload.notes.departure_other_eu).toBeUndefined();
    const own = toCommitPayload(await amazon([amazonRow(), amazonRow({ SALE_ARRIVAL_COUNTRY: "FR" })]), { ownCountry: "ES" });
    expect(own.ok && own.payload.notes.departure_other_eu).toBeUndefined();
    const shop = toCommitPayload(await shopify([shopifyOrder()]), { ownCountry: "ES" });
    expect(shop.ok && shop.payload.notes).toEqual({});
  });

  it("L2: una venta a una empresa en otra moneda se cuenta como venta a empresa, no como «moneda que no es euro» (esa sí avisa)", async () => {
    const r = toCommitPayload(
      await amazon([
        amazonRow(),
        amazonRow({ TRANSACTION_CURRENCY_CODE: "GBP", BUYER_VAT_NUMBER: `${PII_MARK}VAT1` }), // empresa en libras
        amazonRow({ TRANSACTION_CURRENCY_CODE: "GBP", SALE_ARRIVAL_COUNTRY: "US", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0.00" }), // exportación en libras
        amazonRow({ TRANSACTION_CURRENCY_CODE: "GBP" }), // venta normal en libras: esta sí es moneda
      ]),
      { ownCountry: "ES" },
    );
    expect(r.ok && r.payload.skipped).toMatchObject({ b2b_excluded: 1, not_distance_sale: 1, currency_not_eur: 1 });
  });

  it("L4: lo que cobra el mercado se deja fuera como proveedor presunto al importar, aunque el esquema no diga «DEEMED»", async () => {
    const r = toCommitPayload(await amazon([amazonRow(), amazonRow({ TAX_COLLECTION_RESPONSIBILITY: "MARKETPLACE", SALE_ARRIVAL_COUNTRY: "IT" })]), { ownCountry: "ES" });
    expect(r.ok && r.payload.skipped).toMatchObject({ deemed_supplier: 1 });
    expect(r.ok && r.payload.rows.map((x) => x.destination_country)).toEqual(["DE"]);
    expect(r.ok && r.payload.notes.collection_unknown).toBeUndefined();
  });

  it("L4: si no se sabe quién cobra el IVA (sin la columna), las filas se guardan y se anota para que la estimación lo avise", async () => {
    const header = AMAZON_HEADER.filter((h) => h !== "TAX_COLLECTION_RESPONSIBILITY");
    const read = await readAmazonVtr(amazonCsv([amazonRow(), amazonRow({ SALE_ARRIVAL_COUNTRY: "FR" })], { header }));
    if (!read.ok) throw new Error(read.code);
    const r = toCommitPayload(read, { ownCountry: "ES" });
    expect(r.ok && r.payload.notes.collection_unknown).toBe(2);
  });

  it("M2: RETURN no resta (solo el REFUND): una venta, su reembolso y su devolución dejan 70,00", async () => {
    const r = toCommitPayload(
      await amazon([
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "100.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "19.00" }),
        amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "5.70" }),
        amazonRow({ TRANSACTION_TYPE: "RETURN", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "5.70" }),
      ]),
      { ownCountry: "ES" },
    );
    expect(r.ok && r.payload.rows).toEqual([{ year: 2026, month: 1, destination_country: "DE", net_amount_cents: 7_000 }]);
    expect(r.ok && r.payload.skipped).toMatchObject({ transaction_type_other: 1 });
  });

  it("L6: el mismo archivo de Shopify con «los precios incluyen IVA» tiene otra huella (no es un duplicado) y sin la opción conserva la de siempre", async () => {
    // El mismo texto de archivo las tres veces (shopifyOrder numera los pedidos: otro pedido sería otro archivo).
    const csv = shopifyCsv([shopifyOrder()]);
    const read = async (opts: Parameters<typeof readShopifyOrders>[1]) => {
      const r = await readShopifyOrders(csv, opts);
      if (!r.ok) throw new Error(r.code);
      return r;
    };
    const plain = await read({});
    const again = await read({});
    const withVat = await read({ pricesIncludeVat: true });
    expect(again.fileSha256).toBe(plain.fileSha256);
    expect(withVat.fileSha256).not.toBe(plain.fileSha256);
    expect(withVat.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
