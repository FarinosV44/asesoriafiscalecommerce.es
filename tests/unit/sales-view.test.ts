import { describe, expect, it } from "vitest";
import { OSS_THRESHOLD_CENTS, ossThreshold } from "@/rules/status";
import { importEntries, saleEntries, sortEntries, toThresholdRows } from "@/server/sales/view";
import { periodLabel, periodsSummary, monthName, stampDay } from "@/lib/app/sales-format";
import { salesTemplateCsv, salesTemplateFileName } from "@/lib/import/sales-template";
import { readGenericSales } from "@/lib/import/generic-sales";

const row = (over: Record<string, unknown> = {}) => ({ id: "11111111-1111-4111-8111-111111111111", year: 2026, month: 3, destination_country: "DE", net_amount_cents: 1000, source: "manual", import_id: null, ...over });

describe("saleEntries / sortEntries", () => {
  it("descarta lo malformado y no inventa valores", () => {
    const out = saleEntries([row(), row({ id: 5 }), row({ source: "other_source" }), row({ year: "x" }), row({ month: 1.5 }), row({ net_amount_cents: "abc" }), row({ destination_country: null }), null, "x", row({ net_amount_cents: 2 ** 60 })]);
    expect(out).toHaveLength(1);
    expect(saleEntries("no es una lista")).toEqual([]);
  });

  it("acepta bigint como número JSON y los totales anuales (month null)", () => {
    expect(saleEntries([row({ month: null, net_amount_cents: "125050" })])).toEqual([{ id: expect.any(String), year: 2026, month: null, country: "DE", cents: 125050, source: "manual", importId: null }]);
  });

  it("ordena: año reciente primero, total anual antes que los meses, diciembre a enero, luego país por nombre (Francia antes que Alemania en inglés)", () => {
    const e = saleEntries([
      row({ id: "a", year: 2025, month: 12 }),
      row({ id: "b", year: 2026, month: 1, destination_country: "FR" }),
      row({ id: "c", year: 2026, month: null }),
      row({ id: "d", year: 2026, month: 3, destination_country: "FR" }),
      row({ id: "e", year: 2026, month: 3, destination_country: "DE" }),
    ]);
    expect(sortEntries(e, "en").map((x) => x.id)).toEqual(["c", "d", "e", "b", "a"]);
  });

  it("las mismas filas dan el mismo contador que usa Inicio (ossThreshold)", () => {
    const entries = saleEntries([row({ net_amount_cents: 600_000 }), row({ id: "z", month: 4, net_amount_cents: 500_000, source: "csv_generic", import_id: "i" })]);
    const th = ossThreshold({ entity: { country_of_establishment: "ES", compliance_profile: null }, registrations: [], sales: toThresholdRows(entries), today: "2026-12-06", lang: "en" });
    expect(th.currentYearCents).toBe(1_100_000);
    expect(th.state).toBe("exceeded_current_year");
    expect(th.thresholdCents).toBe(OSS_THRESHOLD_CENTS);
    expect(th.estimate).toBe(true);
    expect(th.warnings).toContain("manual_and_csv_same_period");
  });
});

describe("importEntries", () => {
  const imp = (over: Record<string, unknown> = {}) => ({ id: "i1", source: "csv_generic", periods: ["2026-02", "2026-01"], rows_read: 5, rows_used: 4, status: "completed", created_at: "2026-12-06T10:00:00Z", ...over });
  it("ordena por fecha (la más reciente primero), ordena los periodos y descarta lo malformado", () => {
    const out = importEntries([imp(), imp({ id: "i2", created_at: "2026-12-07T10:00:00Z" }), imp({ id: "bad1", status: "x" }), imp({ id: "bad2", periods: ["2026-1"] }), imp({ id: "bad3", source: "otro" }), imp({ id: "bad4", rows_used: "no" })]);
    expect(out.map((i) => i.id)).toEqual(["i2", "i1"]);
    expect(out[1].periods).toEqual(["2026-01", "2026-02"]);
  });
});

describe("etiquetas de periodo", () => {
  it("mes corto y nombre del mes, en inglés y en español", () => {
    expect(periodLabel("2026-03", "en")).toBe("Mar 2026");
    expect(periodLabel("2026-03", "es")).toMatch(/^mar\.? 2026$/);
    expect(periodLabel("2026-13", "en")).toBe("2026-13");
    expect(monthName(3, "en")).toBe("March");
    expect(monthName(3, "es")).toBe("Marzo");
  });
  it("resume los meses de una importación", () => {
    const more = (n: number) => `+${n} more`;
    expect(periodsSummary([], "en", more)).toBe("");
    expect(periodsSummary(["2026-03"], "en", more)).toBe("Mar 2026");
    expect(periodsSummary(["2025-11", "2025-12", "2026-01"], "en", more)).toBe("Nov 2025 – Jan 2026");
    expect(periodsSummary(["2026-01", "2026-03"], "en", more)).toBe("Jan 2026, Mar 2026");
    expect(periodsSummary(["2026-01", "2026-03", "2026-05", "2026-07", "2026-09"], "en", more)).toBe("Jan 2026, Mar 2026, May 2026 +2 more");
  });
  it("la fecha de importación se da en el idioma de la plataforma", () => {
    expect(stampDay("2026-12-06T23:30:00+00:00", "en")).toBe("6 Dec 2026");
  });
});

describe("plantilla descargable", () => {
  it("solo lleva la cabecera (ninguna fila de ejemplo que alguien pueda importar sin querer) y es de las dos lenguas", () => {
    const en = salesTemplateCsv("en");
    const es = salesTemplateCsv("es");
    expect(en).toBe("﻿month,destination_country,net_amount,currency,customer_type\r\n");
    expect(es).toBe("﻿mes;pais_destino;base_imponible;moneda;tipo_cliente\r\n");
    expect(salesTemplateFileName("en")).toBe("sales-template.csv");
    expect(salesTemplateFileName("es")).toBe("plantilla-ventas.csv");
  });
  it("el lector reconoce las dos cabeceras: con una fila escrita encima de la plantilla se importa", async () => {
    for (const [lang, sep, amount] of [["en", ",", "100.5"], ["es", ";", "100,5"]] as const) {
      const r = await readGenericSales(`${salesTemplateCsv(lang)}2026-01${sep}DE${sep}${amount}${sep}EUR${sep}B2C\r\n`);
      expect(r, lang).toMatchObject({ ok: true, rowsUsed: 1 });
    }
    // La plantilla sola no trae ninguna fila utilizable.
    expect(await readGenericSales(salesTemplateCsv("en"))).toMatchObject({ ok: false, code: "no_usable_rows" });
  });
});
