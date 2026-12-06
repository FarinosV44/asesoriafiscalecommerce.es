import { Worker } from "node:worker_threads";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";

/**
 * Revisión de un PDF en un HILO APARTE con plazo (D8, auditoría F1): el hilo principal nunca se queda atrapado en un archivo hostil
 * (el bucle de eventos sigue atendiendo a las demás personas) y, si la revisión no acaba a tiempo, revienta de memoria o falla de
 * cualquier modo, el resultado es «no inspeccionable» y el archivo se rechaza (falla cerrado). El hilo recibe una copia de los bytes,
 * un entorno vacío (sin secretos) y topes de memoria; se termina siempre al acabar.
 *
 * El código del hilo es la propia `scanPdf` serializada con `toString()` (autocontenida a propósito: ver su comentario), así que no
 * depende de que haya un archivo suelto que localizar en el despliegue.
 */
export const PDF_INSPECT_TIMEOUT_MS = 4_000;

const WORKER_SOURCE = `const { parentPort, workerData } = require("node:worker_threads");
const zlib = require("node:zlib");
const scan = (${scanPdf.toString()});
parentPort.postMessage(scan(workerData, zlib));`;

/**
 * Resultado de `inspectPdf`: el de `scanPdf` y, cuando el hilo no llegó a dar uno, el motivo. `timeout` es el plazo agotado (el archivo
 * hostil o muy pesado); `worker_error` es un hilo que falló, se quedó sin memoria o contestó algo ilegible. En ambos el archivo se rechaza
 * como no inspeccionable, pero un plazo agotado en un PDF legítimo es un fallo de rendimiento que hay que ver, no uno más.
 */
export type PdfInspection = PdfInfo & { reason?: "timeout" | "worker_error" };

const REJECT: PdfInfo = { encrypted: false, active: false, uninspectable: true };
const TIMED_OUT: PdfInspection = { ...REJECT, reason: "timeout" };
const FAILED: PdfInspection = { ...REJECT, reason: "worker_error" };

export function inspectPdf(bytes: Uint8Array, timeoutMs: number = PDF_INSPECT_TIMEOUT_MS): Promise<PdfInspection> {
  return new Promise<PdfInspection>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let worker: Worker | undefined;
    const finish = (r: PdfInspection) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      void worker?.terminate().catch(() => {});
      resolve(r);
    };
    try {
      const copy = new Uint8Array(bytes);
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: copy,
        transferList: [copy.buffer],
        env: {},
        resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 64, stackSizeMb: 4 },
      });
    } catch {
      finish(FAILED);
      return;
    }
    timer = setTimeout(() => finish(TIMED_OUT), timeoutMs);
    worker.once("message", (m: unknown) => {
      const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
      if (typeof o.encrypted === "boolean" && typeof o.active === "boolean" && typeof o.uninspectable === "boolean") finish({ encrypted: o.encrypted, active: o.active, uninspectable: o.uninspectable });
      else finish(FAILED);
    });
    worker.once("error", () => finish(FAILED));
    worker.once("exit", () => finish(FAILED));
  });
}
