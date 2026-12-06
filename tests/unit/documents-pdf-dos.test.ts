import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { withXref } from "./helpers/pdf-xref";

/**
 * Re-auditoría de D8 (H1-bis): denegación de servicio. Entradas hostiles de ~10 MB CON una xref válida (para que el recorrido y la
 * búsqueda de cabeceras en cadenas y datos crudos corran de verdad): cada una se revisa en menos de 1 s de CPU y por el hilo con plazo.
 * El combustible global de `scanPdf` es lo que garantiza que ninguna estructura rara las haga cuadráticas.
 */
const L = (s: string) => Buffer.from(s, "latin1");
const MB = 10 * 1024 * 1024 - 8192;
const fill = (unit: string, size = MB) => L(unit.repeat(Math.ceil(size / unit.length))).subarray(0, size);
const inStream = (data: Buffer, len = `${data.length}`) => Buffer.concat([L(`%PDF-1.7\n1 0 obj\n<< /Length ${len} >>\nstream\n`), data, L("\nendstream\nendobj\n")]);
const sp = (k: number) => "1" + " ".repeat(k);
const T = "obj"; // fuerza a la búsqueda de cabeceras a recorrer los datos (solo se recorren si hay «obj»)

const cases: Record<string, () => Buffer> = {
  "datos: «1 » repetido, con un obj al final": () => inStream(Buffer.concat([fill("1 "), L(T)])),
  "datos: «1 0 » repetido": () => inStream(Buffer.concat([fill("1 0 "), L(T)])),
  "datos: dígito + 4096 espacios": () => inStream(Buffer.concat([fill(sp(4096)), L(T)])),
  "datos: dígito + 1 MB de espacios": () => inStream(Buffer.concat([fill(sp(1 << 20)), L(T)])),
  "datos: «1 %» sin saltos de línea (comentarios solapados)": () => inStream(Buffer.concat([fill("1 %"), L(T)])),
  "datos: «1 %\n» con comentarios cortos": () => inStream(Buffer.concat([fill("1 %x\n"), L(T)])),
  "datos: «1 2 %» sin saltos": () => inStream(Buffer.concat([fill("1 2 %"), L(T)])),
  "datos: «xstreamx» repetido": () => inStream(fill("xstreamx")),
  "datos: «endstreaX» repetido": () => inStream(fill("endstreaX ")),
  "cadena de 10 MB con dígitos y espacios": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n<< /X ("), fill("1 ", MB - 100), L("obj) >>\nendobj\n")]),
  "cadena de 10 MB de «1 %»": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n<< /X ("), fill("1 %", MB - 100), L("obj) >>\nendobj\n")]),
  "primer nivel: «1 0 obj » repetido": () => Buffer.concat([L("%PDF-1.7\n"), fill("1 0 obj ")]),
  "primer nivel: «1 0 obj <<>> » repetido": () => Buffer.concat([L("%PDF-1.7\n"), fill("1 0 obj <<>> ")]),
  "primer nivel: «1 %» repetido": () => Buffer.concat([L("%PDF-1.7\n"), fill("1 %")]),
  "primer nivel: dígitos y espacios": () => Buffer.concat([L("%PDF-1.7\n"), fill("1 2 3 4 5 ")]),
  "300 flujos pequeños y 10 MB sin cabeceras": () =>
    Buffer.concat([L("%PDF-1.7\n"), L("1 0 obj\n<< /Length 1 >>\nstream\nx\nendstream\nendobj\n".repeat(299)), inStream(fill("1 "))]),
  "dict con 1 M de claves": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n<< "), fill("/A 1 ", MB - 100), L(">>\nendobj\n")]),
  "array de 5 M de enteros": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n[ "), fill("1 ", MB - 100), L("]\nendobj\n")]),
  "Flate de 6 MB de ceros con cola de espacios": () => inStream(Buffer.concat([zlib.deflateSync(Buffer.alloc(6 * 1024 * 1024 - 64)), fill(" ", 3 * 1024 * 1024)])),
};

describe("denegación de servicio con xref válida (10 MB hostiles)", () => {
  for (const [name, make] of Object.entries(cases)) {
    it(`${name}: menos de 1 s, resultado definido y sin colgar el hilo`, async () => {
      const bytes = new Uint8Array(withXref(make()));
      expect(bytes.length).toBeGreaterThan(3 * 1024 * 1024);
      // Tiempo de CPU (no de reloj) y el mejor de cinco intentos: un algoritmo lento lo es siempre; una pausa por otros procesos
      // compitiendo por el procesador (la suite corre en paralelo con otras tareas) no debe tumbar la prueba.
      let ms = Infinity;
      let r: PdfInfo = scanPdf(bytes, zlib);
      for (let i = 0; i < 5 && ms >= 1_000; i++) {
        const c0 = process.cpuUsage();
        r = scanPdf(bytes, zlib);
        const cpu = process.cpuUsage(c0);
        ms = Math.min(ms, (cpu.user + cpu.system) / 1000);
      }
      expect(ms, `scanPdf tardó ${ms.toFixed(0)} ms (mejor de cinco)`).toBeLessThan(1_000);
      expect(typeof r.uninspectable).toBe("boolean");
      const w = await inspectPdf(bytes);
      expect(w).toEqual(r);
    }, 30_000);
  }
});
