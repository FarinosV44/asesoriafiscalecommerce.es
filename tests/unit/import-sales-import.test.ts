import { describe, expect, it } from "vitest";
import { importSalesCsv } from "@/lib/import/sales-import";
import { PII_MARK, amazonCsv, amazonRow, shopifyCsv, shopifyOrder } from "./import-fixtures";

describe("importSalesCsv: detección por cabeceras", () => {
  it("reconoce Amazon y Shopify", async () => {
    const a = await importSalesCsv(amazonCsv([amazonRow()]));
    const s = await importSalesCsv(shopifyCsv([shopifyOrder()]));
    expect(a.ok && a.source).toBe("amazon_vtr");
    expect(s.ok && s.source).toBe("shopify_orders");
  });

  it("rechaza un formato desconocido con código y sin citar el archivo", async () => {
    const r = await importSalesCsv(`${PII_MARK}col1,${PII_MARK}col2\n1,2\n`);
    expect(r).toMatchObject({ ok: false, code: "unknown_format" });
    expect(JSON.stringify(r)).not.toContain(PII_MARK);
  });

  it("propaga los errores de límite y de archivo vacío", async () => {
    expect(await importSalesCsv("")).toMatchObject({ ok: false, code: "empty_file" });
    expect(await importSalesCsv(amazonCsv([amazonRow(), amazonRow()]), { maxRows: 1 })).toMatchObject({ ok: false, code: "too_many_rows" });
  });

  it("Amazon reconocido pero sin columnas obligatorias: missing_columns", async () => {
    const r = await importSalesCsv("transaction_type,total_activity_value_amt_vat_excl\nSALE,10.00\n");
    expect(r).toMatchObject({ ok: false, code: "missing_columns" });
  });
});
