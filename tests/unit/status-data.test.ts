/**
 * Lectura de los datos de la empresa para Inicio y Países y registros. Auditoría de D5 (L4): con un `db-max-rows` de PostgREST
 * por debajo del tamaño de página, una página corta no es el final (F8 de APP-DESIGN §2.12). La paginación avanza por las filas
 * recibidas, sigue hasta una página vacía y falla cerrada al llegar al tope duro, en vez de calcular el estado con datos cortados.
 */
import { describe, expect, it } from "vitest";
import { buildStatusView, ossSaleRows } from "@/server/app/status-core";
import { fetchAll, loadEntityData } from "@/server/app/status-data";

/** PostgREST falso con `db-max-rows`: nunca devuelve más de `maxRows` filas por petición, pida lo que pida. */
function fakeSupabase(tables: Record<string, unknown[]>, maxRows: number, calls: Array<[number, number]> = []) {
  return {
    from(t: string) {
      const all = tables[t] ?? [];
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "is", "not", "gte"]) q[m] = () => q;
      q.range = async (a: number, b: number) => {
        calls.push([a, b]);
        return { data: all.slice(a, Math.min(b + 1, a + maxRows)), error: null };
      };
      return q;
    },
  };
}

const sale = (i: number) => ({ year: 2026, month: 1 + (i % 11), destination_country: "FR", net_amount_cents: 10_000, source: "manual", id: i });

describe("fetchAll", () => {
  const pageOf = (rows: unknown[], cap: number) => async (a: number, b: number) => ({ data: rows.slice(a, Math.min(b + 1, a + cap)), error: null });

  it("lee todo aunque el servidor devuelva páginas más cortas que el tamaño pedido (db-max-rows = 500, 1.200 filas)", async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => i);
    expect(await fetchAll(pageOf(rows, 500))).toEqual(rows);
  });
  it("avanza por las filas recibidas: no se saltan filas ni se repiten", async () => {
    const rows = Array.from({ length: 2500 }, (_, i) => i);
    const calls: number[] = [];
    const out = await fetchAll(async (a, b) => (calls.push(a), pageOf(rows, 700)(a, b)));
    expect(out).toHaveLength(2500);
    expect(new Set(out).size).toBe(2500);
    expect(calls).toEqual([0, 700, 1400, 2100, 2500]);
  });
  it("una lista vacía y una página justa terminan con una página vacía", async () => {
    expect(await fetchAll(pageOf([], 1000))).toEqual([]);
    const rows = Array.from({ length: 1000 }, (_, i) => i);
    expect(await fetchAll(pageOf(rows, 1000))).toHaveLength(1000);
  });
  it("falla cerrada si la consulta falla o si se llega al tope duro con filas todavía por leer", async () => {
    await expect(fetchAll(async () => ({ data: null, error: { message: "x" } }))).rejects.toThrow("status_unavailable");
    const endless = async (a: number) => ({ data: Array.from({ length: 1000 }, (_, i) => a + i), error: null });
    await expect(fetchAll(endless, 3000)).rejects.toThrow("status_unavailable");
  });
  it("llegar justo al tope con la página siguiente vacía es válido", async () => {
    const rows = Array.from({ length: 3000 }, (_, i) => i);
    expect(await fetchAll(pageOf(rows, 1000), 3000)).toHaveLength(3000);
  });
});

describe("loadEntityData con db-max-rows bajo", () => {
  it("1.200 ventas de 100 € se leen enteras y el umbral las cuenta todas", async () => {
    const sales = Array.from({ length: 1200 }, (_, i) => sale(i));
    const data = await loadEntityData(fakeSupabase({ oss_sales: sales }, 500) as never, "e", 2026);
    expect(data.sales).toHaveLength(1200);
    const view = buildStatusView({ entity: { country: "DE", vatNumber: null, createdAt: "" }, detail: { complianceProfile: {}, intraEuOperations: null, intrastatObliged: null }, registrations: [], sales: ossSaleRows(data.sales), today: "2026-12-06", lang: "en" });
    expect(view.threshold.currentYearCents).toBe(1200 * 10_000);
    expect(view.threshold.state).toBe("exceeded_current_year");
  });
});
