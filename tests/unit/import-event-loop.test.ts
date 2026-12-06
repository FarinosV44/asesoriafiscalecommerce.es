import { describe, expect, it } from "vitest";
import { readGenericSales } from "@/lib/import/generic-sales";
import { streamCsv } from "@/lib/import/stream-csv";

/**
 * Auditoría de D7 (M1): leer un CSV que ya está en memoria no cedía nunca el bucle de eventos (una cola de microtareas por
 * porción, sin ninguna macrotarea), así que un archivo de 30 MB bloqueaba el proceso entre 1,4 y 2,7 s, atendiendo a nadie más,
 * y el plazo `maxMillis` no podía vencer porque su temporizador no llegaba a ejecutarse. Estas pruebas miden el mayor parón del
 * bucle de eventos mientras se lee un archivo grande.
 */
const MAX_PAUSE_MS = 150;

function build(header: string, row: string, bytes: number): Uint8Array {
  const n = Math.floor((bytes - header.length) / row.length);
  return Buffer.from(header + row.repeat(n), "utf8");
}

/** Ejecuta `work` y devuelve el mayor hueco entre dos pulsos de un temporizador de 1 ms. */
async function maxLoopPause(work: () => Promise<unknown>): Promise<number> {
  let last = performance.now();
  let max = 0;
  const iv = setInterval(() => {
    const t = performance.now();
    max = Math.max(max, t - last);
    last = t;
  }, 1);
  try {
    await work();
    await new Promise((r) => setTimeout(r, 5));
  } finally {
    clearInterval(iv);
  }
  return max;
}

const ROW = "2026-03,DE,123.45,EUR,B2C," + "x".repeat(72) + "\n";
const HEADER = "month,destination_country,net_amount,currency,customer_type,notes\n";

describe("lectura del CSV: no congela el bucle de eventos (D7, M1)", () => {
  it("streamCsv con 28 MB en memoria deja pasar al bucle de eventos en menos de 150 ms", async () => {
    const bytes = build(HEADER, ROW, 28 * 1024 * 1024);
    let rows = 0;
    const pause = await maxLoopPause(async () => {
      for await (const r of streamCsv(bytes, { maxRows: 1_000_000 })) if (r.length) rows += 1;
    });
    expect(rows).toBeGreaterThan(200_000);
    expect(pause).toBeLessThan(MAX_PAUSE_MS);
  }, 60_000);

  it("streamCsv con un solo trozo grande de un flujo también cede entre porciones", async () => {
    const bytes = build(HEADER, ROW, 20 * 1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    });
    const pause = await maxLoopPause(async () => {
      for await (const r of streamCsv(stream, { maxRows: 1_000_000 })) void r;
    });
    expect(pause).toBeLessThan(MAX_PAUSE_MS);
  }, 60_000);

  it("readGenericSales con un archivo en el tope también cede", async () => {
    const bytes = build(HEADER, ROW, 4 * 1024 * 1024);
    const pause = await maxLoopPause(() => readGenericSales(bytes, { ownCountry: "ES" }));
    expect(pause).toBeLessThan(MAX_PAUSE_MS);
  }, 60_000);

  it("el plazo maxMillis vence de verdad con una entrada en memoria (el temporizador llega a ejecutarse)", async () => {
    const bytes = build(HEADER, ROW, 28 * 1024 * 1024);
    const started = performance.now();
    await expect(
      (async () => {
        for await (const r of streamCsv(bytes, { maxRows: 1_000_000, maxMillis: 50 })) void r;
      })(),
    ).rejects.toMatchObject({ code: "timeout" });
    // Vence cerca del plazo, no al acabar de leer todo (más de un segundo).
    expect(performance.now() - started).toBeLessThan(1500);
  }, 60_000);
});
