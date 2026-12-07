import { describe, expect, it } from "vitest";
import { MAX_STORED_CENTS, toCommitPayload } from "@/lib/import/commit-rows";
import { readGenericSales } from "@/lib/import/generic-sales";
import { MAX_GROUPS, MAX_PERIODS } from "@/lib/import/sales-common";
import type { ImportSuccess, SalesAggregate } from "@/lib/import/types";
import { toCsv } from "./import-fixtures";

const HEAD = ["month", "destination_country", "net_amount"];
async function read(rows: Array<[string, string, string]>): Promise<ImportSuccess> {
  const r = await readGenericSales(toCsv(HEAD, rows.map(([m, c, n]) => ({ month: m, destination_country: c, net_amount: n })), ",", "\n"));
  if (!r.ok) throw new Error(r.code);
  return r;
}
const agg = (over: Partial<SalesAggregate> = {}): SalesAggregate => ({ period: "2026-01", arrivalCountry: "DE", source: "csv_generic", netCents: 100, currency: "EUR", ...over });
const success = (aggregates: SalesAggregate[], over: Partial<ImportSuccess> = {}): ImportSuccess => ({
  ok: true,
  source: "csv_generic",
  parserVersion: "csv-generic-1",
  aggregates,
  periods: [...new Set(aggregates.map((a) => a.period))].sort(),
  partialPeriods: [],
  fileBytes: 10,
  fileSha256: "a".repeat(64),
  rowsRead: aggregates.length,
  rowsUsed: aggregates.length,
  skipped: {},
  warnings: [],
  ...over,
});

describe("toCommitPayload: del lector a sales_import_commit", () => {
  it("convierte agregados en filas {year, month, destination_country, net_amount_cents} ordenadas", async () => {
    const r = await toCommitPayload(await read([["2026-02", "FR", "50"], ["2026-01", "DE", "10.50"], ["2026-01", "DE", "4.50"], ["2026-01", "FR", "1"]]));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload.rows).toEqual([
      { year: 2026, month: 1, destination_country: "DE", net_amount_cents: 1500 },
      { year: 2026, month: 1, destination_country: "FR", net_amount_cents: 100 },
      { year: 2026, month: 2, destination_country: "FR", net_amount_cents: 5000 },
    ]);
    expect(r.payload).toMatchObject({ source: "csv_generic", parserVersion: "csv-generic-1", periods: ["2026-01", "2026-02"], rowsRead: 4, rowsUsed: 4, skipped: {} });
    expect(r.payload.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("suma los grupos que comparten mes y país (p. ej. con y sin tipo de cliente)", () => {
    const r = toCommitPayload(success([agg({ customer: "b2c", netCents: 300 }), agg({ customer: "unknown", netCents: 200 })]));
    expect(r).toMatchObject({ ok: true, payload: { rows: [{ year: 2026, month: 1, destination_country: "DE", net_amount_cents: 500 }] } });
  });

  it("un mes y país con más devoluciones que ventas no se guarda (suelo en cero) y se cuenta; el mes sigue en `periods`", () => {
    const r = toCommitPayload(success([agg({ netCents: -500 }), agg({ arrivalCountry: "FR", netCents: 700 })], { skipped: { b2b_excluded: 2 } }));
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.payload.rows).toEqual([{ year: 2026, month: 1, destination_country: "FR", net_amount_cents: 700 }]);
    expect(r.payload.skipped).toEqual({ b2b_excluded: 2, negative_total: 1 });
    expect(r.payload.periods).toEqual(["2026-01"]);
  });

  it("un total de cero no inserta fila (pero el mes cuenta como cubierto para sustituir lo anterior)", () => {
    const r = toCommitPayload(success([agg({ netCents: 500 }), agg({ netCents: -500 })]));
    expect(r).toMatchObject({ ok: true, payload: { rows: [], periods: ["2026-01"] } });
  });

  it("falla cerrado ante lo que no puede guardarse: otra moneda, otra fuente, periodo o país mal formados, importes enormes", () => {
    expect(toCommitPayload(success([agg({ currency: "USD" })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ currency: undefined })]))).toEqual({ ok: false, code: "bad_input" });
    // Amazon y Shopify se admiten desde IMPORT-UI (se reducen al mismo modelo; ver import-marketplace-commit.test.ts).
    expect(toCommitPayload({ ...success([agg()]), source: "amazon_vtr" })).toMatchObject({ ok: true, payload: { source: "amazon_vtr" } });
    expect(toCommitPayload(success([agg({ period: "2019-01" })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ period: "2026-13" })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ arrivalCountry: "Germany" })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ netCents: MAX_STORED_CENTS + 1 })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ netCents: 1.5 })]))).toEqual({ ok: false, code: "bad_input" });
    expect(toCommitPayload(success([agg({ netCents: MAX_STORED_CENTS })]))).toMatchObject({ ok: true });
    expect(toCommitPayload(success([agg()], { rowsUsed: 0 }))).toEqual({ ok: false, code: "no_usable_rows" });
  });

  it("respeta los topes de sales_import_commit de la migración (36 periodos, 2.000 filas, importe y años de oss_sales)", async () => {
    const fs = await import("node:fs");
    const sql = fs.readFileSync("supabase/migrations/20261207120000_app_entitlements.sql", "utf8");
    expect(sql).toContain("cardinality(p_periods) not between 1 and 36");
    expect(sql).toContain("jsonb_array_length(p_rows) > 2000");
    expect(sql).toContain("^20[2-9][0-9]-(0[1-9]|1[0-2])$");
    expect(MAX_PERIODS).toBe(36);
    expect(MAX_GROUPS).toBe(2000);
    const app = fs.readFileSync("supabase/migrations/20261203230000_app_domain.sql", "utf8");
    expect(app).toContain("net_amount_cents bigint not null check (net_amount_cents between 0 and 100000000000)");
    expect(MAX_STORED_CENTS).toBe(100_000_000_000);
  });
});
