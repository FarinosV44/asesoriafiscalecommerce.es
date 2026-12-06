import v8 from "node:v8";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { GENERIC_SALES_LIMITS } from "@/lib/import/limits";
import { handleSalesUpload, type SalesUploadDeps } from "@/server/sales/upload";

/**
 * Auditoría de D7 (B1): mientras se analizaba el archivo seguían vivas tres copias (el cuerpo leído, el `FormData` y el
 * `arrayBuffer()` del archivo; unos 15 MB con un archivo de 5 MB). Ahora el cuerpo se suelta al partir el multipart y el lector recibe
 * porciones de 64 KB del archivo: no queda ninguna copia más en memoria de montículo externo (el contenido del `File` vive aparte y no
 * cuenta). Se mide con el recolector de basura forzado en mitad del análisis y se toma el MÍNIMO de varias muestras, porque la memoria de los
 * búferes muertos se libera de forma diferida y una sola muestra sería caprichosa.
 */
v8.setFlagsFromString("--expose-gc");
const gc = vm.runInNewContext("gc") as () => void;
const MiB = 1024 * 1024;
const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function csvBytes(size: number): Uint8Array {
  const header = "month,destination_country,net_amount,currency,customer_type,notes\n";
  const row = "2026-03,DE,123.45,EUR,B2C," + "x".repeat(78) + "\n";
  const n = Math.floor((size - header.length) / row.length);
  return Buffer.from(header + row.repeat(n), "utf8");
}

describe("subida: copias vivas del archivo durante el análisis (D7, B1)", () => {
  it("con un archivo en el tope no queda ninguna copia más del archivo en memoria (antes, tres)", async () => {
    const size = GENERIC_SALES_LIMITS.maxBytes - 4096;
    const f = new FormData();
    f.set("file", new File([csvBytes(size) as BlobPart], "ventas.csv", { type: "text/csv" }));
    f.set("notice", "accepted");
    f.set("confirmPartial", "1");
    const req = new Request(`http://localhost/api/app/upload/ventas/?entity=${ENTITY}`, { method: "POST", body: f });
    // Lo que el propio ensayo retiene (el archivo y su FormData) queda en la base: se mide solo lo que añade el manejador.
    gc();
    const base = process.memoryUsage().arrayBuffers;
    const samples: number[] = [];
    let slices = 0;
    const deps: SalesUploadDeps = {
      lang: async () => "en",
      sameOrigin: () => true,
      access: async () => ({ userId: "u1", role: "member", country: "ES" }),
      allow: () => true,
      csvAllowed: async () => true,
      committer: () => ({ commit: async () => ({ ok: true, importId: "x", outcome: "created" }) }),
      readerHooks: {
        onBytes: () => {
          if (++slices % 8 === 0 && slices <= 64) {
            gc();
            samples.push(process.memoryUsage().arrayBuffers - base);
          }
        },
      },
    };
    const res = await handleSalesUpload(req, deps);
    expect(res.status).toBe(201);
    expect(samples.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...samples)).toBeLessThan(size * 0.5);
  }, 60_000);
});
