/**
 * F8 de la auditoría: los repositorios paginan hasta una página VACÍA (o el tope duro), no hasta la primera página corta. Con
 * `db-max-rows` de PostgREST por debajo del tamaño de página (por ejemplo 500), la primera respuesta ya es «corta» aunque quede
 * mucho por leer, y parar ahí devolvía una lista truncada sin error.
 */
import { describe, expect, it } from "vitest";
import { supabaseEprRepo, type SupabaseLike as EprClient } from "@/server/epr/supabase-repo";
import { supabaseProductsRepo, type SupabaseLike as ProductsClient } from "@/server/products/supabase-repo";

/** Cliente con `max-rows`: aplica el rango pedido a `data` y nunca devuelve más de `maxRows` filas. */
function rangeClient(data: Record<string, unknown>[], maxRows: number) {
  const requests: string[] = [];
  const builder = (range?: [number, number]): Record<string, unknown> => {
    const b: Record<string, unknown> = {
      eq: () => b,
      order: () => b,
      select: () => b,
      range: (a: number, z: number) => builder([a, z]),
      then: (ok: (v: unknown) => unknown) => {
        const [a, z] = range ?? [0, Number.MAX_SAFE_INTEGER];
        requests.push(`${a}-${z}`);
        const rows = data.slice(a, Math.min(z + 1, a + maxRows));
        return Promise.resolve({ data: rows, error: null }).then(ok);
      },
    };
    return b;
  };
  const client = { from: () => ({ select: () => builder() }) };
  return { client, requests };
}

const product = (i: number) => ({ id: `p${i}`, entity_id: "e", name: `P${i}`, sku: null, category: "general", countries_sold: [] });
const quantity = (i: number) => ({ id: `q${i}`, entity_id: "e", country: "ES", stream: "other", category: `c${i}`, year: 2026, period: "Y", unit: "kg", quantity: "1" });

describe("paginación hasta página vacía", () => {
  it("productos: con max-rows 500 se leen las 1.300 filas, sin repetir ni saltar ninguna", async () => {
    const { client, requests } = rangeClient(Array.from({ length: 1300 }, (_, i) => product(i)), 500);
    const rows = await supabaseProductsRepo(client as unknown as ProductsClient).listProducts("e");
    expect(rows).toHaveLength(1300);
    expect(new Set(rows.map((r) => r.id)).size).toBe(1300);
    expect(rows.map((r) => r.id)).toEqual(Array.from({ length: 1300 }, (_, i) => `p${i}`));
    expect(requests).toEqual(["0-999", "500-1499", "1000-1999", "1300-1999"]);
  });

  it("productos: no pasa del tope duro de 2.000 aunque haya más filas", async () => {
    const { client } = rangeClient(Array.from({ length: 2600 }, (_, i) => product(i)), 1000);
    expect(await supabaseProductsRepo(client as unknown as ProductsClient).listProducts("e")).toHaveLength(2000);
  });

  it("cantidades de EPR: con max-rows 700 se leen las 3.100 filas y numeric pasa a número", async () => {
    const { client } = rangeClient(Array.from({ length: 3100 }, (_, i) => quantity(i)), 700);
    const rows = await supabaseEprRepo(client as unknown as EprClient).listQuantities("e");
    expect(rows).toHaveLength(3100);
    expect(new Set(rows.map((r) => r.id)).size).toBe(3100);
    expect(rows[0].quantity).toBe(1);
  });

  it("una lista vacía hace una sola petición y una exacta de 1.000 hace dos", async () => {
    const empty = rangeClient([], 1000);
    expect(await supabaseProductsRepo(empty.client as unknown as ProductsClient).listProducts("e")).toEqual([]);
    expect(empty.requests).toEqual(["0-999"]);
    const exact = rangeClient(Array.from({ length: 1000 }, (_, i) => product(i)), 1000);
    expect(await supabaseProductsRepo(exact.client as unknown as ProductsClient).listProducts("e")).toHaveLength(1000);
    expect(exact.requests).toEqual(["0-999", "1000-1999"]);
  });
});
