/**
 * D8, ronda 4 (H1-ter): las siete PoC de la verificación independiente de la ronda 3. Cada PDF lleva un OpenAction JavaScript, un /AA
 * de documento o un adjunto HTML dentro de un ObjStm Flate que pdf.js 6.5.438 ejecuta (comprobado en la verificación con el PDF
 * original; los generadores de `helpers/pdf-poc.ts` dan los mismos bytes) y que el escáner daba por limpio:
 *  - linealizado: el lector parte de la xref de primera página (tras el `endobj` del diccionario /Linearized), no del último startxref;
 *  - /XRefStm con /Prev: el lector sigue el /Prev del flujo de referencias del híbrido;
 *  - comentario tras `startxref`: el lector lee «%» (NaN -> 0) y reconstruye por otro camino;
 *  - `obj`/`stream` dentro de un comentario o de un array: el lector los ve como objetos.
 * El resultado seguro es no inspeccionable (o activo): el PDF no puede aceptarse. Las aserciones del auditor (limpio) están invertidas.
 */
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { POCS } from "./helpers/pdf-poc";

describe("H1-ter: siete PDF con contenido activo que el escáner daba por limpios", () => {
  for (const poc of POCS) {
    it(`${poc.name}: ni el escáner, ni el hilo ni checkFile lo dan por bueno`, async () => {
      const pdf = poc.build();
      // El texto plano no delata nada: el contenido activo solo existe dentro del flujo comprimido.
      expect(pdf.toString("latin1")).not.toMatch(/JavaScript|OpenAction|\/JS\b|\/AA\b|EmbeddedFile|\/EF\b|Filespec/);
      const direct = scanPdf(new Uint8Array(pdf), zlib);
      const worker = await inspectPdf(new Uint8Array(pdf));
      const upload = await checkFile(new Uint8Array(pdf));
      for (const r of [direct, worker]) expect(r.active || r.uninspectable, JSON.stringify(r)).toBe(true);
      expect(upload.ok).toBe(false);
    });
  }
});

// ── Las reglas que cierran la familia (no solo las siete PoC) ─────────────────────────────────────────────────────────
import { minimalPdf, withXref } from "./helpers/pdf-xref";

const scan = (b: Buffer | string): { encrypted: boolean; active: boolean; uninspectable: boolean } => scanPdf(new Uint8Array(typeof b === "string" ? Buffer.from(b, "latin1") : b), zlib);
const CLEAN = { encrypted: false, active: false, uninspectable: false };
const rejected = (b: Buffer | string) => {
  const r = scan(b);
  return r.active || r.uninspectable;
};
const pad10 = (n: number) => String(n).padStart(10, "0");
const ent = (off: number) => `${pad10(off)} 00000 n \n`;
const HDR = "%PDF-1.7\n%\xe2\xe3\xcf\xd3\n";

/** Compone un PDF de texto cuyas posiciones dependen de su propio tamaño: se rehace hasta que los desplazamientos no cambian. */
function assemble(gen: (o: Record<string, number>, mark: (k: string) => void, push: (s: string) => void) => void): Buffer {
  let o: Record<string, number> = {};
  for (let pass = 0; pass < 8; pass++) {
    const marks: Record<string, number> = {};
    const out: string[] = [];
    let len = 0;
    gen(
      o,
      (k) => {
        marks[k] = len;
      },
      (s) => {
        out.push(s);
        len += s.length;
      },
    );
    const same = JSON.stringify(marks) === JSON.stringify(o);
    o = marks;
    if (same) return Buffer.from(out.join(""), "latin1");
  }
  throw new Error("los desplazamientos no convergen");
}

/** Linealizado legítimo: diccionario /Linearized, xref de primera página (con /Prev a la principal) y xref principal al final. */
function linearizedPdf(opts: { brokenFirstXref?: boolean } = {}): Buffer {
  return assemble((o, mark, push) => {
    push(HDR);
    mark("lin");
    push(`1 0 obj\n<< /Linearized 1 /L 00000000 /H [ 100 100 ] /O 3 /E 100 /N 1 /T ${o.mx ?? 0} >>\nendobj\n`);
    mark("fx");
    if (opts.brokenFirstXref) push("5 0 obj\n<< /Foo 1 >>\nendobj\n");
    else push(`xref\n3 3\n${ent(o.p3 ?? 0)}${ent(o.p4 ?? 0)}${ent(o.p5 ?? 0)}trailer\n<< /Size 6 /Root 3 0 R /Prev ${o.mx ?? 0} >>\nstartxref\n0\n%%EOF\n`);
    mark("p3");
    push("3 0 obj\n<< /Type /Catalog /Pages 4 0 R >>\nendobj\n");
    mark("p4");
    push("4 0 obj\n<< /Type /Pages /Kids [5 0 R] /Count 1 >>\nendobj\n");
    mark("p5");
    push("5 0 obj\n<< /Type /Page /Parent 4 0 R /MediaBox [0 0 300 200] >>\nendobj\n");
    mark("mx");
    push(`xref\n0 3\n0000000000 65535 f \n${ent(o.lin ?? 0)}0000000000 00000 f \ntrailer\n<< /Size 6 >>\nstartxref\n${o.fx ?? 0}\n%%EOF\n`);
  });
}

/** Híbrido legítimo: tabla clásica con /Prev (otra tabla) y /XRefStm (un flujo de referencias, con /Prev o sin él). */
function hybridPdf(streamPrev: boolean): Buffer {
  const row = (t: number, a: number, b: number) => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]).toString("latin1");
  return assemble((o, mark, push) => {
    push(HDR);
    mark("o1");
    push("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
    mark("old");
    push(`xref\n0 2\n0000000000 65535 f \n${ent(o.o1 ?? 0)}trailer\n<< /Size 3 >>\n`);
    mark("o2");
    push("2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n");
    mark("o3");
    push(`3 0 obj\n<< /Type /XRef /W [1 4 2] /Index [3 1] /Size 4${streamPrev ? ` /Prev ${o.old ?? 0}` : ""} /Length 7 >>\nstream\n${row(1, o.o3 ?? 0, 0)}\nendstream\nendobj\n`);
    mark("main");
    push(`xref\n2 1\n${ent(o.o2 ?? 0)}trailer\n<< /Size 4 /Root 1 0 R /Prev ${o.old ?? 0} /XRefStm ${o.o3 ?? 0} >>\nstartxref\n${o.main ?? 0}\n%%EOF\n`);
  });
}

describe("linealizado, híbrido y startxref: se leen las cadenas completas y lo legítimo sigue limpio", () => {
  it("un PDF linealizado legítimo (xref de primera página con /Prev a la principal) sale limpio", () => {
    expect(scan(linearizedPdf())).toEqual(CLEAN);
  });
  it("un linealizado cuya xref de primera página no se puede leer: no inspeccionable (el lector parte de ella)", () => {
    expect(rejected(linearizedPdf({ brokenFirstXref: true }))).toBe(true);
  });
  it("un híbrido legítimo (/XRefStm con o sin /Prev, que coincide con el de la tabla) sale limpio", () => {
    expect(scan(hybridPdf(false))).toEqual(CLEAN);
    expect(scan(hybridPdf(true))).toEqual(CLEAN);
  });
  it("después de startxref solo cabe un entero simple: un comentario, un signo o basura es no inspeccionable", () => {
    const base = minimalPdf().toString("latin1");
    expect(scan(base)).toEqual(CLEAN);
    for (const sep of ["%\n", "% x\n", "+", "-", "x", "0x", "1.5\n", "(", "<"]) {
      const bad = base.replace("startxref\n", `startxref\n${sep}`);
      expect(rejected(bad), JSON.stringify(sep)).toBe(true);
    }
  });
  it("un flujo /Type /XRef que ninguna cadena de xref alcanza es no inspeccionable (un lector podría usarlo)", () => {
    const row = Buffer.from([1, 0, 0, 0, 15, 0, 0]).toString("latin1");
    const extra = `9 0 obj\n<< /Type /XRef /W [1 4 2] /Size 1 /Length 7 >>\nstream\n${row}\nendstream\nendobj\n`;
    const pdf = withXref(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n${extra}`);
    expect(rejected(pdf)).toBe(true);
    expect(scan(withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"))).toEqual(CLEAN);
  });
});

describe("primer nivel y valores: solo estructura conocida", () => {
  const catalog = (extra: string) => withXref(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${extra} >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`);
  it("bytes sueltos, endobj o endstream fuera de un objeto, y palabras desconocidas en el primer nivel: no inspeccionable", () => {
    const ok = "%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
    expect(scan(withXref(ok))).toEqual(CLEAN);
    for (const stray of ["\x01\x02\x03\n", "endobj\n", "endstream\n", "foo\n", "<< /A 1 >>\n", "(texto)\n", "/Nombre\n", "[1 2]\n", "12\n", "1 0 R\n"]) {
      const pdf = withXref(ok.replace("2 0 obj", stray + "2 0 obj"));
      expect(rejected(pdf), JSON.stringify(stray)).toBe(true);
    }
  });
  it("un objeto sin su endobj, o con algo tras el cuerpo, es no inspeccionable", () => {
    expect(rejected(withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"))).toBe(true);
    expect(rejected(withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >> 5 endobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"))).toBe(true);
  });
  it("obj, stream, endobj o endstream como valor de un array o diccionario es no inspeccionable; como texto de una cadena, no", () => {
    for (const word of ["obj", "stream", "endobj", "endstream", "0obj", "2 0 obj"]) {
      expect(rejected(catalog(`/A [ ${word} ]`)), `array ${word}`).toBe(true);
      expect(rejected(catalog(`/A ${word}`)), `diccionario ${word}`).toBe(true);
    }
    expect(scan(catalog("/Producer (el obj y el stream de un texto)"))).toEqual(CLEAN);
    expect(scan(catalog("/A /obj /B /stream /C [ /endobj /endstream ]"))).toEqual(CLEAN);
  });
  it("un comentario con obj, stream, endobj o endstream es no inspeccionable; uno corriente, no", () => {
    for (const c of ["%obj", "%stream", "%endobj", "%endstream", "%2 0 obj << /X (", "% nada de obj aquí"]) {
      expect(rejected(catalog(`\n${c}\n`)), c).toBe(true);
    }
    expect(scan(catalog("\n% un comentario corriente\n"))).toEqual(CLEAN);
  });
});

describe("/OpenAction: una acción solo es inocua si es /GoTo y todo su /Next también", () => {
  const withObjs = (open: string, extra = "") => withXref(`%PDF-1.7\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R /OpenAction ${open} >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n${extra}`);
  it("un destino (lista) y un /GoTo sin /Next salen limpios", () => {
    expect(scan(withObjs("[3 0 R /Fit]"))).toEqual(CLEAN);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] >>"))).toEqual(CLEAN);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next << /S /GoTo /D [3 0 R /Fit] >> >>"))).toEqual(CLEAN);
  });
  it("GoTo con /Next /URI o /Named (directo, en un array o por referencia) es activo", () => {
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next << /S /URI /URI (http://x.test/) >> >>")).active).toBe(true);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next << /S /Named /N /Print >> >>")).active).toBe(true);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next [ << /S /GoTo /D [3 0 R /Fit] >> << /S /URI /URI (http://x.test/) >> ] >>")).active).toBe(true);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next 4 0 R >>", "4 0 obj\n<< /S /URI /URI (http://x.test/) >>\nendobj\n")).active).toBe(true);
    expect(scan(withObjs("5 0 R", "5 0 obj\n<< /S /GoTo /D [3 0 R /Fit] /Next 4 0 R >>\nendobj\n4 0 obj\n<< /S /Named /N /Print >>\nendobj\n")).active).toBe(true);
  });
  it("una cadena de /Next que vuelve sobre sí misma, claves repetidas o algo que no se puede juzgar es activo", () => {
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next 4 0 R >>", "4 0 obj\n<< /S /GoTo /D [3 0 R /Fit] /Next 4 0 R >>\nendobj\n")).active).toBe(true);
    expect(scan(withObjs("<< /S /GoTo /S /URI /D [3 0 R /Fit] >>")).active).toBe(true);
    expect(scan(withObjs("<< /D [3 0 R /Fit] >>")).active).toBe(true);
    expect(scan(withObjs("<< /S /GoTo /D [3 0 R /Fit] /Next 42 >>")).active).toBe(true);
  });
});
