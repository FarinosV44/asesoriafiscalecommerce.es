
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_GROUPS, MAX_PERIODS } from "@/lib/import/sales-common";
import { importSalesCsv } from "@/lib/import/sales-import";
import type { SalesSupply } from "@/lib/import/types";
import { IMPORT_MAX_YEAR, IMPORT_MIN_YEAR } from "@/lib/import/values";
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
    expect(await importSalesCsv(amazonCsv([amazonRow(), amazonRow()]), undefined, { maxRows: 1 })).toMatchObject({ ok: false, code: "too_many_rows" });
  });

  it("Amazon reconocido pero sin columnas obligatorias: missing_columns", async () => {
    const r = await importSalesCsv("transaction_type,total_activity_value_amt_vat_excl\nSALE,10.00\n");
    expect(r).toMatchObject({ ok: false, code: "missing_columns" });
  });
});

const row = (date: string, over: Record<string, string> = {}) => amazonRow({ TAX_CALCULATION_DATE: date, TRANSACTION_COMPLETE_DATE: "", ...over });

describe("importSalesCsv: orden día/mes de las fechas no ISO, por archivo", () => {
  it("un primer número mayor que 12 indica día primero", async () => {
    const r = await importSalesCsv(amazonCsv([row("05-06-2026"), row("25-06-2026")]));
    expect(r).toMatchObject({ ok: true, periods: ["2026-06"] });
  });

  it("un segundo número mayor que 12 indica mes primero", async () => {
    const r = await importSalesCsv(amazonCsv([row("05-06-2026"), row("06-25-2026")]));
    expect(r).toMatchObject({ ok: true, periods: ["2026-05", "2026-06"] });
  });

  it("pruebas contradictorias o ninguna prueba con fechas dudosas: date_format_ambiguous", async () => {
    expect(await importSalesCsv(amazonCsv([row("25-06-2026"), row("06-25-2026")]))).toMatchObject({ ok: false, code: "date_format_ambiguous" });
    expect(await importSalesCsv(amazonCsv([row("05-06-2026"), row("07-06-2026")]))).toMatchObject({ ok: false, code: "date_format_ambiguous" });
  });

  it("una fecha imposible en los dos órdenes (13-13-2026) se descarta sola y no vuelve ambiguo el archivo", async () => {
    const r = await importSalesCsv(amazonCsv([row("25-06-2026"), row("13-13-2026"), row("10-06-2026")]));
    expect(r).toMatchObject({ ok: true, periods: ["2026-06"] });
  });

  it("las fechas ISO nunca son ambiguas y las que no dudan (05-05-2026) tampoco", async () => {
    expect(await importSalesCsv(amazonCsv([row("2026-05-06"), row("2026-06-05")]))).toMatchObject({ ok: true, periods: ["2026-05", "2026-06"] });
    expect(await importSalesCsv(amazonCsv([row("05-05-2026")]))).toMatchObject({ ok: true, periods: ["2026-05"] });
  });

  it("una fecha que no existe con el orden elegido se descuenta como bad_date sin romper las cuentas", async () => {
    const r = await importSalesCsv(amazonCsv([row("25-06-2026"), row("31-02-2026"), row("10-06-2026")]));
    if (!r.ok) throw new Error(r.code);
    expect(r.skipped).toEqual({ bad_date: 1 });
    expect(r.rowsUsed).toBe(2);
    expect(r.rowsRead).toBe(3);
    expect(r.aggregates.reduce((n, a) => n + (a.txCount ?? 0), 0)).toBe(2);
  });
});

describe("importSalesCsv: meses parciales (APP-DESIGN §5.1)", () => {
  const ok = async (rows: ReturnType<typeof amazonRow>[]) => {
    const r = await importSalesCsv(amazonCsv(rows));
    if (!r.ok) throw new Error(r.code);
    return r;
  };
  it("un archivo de un solo mes que no cubre del 1 al último día lo marca", async () => {
    const r = await ok([row("2026-01-15"), row("2026-01-20")]);
    expect(r.partialPeriods).toEqual(["2026-01"]);
    expect(r.warnings).toContain("partial_period");
  });
  it("un mes completo no lo marca", async () => {
    const r = await ok([row("2026-01-01"), row("2026-01-31")]);
    expect(r.partialPeriods).toEqual([]);
    expect(r.warnings).not.toContain("partial_period");
  });
  it("solo pueden ser parciales el primer y el último mes: los de en medio no", async () => {
    const r = await ok([row("2026-01-10"), row("2026-02-15"), row("2026-03-01"), row("2026-03-20")]);
    expect(r.partialPeriods).toEqual(["2026-01", "2026-03"]);
    const full = await ok([row("2026-01-01"), row("2026-02-15"), row("2026-03-31")]);
    expect(full.partialPeriods).toEqual([]);
  });
  it("febrero de un año bisiesto acaba el 29", async () => {
    expect((await ok([row("2028-02-01"), row("2028-02-28")])).partialPeriods).toEqual(["2028-02"]);
    expect((await ok([row("2028-02-01"), row("2028-02-29")])).partialPeriods).toEqual([]);
  });
});

describe("importSalesCsv: topes alineados con sales_import_commit (migración D1)", () => {
  const sql = readFileSync(path.resolve(import.meta.dirname, "../../supabase/migrations/20261203230000_app_domain.sql"), "utf8");

  it("los topes del lector no superan los de la función SQL", () => {
    const maxRows = Number(/jsonb_array_length\(p_rows\) > (\d+)/.exec(sql)?.[1]);
    const maxPeriods = Number(/cardinality\(p_periods\) not between 1 and (\d+)/.exec(sql)?.[1]);
    expect(maxRows).toBe(2000);
    expect(maxPeriods).toBe(36);
    expect(MAX_GROUPS).toBeLessThanOrEqual(maxRows);
    expect(MAX_PERIODS).toBeLessThanOrEqual(maxPeriods);
  });

  it("los años admitidos caben en el patrón de periodos de la función y en el check de oss_sales", () => {
    const m = /x !~ '\^(\d+)\[(\d)-(\d)\]\[0-9\]-/.exec(sql);
    expect(m).not.toBeNull();
    const minYear = Number(`${m?.[1]}${m?.[2]}0`);
    const maxYear = Number(`${m?.[1]}${m?.[3]}9`);
    expect(IMPORT_MIN_YEAR).toBeGreaterThanOrEqual(minYear);
    expect(IMPORT_MAX_YEAR).toBeLessThanOrEqual(maxYear);
    const oss = /year smallint not null check \(year between (\d+) and (\d+)\)/.exec(sql);
    expect(IMPORT_MIN_YEAR).toBeGreaterThanOrEqual(Number(oss?.[1]));
    expect(IMPORT_MAX_YEAR).toBeLessThanOrEqual(Number(oss?.[2]));
  });

  it("más grupos que la función admite: too_many_groups", async () => {
    // 36 meses x 60 países = 2.160 grupos de mes y país.
    const countries = "AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ".split(" ");
    const rows: ReturnType<typeof amazonRow>[] = [];
    for (let i = 0; i < 36; i += 1) {
      const y = 2023 + Math.floor(i / 12);
      const mm = String((i % 12) + 1).padStart(2, "0");
      for (const c of countries) rows.push(row(`${y}-${mm}-10`, { SALE_ARRIVAL_COUNTRY: c, SALE_DEPART_COUNTRY: "ES" }));
    }
    expect(countries.length * 36).toBeGreaterThan(MAX_GROUPS);
    expect(await importSalesCsv(amazonCsv(rows))).toMatchObject({ ok: false, code: "too_many_groups" });
    // Con menos países cabe.
    const fewer = rows.filter((r) => countries.indexOf(r.SALE_ARRIVAL_COUNTRY ?? "") < 40);
    const ok = await importSalesCsv(amazonCsv(fewer));
    expect(ok).toMatchObject({ ok: true });
    if (ok.ok) expect(ok.aggregates.length).toBeLessThanOrEqual(MAX_GROUPS);
  });

  it("fechas distintas de más (no caben en 36 meses) se cortan al leerlas: too_many_periods", async () => {
    const rows: ReturnType<typeof amazonRow>[] = [];
    for (let d = 0; d < 1200; d += 1) {
      const date = new Date(Date.UTC(2021, 0, 1 + d)).toISOString().slice(0, 10);
      rows.push(row(date));
    }
    expect(await importSalesCsv(amazonCsv(rows))).toMatchObject({ ok: false, code: "too_many_periods" });
  });
});

describe("contrato con VATEST", () => {
  it("SalesSupply admite tbe_services igual que vat-estimate.ts", () => {
    const s: SalesSupply[] = ["goods", "services", "tbe_services"];
    expect(s).toHaveLength(3);
  });
});
