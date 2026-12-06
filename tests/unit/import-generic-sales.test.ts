import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GENERIC_HEADER_MAP, readGenericSales } from "@/lib/import/generic-sales";
import type { ImportFailure, ImportSuccess } from "@/lib/import/types";
import { PII_MARK, toCsv } from "./import-fixtures";

const HEAD = ["month", "destination_country", "net_amount"];
const csv = (rows: Array<Record<string, string>>, header: readonly string[] = HEAD, delimiter = ",") => toCsv(header, rows, delimiter);
const row = (month: string, country: string, net: string, more: Record<string, string> = {}) => ({ month, destination_country: country, net_amount: net, ...more });

async function ok(text: string | Uint8Array, opts?: Parameters<typeof readGenericSales>[1], hooks?: Parameters<typeof readGenericSales>[2]): Promise<ImportSuccess> {
  const r = await readGenericSales(text, opts, hooks);
  if (!r.ok) throw new Error(`expected success, got ${r.code}`);
  return r;
}
async function fail(text: string | Uint8Array, opts?: Parameters<typeof readGenericSales>[1]): Promise<ImportFailure> {
  const r = await readGenericSales(text, opts);
  if (r.ok) throw new Error("expected failure");
  return r;
}

describe("CSV genérico: agregados", () => {
  it("suma por mes y país, en euros, y calcula periodos, huella y recuentos", async () => {
    const text = csv([row("2026-01", "DE", "1250.50"), row("2026-01", "DE", "100,25"), row("2026-01", "FR", "300"), row("2026-02", "DE", "50")]);
    const r = await ok(text);
    expect(r.source).toBe("csv_generic");
    expect(r.parserVersion).toBe("csv-generic-1");
    expect(r.periods).toEqual(["2026-01", "2026-02"]);
    expect(r.rowsRead).toBe(4);
    expect(r.rowsUsed).toBe(4);
    expect(r.skipped).toEqual({});
    expect(r.fileSha256).toBe(createHash("sha256").update(text).digest("hex"));
    expect(r.fileBytes).toBe(Buffer.byteLength(text));
    expect(r.aggregates.map((a) => [a.period, a.arrivalCountry, a.netCents, a.currency, a.source, a.txCount])).toEqual([
      ["2026-01", "DE", 135075, "EUR", "csv_generic", 2],
      ["2026-01", "FR", 30000, "EUR", "csv_generic", 1],
      ["2026-02", "DE", 5000, "EUR", "csv_generic", 1],
    ]);
  });

  it("admite las cabeceras de la plantilla en español y el separador punto y coma", async () => {
    const r = await ok(toCsv(["mes", "pais_destino", "base_imponible"], [{ mes: "2026-03", pais_destino: "IT", base_imponible: "1.234,56" }], ";"));
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0]).toMatchObject({ period: "2026-03", arrivalCountry: "IT", netCents: 123456 });
  });

  it("acepta mes AAAA-MM o MM/AAAA como mes completo (sin aviso de mes parcial) y fechas completas", async () => {
    const r = await ok(csv([row("2026-01", "DE", "10"), row("02/2026", "DE", "20"), row("2026-03", "DE", "30")]));
    expect(r.periods).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(r.partialPeriods).toEqual([]);
    expect(r.warnings).not.toContain("partial_period");
  });

  it("avisa de mes parcial cuando las fechas no cubren el primer o el último mes", async () => {
    const r = await ok(csv([row("2026-01-10", "DE", "10"), row("2026-02-28", "DE", "20")]));
    expect(r.partialPeriods).toEqual(["2026-01"]);
    expect(r.warnings).toContain("partial_period");
  });

  it("las fechas dd/mm/aaaa se resuelven por archivo (día primero si algún primer número pasa de 12)", async () => {
    const r = await ok(csv([row("25/01/2026", "DE", "10"), row("03/02/2026", "DE", "20"), row("01/01/2026", "DE", "5"), row("28/02/2026", "DE", "5")]));
    expect(r.periods).toEqual(["2026-01", "2026-02"]);
    const ambiguous = await fail(csv([row("25/01/2026", "DE", "10"), row("01/25/2026", "DE", "10")]));
    expect(ambiguous.code).toBe("date_format_ambiguous");
  });

  it("los abonos en negativo restan dentro de su mes y país", async () => {
    const r = await ok(csv([row("2026-01", "DE", "100"), row("2026-01", "DE", "-30"), row("2026-01", "DE", "(10.00)")]));
    expect(r.aggregates[0].netCents).toBe(6000);
  });
});

describe("CSV genérico: filas descartadas con motivo (solo recuentos)", () => {
  it("descarta moneda distinta del euro, B2B, tipo de cliente desconocido y destino propio", async () => {
    const header = [...HEAD, "currency", "customer_type"];
    const r = await ok(
      csv(
        [
          row("2026-01", "DE", "100", { currency: "EUR", customer_type: "B2C" }),
          row("2026-01", "DE", "200", { currency: "usd", customer_type: "" }),
          row("2026-01", "FR", "300", { currency: "EUR", customer_type: "b2b" }),
          row("2026-01", "FR", "400", { currency: "EUR", customer_type: "mayorista" }),
          row("2026-01", "ES", "500", { currency: "EUR", customer_type: "b2c" }),
          row("2026-01", "IT", "600", { currency: "", customer_type: "b2c" }),
          row("2026-01", "IT", "600", { currency: "ZZZ", customer_type: "b2c" }),
        ],
        header,
      ),
      { ownCountry: "ES" },
    );
    expect(r.skipped).toEqual({ currency_not_eur: 1, b2b_excluded: 1, bad_customer: 1, own_country: 1, missing_currency: 1, bad_currency: 1 });
    expect(r.rowsRead).toBe(7);
    expect(r.rowsUsed).toBe(1);
    expect(r.aggregates).toHaveLength(1);
    expect(r.aggregates[0]).toMatchObject({ arrivalCountry: "DE", netCents: 10000, customer: "b2c" });
    expect(r.warnings).not.toContain("b2b_unknown");
  });

  it("sin columna de tipo de cliente avisa de que no se sabe si hay ventas a empresas", async () => {
    const r = await ok(csv([row("2026-01", "DE", "10")]));
    expect(r.warnings).toContain("b2b_unknown");
    expect(r.aggregates[0].customer).toBe("unknown");
  });

  it("descarta fecha, país e importe mal formados sin citar su valor", async () => {
    const r = await ok(
      csv([
        row("2026-01", "DE", "10"),
        row("", "DE", "10"),
        row("enero", "DE", "10"),
        row("2026-01", "", "10"),
        row("2026-01", "ZZ", "10"),
        row("2026-01", "DE", "1,234"),
        row("2026-01", "DE", ""),
        row("2019-01", "DE", "10"),
      ]),
    );
    expect(r.skipped).toEqual({ missing_date: 1, bad_date: 2, missing_country: 1, bad_country: 1, bad_amount: 2 });
    expect(JSON.stringify(r)).not.toContain("enero");
  });

  it("un archivo sin ninguna fila utilizable falla con no_usable_rows", async () => {
    expect((await fail(csv([row("2026-01", "DE", "x")]))).code).toBe("no_usable_rows");
    expect((await fail(csv([row("2026-01", "ES", "10")]), { ownCountry: "ES" })).code).toBe("no_usable_rows");
  });
});

describe("CSV genérico: formato y privacidad", () => {
  it("sin columnas obligatorias falla con missing_columns y nombra solo columnas propias", async () => {
    const r = await fail(toCsv(["month", "foo"], [{ month: "2026-01", foo: `${PII_MARK}x` }], ","));
    expect(r.code).toBe("missing_columns");
    expect(r.message).toContain("destination_country");
    expect(r.message).toContain("net_amount");
    expect(r.message).not.toContain("foo");
    expect(r.message).not.toContain(PII_MARK);
  });

  it("las columnas personales no se leen ni sobreviven en la salida, y no hay fórmulas posibles", async () => {
    const header = [...HEAD, "customer_name", "email", "order_id", "buyer_vat_number", "address"];
    const r = await ok(
      csv([row("2026-01", "DE", "10", { customer_name: `${PII_MARK}Ana`, email: `${PII_MARK}a@b.example`, order_id: "=HYPERLINK(1)", buyer_vat_number: `${PII_MARK}DE1`, address: `${PII_MARK}calle` })], header),
    );
    expect(JSON.stringify(r)).not.toContain(PII_MARK);
    expect(JSON.stringify(r)).not.toContain("HYPERLINK");
    const all = Object.values(GENERIC_HEADER_MAP).flat() as string[];
    for (const pii of ["customer_name", "name", "email", "order_id", "buyer_vat_number", "vat_number", "address", "phone"]) expect(all).not.toContain(pii);
  });

  it("lee texto en Windows-1252 y con BOM, y respeta el límite de filas", async () => {
    const bom = "﻿" + csv([row("2026-01", "DE", "10")]);
    expect((await ok(bom)).rowsUsed).toBe(1);
    const latin = Buffer.concat([Buffer.from("month,destination_country,net_amount,nota\r\n2026-01,DE,10,"), Buffer.from([0xe9]), Buffer.from("\r\n")]);
    expect((await ok(new Uint8Array(latin))).rowsUsed).toBe(1);
    const many = await readGenericSales(csv([row("2026-01", "DE", "1"), row("2026-01", "DE", "1"), row("2026-01", "DE", "1")]), {}, { maxRows: 2 });
    expect(many.ok).toBe(false);
    expect(many.ok === false && many.code).toBe("too_many_rows");
  });

  it("un archivo que no es CSV de texto o está vacío se rechaza con un código", async () => {
    expect((await fail("")).code).toBe("empty_file");
    expect((await fail(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0x01, 0x02]))).ok).toBe(false);
  });
});
