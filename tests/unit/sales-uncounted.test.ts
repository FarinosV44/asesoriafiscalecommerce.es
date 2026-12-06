import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { homeCopy } from "@/content/platform/home-copy";
import { SKIP_GROUP, UNCOUNTED_GROUPS, parseSkipped, uncountedOf } from "@/lib/app/sales-uncounted";
import { salesCopy } from "@/content/platform/sales-copy";
import { buildStatusView } from "@/server/app/status-core";
import { importEntries } from "@/server/sales/view";

vi.mock("next/navigation", () => ({ usePathname: () => "/app/", useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/server/app/entity", () => ({ loadEntityDetail: async () => ({ complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }) }));
const { ThresholdCard } = await import("@/components/app/ThresholdCard");
const { loadSalesView, loadUncountedSales } = await import("@/server/sales/data");

/**
 * D7, M2: el contador solo suma lo guardado; lo que el archivo traía en otra moneda o con un importe ilegible queda fuera y la pantalla
 * debe decirlo siempre. Lo que se deja fuera a propósito (B2B, país propio) y lo de un archivo ya sustituido no se avisa.
 */
const imp = (status: string, skipped: Record<string, number>) => ({ status, skipped: parseSkipped(skipped) });

describe("uncountedOf / parseSkipped", () => {
  it("suma moneda, importe, fecha, país, tipo de cliente y totales negativos de las importaciones vigentes", () => {
    const u = uncountedOf([imp("completed", { currency_not_eur: 3, bad_currency: 1, bad_amount: 2, bad_date: 1, missing_country: 1, bad_customer: 4, negative_total: 1 })]);
    expect(u).toEqual({ total: 13, groups: { currency: 4, amount: 2, date: 1, country: 1, customer: 4, negative: 1 } });
  });
  it("no avisa de lo excluido a propósito ni de lo de un archivo sustituido", () => {
    expect(uncountedOf([imp("completed", { b2b_excluded: 50, own_country: 20, cancelled: 3, unpaid: 1, line_item_row: 9, transaction_type_other: 2 })])).toBeNull();
    expect(uncountedOf([imp("superseded", { currency_not_eur: 100 })])).toBeNull();
    expect(uncountedOf([])).toBeNull();
  });
  it("varias importaciones vigentes se suman", () => {
    expect(uncountedOf([imp("completed", { currency_not_eur: 2 }), imp("completed", { currency_not_eur: 5, bad_amount: 1 }), imp("superseded", { bad_amount: 9 })])).toEqual({ total: 8, groups: { currency: 7, amount: 1 } });
  });
  it("parseSkipped ignora códigos desconocidos, no enteros, negativos y formas que no son un objeto", () => {
    expect(parseSkipped({ currency_not_eur: 2, evil: 9, bad_amount: -1, bad_date: 1.5, missing_date: "3" })).toEqual({ currency_not_eur: 2, missing_date: 3 });
    for (const v of [null, undefined, "x", 5, ["bad_amount"]]) expect(parseSkipped(v)).toEqual({});
  });
  it("todo código de descarte tiene decisión (grupo o exclusión deliberada) y todo grupo tiene su texto en inglés y en español", () => {
    for (const g of UNCOUNTED_GROUPS) {
      expect(Object.values(SKIP_GROUP)).toContain(g);
      for (const lang of ["en", "es"] as const) expect(homeCopy(lang).threshold.uncountedReasons[g].length).toBeGreaterThan(5);
    }
  });
});

describe("importEntries conserva los recuentos de descarte", () => {
  it("saneados y por importación", () => {
    const [e] = importEntries([{ id: "i1", source: "csv_generic", periods: ["2026-03"], rows_read: 10, rows_used: 8, status: "completed", created_at: "2026-04-01T00:00:00Z", skipped: { currency_not_eur: 2, junk: 7 } }]);
    expect(e!.skipped).toEqual({ currency_not_eur: 2 });
  });
});

describe("ThresholdCard: aviso permanente de filas sin contar", () => {
  const view = (country = "DE") => buildStatusView({ entity: { country, vatNumber: null, createdAt: "" }, detail: { complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }, registrations: [], sales: [{ year: 2026, month: 3, destination_country: "FR", net_amount_cents: 912_345, source: "manual" }], today: "2026-12-05", lang: "en" });
  const render = (lang: "en" | "es", uncounted: ReturnType<typeof uncountedOf>, v = view()) => renderToStaticMarkup(createElement(ThresholdCard, { threshold: { ...v.threshold, lang }, lang, uncounted }));
  const u = uncountedOf([imp("completed", { currency_not_eur: 7, bad_amount: 2 })]);

  it("con filas sin contar lo dice en inglés y en español, con el recuento y los motivos", () => {
    const en = render("en", u);
    expect(en).toContain('data-testid="threshold-uncounted"');
    expect(en).toContain("9 rows in your imported files were left out");
    expect(en).toContain("a currency other than euros, or none; an amount we could not read");
    expect(en).toContain("may be higher than shown");
    const es = render("es", u);
    expect(es).toContain("9 filas de tus archivos importados se han dejado fuera");
    expect(es).toContain("pueden ser mayores");
  });
  it("una sola fila: singular", () => {
    expect(render("en", uncountedOf([imp("completed", { bad_amount: 1 })]))).toContain("1 row in your imported files was left out");
    expect(render("es", uncountedOf([imp("completed", { bad_amount: 1 })]))).toContain("Una fila de tus archivos importados se ha dejado fuera");
  });
  it("sin filas sin contar no hay aviso", () => {
    expect(render("en", null)).not.toContain("threshold-uncounted");
  });
  it("también con el estado «sin datos» (todo el archivo descartado): el aviso acompaña", () => {
    const none = buildStatusView({ entity: { country: "DE", vatNumber: null, createdAt: "" }, detail: { complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }, registrations: [], sales: [], today: "2026-12-05", lang: "en" });
    const html = renderToStaticMarkup(createElement(ThresholdCard, { threshold: { ...none.threshold, lang: "en" }, lang: "en", uncounted: u }));
    expect(html).toContain("threshold-no-data");
    expect(html).toContain("threshold-uncounted");
  });
});

describe("lectura de /app/ventas/ e Inicio: leen `skipped` de las importaciones vigentes", () => {
  /** Cliente de sesión simulado: cada tabla devuelve sus filas; registra columnas y filtros pedidos. */
  function fake(tables: Record<string, unknown[]>) {
    const seen: Array<{ table: string; cols: string; eq: Array<[string, unknown]> }> = [];
    const client = {
      from(table: string) {
        const q = { table, cols: "", eq: [] as Array<[string, unknown]> };
        const chain = {
          select: (c: string) => ((q.cols = c), chain),
          eq: (k: string, v: unknown) => (q.eq.push([k, v]), chain),
          gte: () => chain,
          order: () => chain,
          range: async (a: number, b: number) => (seen.push({ ...q }), { data: (tables[table] ?? []).slice(a, b + 1), error: null }),
        };
        return chain;
      },
    };
    return { client, seen };
  }
  const entity = { id: "e1", legalName: "Acme", country: "DE", vatNumber: null, createdAt: "", role: "owner" } as never;
  const importRow = (id: string, status: string, skipped: Record<string, number>) => ({ id, source: "csv_generic", periods: ["2026-03"], rows_read: 5, rows_used: 3, status, created_at: "2026-04-01T00:00:00Z", skipped });

  it("loadSalesView pide la columna skipped y devuelve el aviso solo de lo vigente", async () => {
    const { client, seen } = fake({ sales_imports: [importRow("a", "completed", { currency_not_eur: 4 }), importRow("b", "superseded", { currency_not_eur: 99 })] });
    const v = await loadSalesView({ supabase: client as never, entity }, "en", new Date("2026-12-05T10:00:00Z"));
    expect(seen.find((s) => s.table === "sales_imports")!.cols).toContain("skipped");
    expect(v.uncounted).toEqual({ total: 4, groups: { currency: 4 } });
  });
  it("loadUncountedSales lee solo las vigentes de la empresa y devuelve null si nada quedó fuera", async () => {
    const f = fake({ sales_imports: [importRow("a", "completed", { b2b_excluded: 9 })] });
    expect(await loadUncountedSales({ supabase: f.client as never, entity })).toBeNull();
    expect(f.seen[0]!.eq).toEqual(expect.arrayContaining([["entity_id", "e1"], ["status", "completed"]]));
    const g = fake({ sales_imports: [importRow("a", "completed", { bad_amount: 2 })] });
    expect(await loadUncountedSales({ supabase: g.client as never, entity })).toEqual({ total: 2, groups: { amount: 2 } });
  });
  it("si falla la lectura se propaga (no se enseña «nada sin contar» con datos sin leer)", async () => {
    const bad = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ order: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "x" } }) }) }) }) }) }) }) };
    await expect(loadUncountedSales({ supabase: bad as never, entity })).rejects.toThrow();
  });
});

describe("textos del borrado de una importación (D7, M2)", () => {
  it("avisan de que lo sustituido no vuelve a contar y de que subir aquel archivo saldría como duplicado", () => {
    expect(salesCopy("en").imports.removeNote).toMatch(/replaced does not count again/);
    expect(salesCopy("en").imports.removeNote).toMatch(/duplicate/);
    expect(salesCopy("es").imports.removeNote).toMatch(/no vuelve a contar/);
    expect(salesCopy("es").imports.removeNote).toMatch(/duplicado/);
  });
});
