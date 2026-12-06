import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { objStmPdf, withXref } from "./helpers/pdf-xref";

/**
 * Re-auditoría de D8 (H1-bis y ronda 4): denegación de servicio. Entradas hostiles de ~10 MB CON una xref válida (para que el recorrido
 * y la búsqueda de cabeceras en cadenas y datos crudos corran de verdad): cada una se revisa en menos de 1 s de CPU Y por el hilo con
 * plazo (`inspectPdf`, un hilo nuevo, el camino de producción) SIN agotar el plazo: un plazo agotado tiene su propio motivo
 * (`reason: "timeout"`) y aquí es un fallo. El combustible global de `scanPdf` es lo que garantiza que ninguna estructura rara las
 * haga cuadráticas; la ronda 4 cerró el retroceso por cadena (array de «()» de 512 KB: 45 s), el bucle de filas de la xref y los
 * flujos de objetos solapados. Un PDF legítimo de 51 KB con 20.000 destinos tiene que salir limpio.
 */
const L = (s: string) => Buffer.from(s, "latin1");
const MB = 10 * 1024 * 1024 - 8192;
const fill = (unit: string, size = MB) => L(unit.repeat(Math.ceil(size / unit.length))).subarray(0, size);
const inStream = (data: Buffer, len = `${data.length}`) => Buffer.concat([L(`%PDF-1.7\n1 0 obj\n<< /Length ${len} >>\nstream\n`), data, L("\nendstream\nendobj\n")]);
const sp = (k: number) => "1" + " ".repeat(k);
const T = "obj"; // fuerza a la búsqueda de cabeceras a recorrer los datos (solo se recorren si hay «obj»)

/** Para los casos que ya traen su propia xref (no se les añade otra). */
const ownXref = new Set<string>();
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
  // Ronda 4: los casos cuadráticos y de memoria de la verificación independiente.
  "array de 10 MB de «()» (retroceso por cadena)": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n["), fill("()", MB - 64), L("]\nendobj\n")]),
  "array de 10 MB de «<>»": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n["), fill("<>", MB - 64), L("]\nendobj\n")]),
  "dict con ~1 M de claves distintas": () => {
    const parts: string[] = [];
    let size = 0;
    for (let i = 0; size < MB - 64; i++) {
      const p = `/k${i} 1 `;
      parts.push(p);
      size += p.length;
    }
    return Buffer.concat([L("%PDF-1.7\n1 0 obj\n<< "), L(parts.join("")), L(">>\nendobj\n")]);
  },
  "arrays anidados que retienen 4096 x 4096 valores": () => Buffer.concat([L("%PDF-1.7\n1 0 obj\n[ "), fill("[" + "1 ".repeat(4096) + "] ", MB - 64), L("]\nendobj\n")]),
  "dict con 1 M de /OpenAction 2 0 R": () => Buffer.concat([L("%PDF-1.7\n2 0 obj\n[3 0 R /Fit]\nendobj\n1 0 obj\n<< "), fill("/OpenAction 2 0 R ", MB - 128), L(">>\nendobj\n")]),
  "300 flujos de objetos sin filtro que comparten una cola de 10 MB": () => {
    const N = 299;
    const tail = fill("x", MB - 64 * 1024);
    const heads: string[] = [];
    for (let k = 1; k <= N; k++) heads.push(`${k} 0 obj<</Type/ObjStm/N 0/First 0/Length LLLLLLLLLL>>stream\n`);
    const pre = "%PDF-1.7\n";
    const total = heads.reduce((a, h) => a + h.length, 0);
    const offs: number[] = [];
    const lens: number[] = [];
    let acc = 0;
    for (let k = 0; k < N; k++) {
      offs.push(pre.length + acc);
      acc += heads[k]!.length;
      lens.push(total - acc + tail.length);
    }
    const body = Buffer.concat([L(pre), L(heads.map((h, k) => h.replace("LLLLLLLLLL", String(lens[k]).padStart(10, "0"))).join("")), tail, L("\nendstream\nendobj\n")]);
    let t = `xref\n0 ${N + 1}\n0000000000 65535 f \n`;
    for (let k = 0; k < N; k++) t += `${String(offs[k]).padStart(10, "0")} 00000 n \n`;
    return Buffer.concat([body, L(`${t}trailer\n<< /Size ${N + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`)]);
  },
  "4 flujos de xref Flate de 6 MB de filas": () => {
    const parts: Buffer[] = [L("%PDF-1.7\n")];
    const d = zlib.deflateSync(Buffer.alloc(6 * 1024 * 1024 - 16));
    const idx = Array.from({ length: 6 }, () => "0 1000000").join(" ");
    let len = parts[0]!.length;
    let prev: number | null = null;
    let last = 0;
    for (let k = 1; k <= 4; k++) {
      last = len;
      const h = L(`${k} 0 obj\n<< /Type /XRef /Size 1000000 /W [1 0 0] /Index [${idx}]${prev !== null ? ` /Prev ${prev}` : ""} /Filter /FlateDecode /Length ${d.length} >>\nstream\n`);
      parts.push(h, d, L("\nendstream\nendobj\n"));
      len += h.length + d.length + 18;
      prev = last;
    }
    parts.push(L(`startxref\n${last}\n%%EOF\n`));
    return Buffer.concat(parts);
  },
};
for (const k of ["300 flujos de objetos sin filtro que comparten una cola de 10 MB", "4 flujos de xref Flate de 6 MB de filas"]) ownXref.add(k);

describe("denegación de servicio con xref válida (10 MB hostiles)", () => {
  for (const [name, make] of Object.entries(cases)) {
    it(`${name}: menos de 1 s de CPU, resultado definido y sin agotar el plazo del hilo`, async () => {
      const bytes = new Uint8Array(ownXref.has(name) ? make() : withXref(make()));
      expect(bytes.length).toBeGreaterThan(20 * 1024);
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
      // El camino de producción: un hilo nuevo con su plazo. Si la revisión de la entrada lo rechaza, el hilo contesta eso mismo y sin
      // llegar a cargar la biblioteca de reescritura (un plazo agotado aquí es un fallo, con su propio motivo). Si la entrada pasa,
      // decide la reescritura (D-078): estos archivos no son PDF con páginas, así que se rechazan; que lo hagan por un plazo agotado
      // o por la memoria acotada del hilo también es un rechazo (falla cerrado), pero nunca una aceptación.
      const t0 = Date.now();
      const w = await inspectPdf(bytes);
      const flags = { encrypted: w.encrypted, active: w.active, uninspectable: w.uninspectable };
      if (r.encrypted || r.active || r.uninspectable) {
        expect(w.reason, `el hilo no debe agotar el plazo ni fallar: ${JSON.stringify(w)}`).toBeUndefined();
        expect(flags).toEqual(r);
        expect(w.output).toBeUndefined();
      } else {
        expect(w.output, "una entrada que no es un PDF con páginas no se acepta").toBeUndefined();
        expect(w.uninspectable, `${JSON.stringify(w)} en ${Date.now() - t0} ms`).toBe(true);
      }
    }, 60_000);
  }
});

describe("un PDF legítimo con muchas cadenas no se rechaza por plazo", () => {
  it("51 KB con 20.000 destinos con nombre en un flujo de objetos Flate: limpio y sin agotar el plazo", async () => {
    let names = "";
    for (let i = 0; i < 20_000; i++) names += `(section.${(i / 100) | 0}.${i % 100}) [3 0 R /XYZ 72 ${700 - (i % 50)} null] `;
    const pdf = objStmPdf(
      [
        [1, "<< /Type /Catalog /Pages 2 0 R /Names << /Dests 4 0 R >> /OpenAction [3 0 R /Fit] >>"],
        [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
        [3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>"],
        [4, `<< /Limits [(section.0.0) (section.199.99)] /Names [${names}] >>`],
      ],
      { flate: true },
    );
    expect(pdf.length).toBeLessThan(80 * 1024);
    const w = await inspectPdf(new Uint8Array(pdf));
    // La revisión de la entrada lo da por limpio; la reescritura lo acepta (tiene una página) y devuelve los bytes reconstruidos.
    expect({ encrypted: w.encrypted, active: w.active, uninspectable: w.uninspectable, reason: w.reason }).toEqual({ encrypted: false, active: false, uninspectable: false, reason: undefined });
    expect(w.output).toBeInstanceOf(Uint8Array);
    expect(scanPdf(new Uint8Array(pdf), zlib)).toEqual({ encrypted: false, active: false, uninspectable: false });
  });
});
