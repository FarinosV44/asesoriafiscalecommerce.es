/**
 * L1 de la verificación de 5a2652c: la ranura de subida de quien llama se libera cuando el hilo de revisión HA SALIDO, no al agotarse
 * el plazo. Se envuelve `Worker` para seguir cada hilo creado y se mira, en el instante en que `inspectPdf` resuelve, si ya salió.
 */
import { describe, expect, it, vi } from "vitest";

const created: Array<{ exited: boolean }> = [];
vi.mock("node:worker_threads", async (orig) => {
  const real = await orig<typeof import("node:worker_threads")>();
  class Tracked extends real.Worker {
    state = { exited: false };
    constructor(...a: ConstructorParameters<typeof real.Worker>) {
      super(...a);
      created.push(this.state);
      this.once("exit", () => {
        this.state.exited = true;
      });
    }
  }
  return { ...real, Worker: Tracked, default: { ...real, Worker: Tracked } };
});

const { inspectPdf, runPdfWorker } = await import("@/server/documents/pdf-inspect");

describe("el hilo de revisión ha salido cuando la promesa se resuelve", () => {
  it("plazo agotado: el resultado es timeout y el hilo ya salió", async () => {
    const before = created.length;
    // Una entrada que mantiene ocupado al hilo más que el plazo de 20 ms (el escáner recorre ~ 6 MB de basura).
    const input = new Uint8Array(6 * 1024 * 1024).fill(0x31);
    input.set(Buffer.from("%PDF-1.7\n"));
    const r = await inspectPdf(input, 20);
    expect(r.reason).toBe("timeout");
    expect(created.length).toBe(before + 1);
    expect(created[before]!.exited).toBe(true);
  });
  it("respuesta normal: también espera a la salida del hilo", async () => {
    const before = created.length;
    const r = await runPdfWorker(new Uint8Array(Buffer.from("%PDF-1.7\nno es un pdf\n")), { scanInput: true });
    expect(r.uninspectable).toBe(true);
    expect(created[before]!.exited).toBe(true);
  });
});
