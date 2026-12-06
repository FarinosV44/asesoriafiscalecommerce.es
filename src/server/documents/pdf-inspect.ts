import { Worker } from "node:worker_threads";
import { installDecodeGuard, PDF_REWRITE_LIMITS, rewritePdf, type PdfRewriteResult } from "@/lib/documents/pdf-rewrite";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";

/**
 * Revisión y REESCRITURA de un PDF en un HILO APARTE con plazo (D8, auditoría F1; D-078): el hilo principal nunca se queda atrapado en
 * un archivo hostil (el bucle de eventos sigue atendiendo a las demás personas) y, si la revisión no acaba a tiempo, revienta de
 * memoria o falla de cualquier modo, el resultado es «no inspeccionable» y el archivo se rechaza (falla cerrado). El hilo recibe una
 * copia de los bytes, un entorno vacío (sin secretos) y topes de memoria; se termina siempre al acabar.
 *
 * Qué hace el hilo, por este orden:
 *  1. `scanPdf` sobre la ENTRADA (defensa en profundidad: rechaza lo cifrado, activo o no inspeccionable con el mensaje de siempre).
 *  2. Carga la biblioteca de reescritura y le instala el tope de descompresión (`installDecodeGuard`).
 *  3. `rewritePdf`: reconstruye el PDF, borra de lo reconstruido lo que no debe estar y vuelve a pasar `scanPdf` sobre la SALIDA.
 * Lo que sale es `output`: los únicos bytes que se guardan. Una respuesta limpia sin `output` es un error (falla cerrado).
 *
 * El código del hilo son `scanPdf`, `installDecodeGuard` y `rewritePdf` serializadas con `toString()` (autocontenidas a propósito: ver
 * sus comentarios), así que no dependen de que haya un archivo suelto que localizar en el despliegue. La biblioteca
 * (`@cantoo/pdf-lib`, fijada en la versión exacta de `package.json`) se carga DENTRO del hilo con `require` desde `process.cwd()`
 * (`npm ci` deja `node_modules` en el despliegue): el empaquetador de Next no la ve, así que no hay nada que excluir ni versión
 * duplicada, y se carga siempre el mismo formato (CommonJS), que es donde se instala el tope. Los módulos de flujos se cargan por ruta
 * absoluta porque el `exports` del paquete no deja entrar a `core/streams/`.
 */
export const PDF_INSPECT_TIMEOUT_MS = 4_000;

/**
 * Plazo efectivo: 4 s, o el valor (entero entre 1.000 y 10.000 ms) de la variable de entorno `PDF_INSPECT_TIMEOUT_MS`. Existe porque el
 * plazo es de reloj, no de CPU: cargar la biblioteca de reescritura cuesta unos 250 a 450 ms en una máquina libre y varios segundos en
 * una saturada (la suite de pruebas en paralelo, un servidor compartido), donde un PDF legítimo se rechazaría por plazo. Cualquier
 * otro valor se ignora y vale el de 4 s: no se puede apagar el plazo.
 */
export function pdfInspectTimeoutMs(env: Record<string, string | undefined> = process.env): number {
  const raw = env.PDF_INSPECT_TIMEOUT_MS;
  const n = raw !== undefined && /^[0-9]{4,5}$/.test(raw) ? Number(raw) : NaN;
  return n >= 1_000 && n <= 10_000 ? n : PDF_INSPECT_TIMEOUT_MS;
}

const WORKER_SOURCE = `const { parentPort, workerData } = require("node:worker_threads");
const zlib = require("node:zlib");
const nodePath = require("node:path");
const nodeModule = require("node:module");
const limits = ${JSON.stringify(PDF_REWRITE_LIMITS)};
const scan = (${scanPdf.toString()});
const installGuard = (${installDecodeGuard.toString()});
const rewrite = (${rewritePdf.toString()});
const send = (r) => parentPort.postMessage(r, r.output ? [r.output.buffer] : []);
(async () => {
  const input = workerData.bytes;
  if (workerData.scanInput) {
    const first = scan(input, zlib);
    if (first.encrypted || first.active || first.uninspectable) { send({ encrypted: first.encrypted, active: first.active, uninspectable: first.uninspectable, detail: "input_scan" }); return; }
  }
  const req = nodeModule.createRequire(nodePath.join(process.cwd(), "pdf-worker.cjs"));
  const main = req.resolve("@cantoo/pdf-lib");
  const lib = req(main);
  const dir = nodePath.join(nodePath.dirname(main), "core", "streams");
  const load = (n) => req(nodePath.join(dir, n + ".js")).default;
  const guard = installGuard(load("DecodeStream"), ["FlateStream", "LZWStream", "Ascii85Stream", "AsciiHexStream", "RunLengthStream", "DecryptStream"].map(load), limits);
  send(await rewrite(input, { lib, guard, scan, zlib, limits }));
})().catch(() => send({ workerError: true }));`;

/**
 * Resultado de `inspectPdf`: el de `scanPdf`, los bytes reconstruidos si se aceptó (`output`: lo ÚNICO que se guarda), un código de
 * motivo sin datos del archivo (`detail`) y, cuando el hilo no llegó a dar uno, el motivo. `timeout` es el plazo agotado (el archivo
 * hostil o muy pesado); `worker_error` es un hilo que falló, se quedó sin memoria o contestó algo ilegible. En ambos el archivo se
 * rechaza como no inspeccionable, pero un plazo agotado en un PDF legítimo es un fallo de rendimiento que hay que ver, no uno más.
 */
export type PdfInspection = PdfInfo & { output?: Uint8Array; detail?: string; reason?: "timeout" | "worker_error" };

const REJECT: PdfInfo = { encrypted: false, active: false, uninspectable: true };
const TIMED_OUT: PdfInspection = { ...REJECT, reason: "timeout" };
const FAILED: PdfInspection = { ...REJECT, reason: "worker_error" };

/** Valida lo que contesta el hilo: tres booleanos y, solo si todo está limpio, los bytes reconstruidos (y entonces tienen que existir). */
function parseAnswer(m: unknown): PdfInspection {
  const o = (m && typeof m === "object" ? m : {}) as Partial<Record<keyof PdfRewriteResult | "workerError", unknown>>;
  if (o.workerError === true) return FAILED;
  if (typeof o.encrypted !== "boolean" || typeof o.active !== "boolean" || typeof o.uninspectable !== "boolean") return FAILED;
  const detail = typeof o.detail === "string" && /^[a-z_]{1,40}$/.test(o.detail) ? o.detail : undefined;
  const clean = !o.encrypted && !o.active && !o.uninspectable;
  if (!clean) return { encrypted: o.encrypted, active: o.active, uninspectable: o.uninspectable, ...(detail ? { detail } : {}) };
  if (!(o.output instanceof Uint8Array) || o.output.byteLength === 0) return FAILED;
  return { encrypted: false, active: false, uninspectable: false, output: o.output };
}

/**
 * Ejecuta el hilo. `scanInput` apagado solo lo usan las pruebas (para llegar a la reescritura con una entrada que la revisión de
 * entrada ya rechazaría); `inspectPdf`, el camino de producción, lo lleva siempre encendido.
 */
export function runPdfWorker(bytes: Uint8Array, opts: { scanInput: boolean; timeoutMs?: number }): Promise<PdfInspection> {
  const timeoutMs = opts.timeoutMs ?? pdfInspectTimeoutMs();
  return new Promise<PdfInspection>((resolve) => {
    let settled = false;
    let answer: PdfInspection = FAILED;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let worker: Worker | undefined;
    // La promesa (y con ella la ranura de subida de quien llama) se resuelve cuando el hilo HA SALIDO, no al agotar el plazo: un hilo
    // que sigue vivo tras el plazo seguiría ocupando memoria y CPU mientras la ranura ya estaría libre para otra subida.
    let done = false;
    const resolveOnce = () => {
      if (done) return;
      done = true;
      resolve(answer);
    };
    const finish = (r: PdfInspection) => {
      if (settled) return;
      settled = true;
      answer = r;
      if (timer) clearTimeout(timer);
      if (!worker) return resolveOnce();
      worker.terminate().then(
        () => {},
        () => resolveOnce(),
      );
    };
    try {
      const copy = new Uint8Array(bytes);
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: { bytes: copy, scanInput: opts.scanInput },
        transferList: [copy.buffer],
        env: {},
        resourceLimits: { maxOldGenerationSizeMb: 512, maxYoungGenerationSizeMb: 64, stackSizeMb: 4 },
      });
    } catch {
      finish(FAILED);
      return;
    }
    timer = setTimeout(() => finish(TIMED_OUT), timeoutMs);
    worker.once("message", (m: unknown) => finish(parseAnswer(m)));
    worker.once("error", () => finish(FAILED));
    worker.once("exit", () => {
      finish(FAILED);
      resolveOnce();
    });
  });
}

export function inspectPdf(bytes: Uint8Array, timeoutMs: number = pdfInspectTimeoutMs()): Promise<PdfInspection> {
  return runPdfWorker(bytes, { scanInput: true, timeoutMs });
}
