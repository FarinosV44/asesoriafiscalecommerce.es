import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AMAZON_HEADER_MAP, AMAZON_VERIFIED, readAmazonVtr } from "@/lib/import/amazon-vtr";
import type { ImportFailure, ImportSuccess } from "@/lib/import/types";
import { AMAZON_HEADER, PII_MARK, amazonCsv, amazonRow, shopifyCsv, shopifyOrder } from "./import-fixtures";

async function ok(text: string, opts?: Parameters<typeof readAmazonVtr>[1], hooks?: Parameters<typeof readAmazonVtr>[2]): Promise<ImportSuccess> {
  const r = await readAmazonVtr(text, opts, hooks);
  if (!r.ok) throw new Error(`expected success, got ${r.code}`);
  return r;
}
async function fail(text: string, opts?: Parameters<typeof readAmazonVtr>[1], hooks?: Parameters<typeof readAmazonVtr>[2]): Promise<ImportFailure> {
  const r = await readAmazonVtr(text, opts, hooks);
  if (r.ok) throw new Error("expected failure");
  return r;
}

describe("Amazon VAT Transactions Report: mapa de cabeceras", () => {
  it("está marcado como no verificado con un informe real", () => {
    expect(AMAZON_VERIFIED).toBe(false);
  });
  it("la lista blanca no contiene ninguna columna personal", () => {
    const all = Object.values(AMAZON_HEADER_MAP).flat().join(" ");
    for (const pii of ["buyer_name", "arrival_address", "arrival_city", "arrival_post_code", "invoice_url", "vat_inv_number", "supplier_name", "item_description", "transaction_event_id", "seller_sku", "asin"]) {
      expect(all).not.toContain(pii);
    }
  });
});

describe("readAmazonVtr: agregados", () => {
  it("suma con signo por periodo, países, clasificación y moneda: el reembolso resta dentro del mismo grupo", async () => {
    const csv = amazonCsv([
      amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "100.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "19.00" }),
      amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "50.50", TOTAL_ACTIVITY_VALUE_VAT_AMT: "9.60" }),
      amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "-20.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "-3.80" }),
      amazonRow({ SALE_ARRIVAL_COUNTRY: "FR", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "10.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "2.00" }),
      amazonRow({ SALE_ARRIVAL_COUNTRY: "GB", TRANSACTION_CURRENCY_CODE: "GBP", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "6.00" }),
      amazonRow({ TAX_CALCULATION_DATE: "02-02-2026", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "7.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "1.33" }),
    ]);
    const r = await ok(csv);
    expect(r.source).toBe("amazon_vtr");
    expect(r.periods).toEqual(["2026-01", "2026-02"]);
    expect(r.aggregates).toHaveLength(4);
    const find = (country: string, period: string) => r.aggregates.find((a) => a.arrivalCountry === country && a.period === period);
    expect(find("DE", "2026-01")).toEqual({
      period: "2026-01",
      arrivalCountry: "DE",
      departureCountry: "ES",
      source: "amazon_vtr",
      scheme: "intra_eu_b2c_distance",
      customer: "b2c",
      collectedBy: "seller",
      netCents: 10000 + 5050 - 2000,
      vatCents: 1900 + 960 - 380,
      currency: "EUR",
      txCount: 3,
    });
    expect(find("FR", "2026-01")).toMatchObject({ netCents: 1000, vatCents: 200, scheme: "intra_eu_b2c_distance" });
    expect(find("GB", "2026-01")).toMatchObject({ netCents: 3000, currency: "GBP", scheme: "export" });
    expect(find("DE", "2026-02")).toMatchObject({ netCents: 700, vatCents: 133 });
    expect(r.warnings).toContain("multiple_currencies");
    expect(r.rowsRead).toBe(6);
    expect(r.rowsUsed).toBe(6);
  });

  it("customer sale de BUYER_VAT_NUMBER (el número no se conserva) y collectedBy de TAX_COLLECTION_RESPONSIBILITY", async () => {
    const csv = amazonCsv([
      amazonRow({ BUYER_VAT_NUMBER: "XX123456789", SALE_ARRIVAL_COUNTRY: "IT" }),
      amazonRow({ BUYER_VAT_NUMBER: "", SALE_ARRIVAL_COUNTRY: "IT" }),
      amazonRow({ TAX_COLLECTION_RESPONSIBILITY: "MARKETPLACE", SALE_ARRIVAL_COUNTRY: "IT" }),
      amazonRow({ TAX_COLLECTION_RESPONSIBILITY: "OTHER", SALE_ARRIVAL_COUNTRY: "IT" }),
    ]);
    const r = await ok(csv);
    const it = r.aggregates.filter((a) => a.arrivalCountry === "IT");
    expect(it).toHaveLength(4);
    expect(it.find((a) => a.customer === "b2b")).toMatchObject({ scheme: "intra_eu_b2b", collectedBy: "seller" });
    expect(it.find((a) => a.collectedBy === "marketplace")).toMatchObject({ customer: "b2c" });
    expect(it.find((a) => a.collectedBy === "unknown")).toBeDefined();
    expect(JSON.stringify(r)).not.toContain("XX123456789");
  });

  it("clasifica por geografía: doméstica, importación, exportación y esquema de proveedor presunto", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow({ SALE_DEPART_COUNTRY: "DE", SALE_ARRIVAL_COUNTRY: "DE" }),
        amazonRow({ SALE_DEPART_COUNTRY: "CN", SALE_ARRIVAL_COUNTRY: "FR" }),
        amazonRow({ SALE_DEPART_COUNTRY: "ES", SALE_ARRIVAL_COUNTRY: "US" }),
        amazonRow({ SALE_DEPART_COUNTRY: "ES", SALE_ARRIVAL_COUNTRY: "NL", TAX_REPORTING_SCHEME: "DEEMED_RESELLER" }),
        amazonRow({ SALE_DEPART_COUNTRY: "", SALE_ARRIVAL_COUNTRY: "PT" }),
      ]),
    );
    const by = (c: string) => r.aggregates.find((a) => a.arrivalCountry === c);
    expect(by("DE")?.scheme).toBe("domestic");
    expect(by("FR")?.scheme).toBe("import");
    expect(by("US")?.scheme).toBe("export");
    expect(by("NL")?.scheme).toBe("deemed_supplier");
    expect(by("PT")?.scheme).toBeUndefined();
    expect(by("PT")?.departureCountry).toBeUndefined();
  });

  it("los traspasos de stock salen con scheme stock_transfer; otros tipos se descartan con su motivo", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow(),
        amazonRow({ TRANSACTION_TYPE: "FC_TRANSFER", SALE_DEPART_COUNTRY: "PL", SALE_ARRIVAL_COUNTRY: "DE" }),
        amazonRow({ TRANSACTION_TYPE: "INBOUND" }),
        amazonRow({ TRANSACTION_TYPE: "COMMINGLING_SELL" }),
      ]),
    );
    expect(r.rowsUsed).toBe(2);
    expect(r.skipped).toEqual({ transaction_type_other: 2 });
    expect(r.aggregates.find((a) => a.scheme === "stock_transfer")).toMatchObject({ arrivalCountry: "DE", departureCountry: "PL" });
  });

  it("una venta con importe negativo resta; un reembolso con importe positivo, también", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "-5.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "-1.00" }),
        amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "3.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0.60", SALE_ARRIVAL_COUNTRY: "FR" }),
      ]),
    );
    expect(r.aggregates.map((a) => [a.arrivalCountry, a.netCents, a.vatCents]).sort()).toEqual([
      ["DE", -500, -100],
      ["FR", -300, -60],
    ]);
  });

  it("RETURN no se lee (M2 de la revisión de seguridad): una venta, su reembolso y una devolución solo restan el reembolso", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow({ TRANSACTION_TYPE: "SALE", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "100.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "21.00" }),
        amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "6.30" }),
        amazonRow({ TRANSACTION_TYPE: "RETURN", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "30.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "6.30" }),
      ]),
    );
    expect(r.rowsRead).toBe(3);
    expect(r.rowsUsed).toBe(2);
    expect(r.skipped).toEqual({ transaction_type_other: 1 });
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0].netCents).toBe(7000);
  });

  it("lee importes con coma decimal y separadores de millar; descarta los mal formados o ambiguos", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "1.234,56", TOTAL_ACTIVITY_VALUE_VAT_AMT: "234,57" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "1,234.50", TOTAL_ACTIVITY_VALUE_VAT_AMT: "0" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "1,234" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "abc" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_VAT_AMT: "x1" }),
      ]),
    );
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0].netCents).toBe(123456 + 123450);
    expect(r.aggregates[0].vatCents).toBe(23457);
    expect(r.skipped).toEqual({ bad_amount: 4 });
  });

  it("descarta filas con fecha, país o moneda inválidos y las cuenta por motivo", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow(),
        amazonRow({ TAX_CALCULATION_DATE: "", TRANSACTION_COMPLETE_DATE: "" }),
        amazonRow({ TAX_CALCULATION_DATE: "31-02-2026", TRANSACTION_COMPLETE_DATE: "" }),
        amazonRow({ SALE_ARRIVAL_COUNTRY: "" }),
        amazonRow({ SALE_ARRIVAL_COUNTRY: "Narnia" }),
        amazonRow({ TRANSACTION_CURRENCY_CODE: "" }),
        amazonRow({ TRANSACTION_CURRENCY_CODE: "EURO" }),
      ]),
    );
    expect(r.skipped).toEqual({ missing_date: 1, bad_date: 1, missing_country: 1, bad_country: 1, missing_currency: 1, bad_currency: 1 });
    expect(r.rowsRead).toBe(r.rowsUsed + Object.values(r.skipped).reduce((a, b) => a + (b ?? 0), 0));
  });

  it("usa la fecha de finalización si falta la de cálculo, EL como GR y la llegada como respaldo", async () => {
    const header = ["TRANSACTION_TYPE", "TRANSACTION_COMPLETE_DATE", "ARRIVAL_COUNTRY", "TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL", "TRANSACTION_CURRENCY_CODE"];
    const text = `${header.join(",")}\nSALE,2026-03-05T10:00:00+00:00,EL,10.00,EUR\n`;
    const r = await ok(text);
    expect(r.aggregates[0]).toMatchObject({ arrivalCountry: "GR", period: "2026-03", netCents: 1000 });
    expect(r.aggregates[0].vatCents).toBeUndefined();
    expect(r.aggregates[0].customer).toBe("unknown");
    expect(r.aggregates[0].collectedBy).toBe("unknown");
    expect(r.warnings).toContain("tax_column_missing");
  });

  it("acepta las cabeceras en minúsculas de la SP-API y el separador punto y coma o coma", async () => {
    const lower = AMAZON_HEADER.map((h) => h.toLowerCase());
    for (const delimiter of ["\t", ";", ","]) {
      const r = await ok(amazonCsv([amazonRow()], { delimiter }).replace(/^[^\r\n]*/, lower.join(delimiter)));
      expect(r.aggregates).toHaveLength(1);
    }
  });

  it("resultado determinista: mismo archivo, mismo orden", async () => {
    const rows = [amazonRow({ SALE_ARRIVAL_COUNTRY: "NL" }), amazonRow({ SALE_ARRIVAL_COUNTRY: "AT" }), amazonRow({ SALE_ARRIVAL_COUNTRY: "BE" })];
    const a = await ok(amazonCsv(rows));
    const b = await ok(amazonCsv([...rows].reverse()));
    expect(a.aggregates).toEqual(b.aggregates);
    expect(a.aggregates.map((x) => x.arrivalCountry)).toEqual(["AT", "BE", "NL"]);
  });

  it("calcula el sha-256 y el tamaño mientras lee", async () => {
    const csv = amazonCsv([amazonRow()]);
    const r = await ok(csv);
    expect(r.fileSha256).toBe(createHash("sha256").update(csv).digest("hex"));
    expect(r.fileBytes).toBe(Buffer.byteLength(csv));
  });
});

describe("readAmazonVtr: privacidad", () => {
  it("ninguna columna fuera de la lista blanca llega a la salida", async () => {
    const r = await ok(amazonCsv([amazonRow(), amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "-1.00" }), amazonRow({ BUYER_VAT_NUMBER: "XX999" })]));
    const json = JSON.stringify(r);
    expect(json).not.toContain(PII_MARK);
    expect(json).not.toContain("invalid.example");
    expect(json).not.toContain("XX999");
    for (const a of r.aggregates) {
      expect(Object.keys(a).sort().filter((k) => !["period", "arrivalCountry", "departureCountry", "source", "scheme", "customer", "supply", "collectedBy", "netCents", "vatCents", "currency", "goodsCategory", "txCount"].includes(k))).toEqual([]);
    }
  });

  it("los errores no repiten nada del archivo (ni con cadenas de inyección de fórmulas)", async () => {
    const evil = "=cmd|' /C calc'!A0";
    const csv = amazonCsv([
      amazonRow({ SALE_ARRIVAL_COUNTRY: "=HYPERLINK(\"http://invalid.example\")", BUYER_NAME: evil }),
      amazonRow({ TRANSACTION_CURRENCY_CODE: "@SUM(1+1)" }),
      amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "=1+1" }),
      amazonRow({ TAX_CALCULATION_DATE: "+1-1-2026", TRANSACTION_COMPLETE_DATE: "" }),
      amazonRow({ BUYER_VAT_NUMBER: evil }),
      amazonRow({ TRANSACTION_TYPE: "-2+3" }),
    ]);
    const r = await ok(csv);
    const json = JSON.stringify(r);
    for (const bad of ["HYPERLINK", "cmd|", "calc", "SUM(", "=1+1", "invalid.example"]) expect(json).not.toContain(bad);
    expect(r.rowsUsed).toBe(1);
    expect(r.skipped).toEqual({ bad_country: 1, bad_currency: 1, bad_amount: 1, bad_date: 1, transaction_type_other: 1 });

    const f = await fail(csv.replace("TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL", "=EVIL()"));
    expect(JSON.stringify(f)).not.toContain("EVIL");
  });
});

describe("readAmazonVtr: formato y errores", () => {
  it("rechaza un archivo de Shopify como formato desconocido, sin citar sus cabeceras", async () => {
    const f = await fail(shopifyCsv([shopifyOrder()]));
    expect(f.code).toBe("unknown_format");
    expect(f.message).not.toContain("Subtotal");
  });

  it("rechaza un CSV cualquiera", async () => {
    expect((await fail("a,b\n1,2\n")).code).toBe("unknown_format");
  });

  it("nombra solo columnas propias cuando faltan obligatorias", async () => {
    const header = AMAZON_HEADER.filter((h) => h !== "TRANSACTION_CURRENCY_CODE" && h !== "SALE_ARRIVAL_COUNTRY");
    const f = await fail(amazonCsv([amazonRow()], { header }));
    expect(f.code).toBe("missing_columns");
    expect(f.message).toContain("transaction_currency_code");
    expect(f.message).toContain("sale_arrival_country");
    expect(f.message).not.toContain(PII_MARK);
  });

  it("no hay filas utilizables", async () => {
    expect((await fail(amazonCsv([amazonRow({ TRANSACTION_TYPE: "INBOUND" })]))).code).toBe("no_usable_rows");
    expect((await fail(amazonCsv([]))).code).toBe("no_usable_rows");
  });

  it("aplica los límites de tamaño y filas mientras lee", async () => {
    const csv = amazonCsv([amazonRow(), amazonRow(), amazonRow()]);
    expect((await fail(csv, undefined, { maxRows: 2 })).code).toBe("too_many_rows");
    expect((await fail(csv, undefined, { maxBytes: 200 })).code).toBe("file_too_large");
  });

  it("más de 36 meses: error pidiendo dividir", async () => {
    const rows = Array.from({ length: 37 }, (_, i) => {
      const y = 2023 + Math.floor(i / 12);
      const m = String((i % 12) + 1).padStart(2, "0");
      return amazonRow({ TAX_CALCULATION_DATE: `25-${m}-${y}` });
    });
    expect((await fail(amazonCsv(rows))).code).toBe("too_many_periods");
  });

  it("importes absurdos por fila se descartan (la suma no pierde exactitud)", async () => {
    const r = await ok(amazonCsv([amazonRow(), amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "999999999999.00" })]));
    expect(r.skipped).toEqual({ bad_amount: 1 });
  });

  it("un IVA con signo contrario al de la base es incoherente: la fila se descarta, no se corrige", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow(),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "10.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "-1.90" }),
        amazonRow({ TRANSACTION_TYPE: "REFUND", TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "-10.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "1.90" }),
        amazonRow({ TOTAL_ACTIVITY_VALUE_AMT_VAT_EXCL: "-10.00", TOTAL_ACTIVITY_VALUE_VAT_AMT: "-1.90", SALE_ARRIVAL_COUNTRY: "FR" }),
      ]),
    );
    expect(r.skipped).toEqual({ bad_amount: 2 });
    expect(r.aggregates.find((a) => a.arrivalCountry === "FR")).toMatchObject({ netCents: -1000, vatCents: -190 });
  });

  it("descarta países y monedas que no son códigos ISO conocidos", async () => {
    const r = await ok(
      amazonCsv([
        amazonRow(),
        amazonRow({ SALE_ARRIVAL_COUNTRY: "ZZ" }),
        amazonRow({ SALE_ARRIVAL_COUNTRY: "QQ" }),
        amazonRow({ TRANSACTION_CURRENCY_CODE: "ZZZ" }),
        amazonRow({ SALE_ARRIVAL_COUNTRY: "NZ", TRANSACTION_CURRENCY_CODE: "NZD" }),
      ]),
    );
    expect(r.skipped).toEqual({ bad_country: 2, bad_currency: 1 });
    expect(r.aggregates.some((a) => a.arrivalCountry === "NZ" && a.scheme === "export")).toBe(true);
  });

  it("acepta flujos de bytes por trozos pequeños con el mismo resultado", async () => {
    const csv = amazonCsv([amazonRow({ BUYER_VAT_NUMBER: "XX1" }), amazonRow({ SALE_ARRIVAL_COUNTRY: "FR" })]);
    const bytes = new TextEncoder().encode(csv);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < bytes.length; i += 7) c.enqueue(bytes.slice(i, i + 7));
        c.close();
      },
    });
    const a = await readAmazonVtr(stream);
    const b = await readAmazonVtr(csv);
    expect(a).toEqual(b);
  });
});
