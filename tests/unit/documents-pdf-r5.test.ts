/**
 * D8, ronda 5: la re-auditoría de seguridad de la ronda 4 (H-1, H-2, L-1). Cada PDF de abajo lleva un OpenAction JavaScript dentro de un
 * flujo de objetos Flate que pdf.js 6.5.438 ejecuta (`getJSActions()` devuelve `{"OpenAction":["app.alert('D8-bypass')"]}`; los
 * generadores de `helpers/pdf-poc.ts` dan los mismos PDF) y que el escáner de bcd46c9 daba por limpios por el camino de producción
 * (`inspectPdf`, el hilo con plazo):
 *  - H-1 a: una cabecera de objeto escondida con la gramática de números de pdf.js (`2 -0 obj`, `2 +0 obj`, `2 0.0 obj`, `2 0. obj`,
 *    `2 0- obj`, `2 - obj`) dentro de los datos crudos de un flujo sin filtro, y una xref que solo lee un lector: `startxref` seguido de
 *    un salto de página o de un NUL (pdf.js solo cuenta espacio, tab, CR y LF como blanco, lee NaN y parte de 0).
 *  - H-1 b: un /Linearized tras más de 1 KB de comentario (pdf.js lo analiza donde esté; sin `endobj` en el primer kilobyte, parte de 0).
 *  - H-1 c: una fila de tipo 3 en el flujo de referencias (pdf.js descarta la sección y reconstruye; en la reconstrucción cualquier
 *    objeto con `/XRef` seguido de un byte menor que 64 es un flujo de referencias).
 *  - H-2: un flujo de objetos dentro de otro, con el objeto duplicado en la xref (pdf.js se queda con la primera fila, el escáner
 *    validaba la que le convenía).
 * El resultado seguro es no inspeccionable (o activo). Las aserciones del auditor (limpio) están invertidas.
 */
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { HIDDEN_GENS, buildHidden, buildNested, buildRecovery } from "./helpers/pdf-poc";
import { minimalPdf, withXref } from "./helpers/pdf-xref";

const L = (s: string) => Buffer.from(s, "latin1");
const scan = (b: Buffer | string): PdfInfo => scanPdf(new Uint8Array(typeof b === "string" ? L(b) : b), zlib);
const CLEAN = { encrypted: false, active: false, uninspectable: false };
const rejected = (b: Buffer | string) => {
  const r = scan(b);
  return r.active || r.uninspectable;
};
const row = (t: number, a: number, b: number) => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]);
const pad10 = (n: number) => String(n).padStart(10, "0");
const HDR = "%PDF-1.7\n%\xe2\xe3\xcf\xd3\n";

/** El texto plano no delata nada y ni el escáner, ni el hilo con plazo, ni `checkFile` lo dan por bueno. */
async function expectNotAccepted(pdf: Buffer, label: string) {
  expect(pdf.toString("latin1"), label).not.toMatch(/JavaScript|OpenAction|\/JS\b|\/AA\b/);
  const direct = scan(pdf);
  const worker = await inspectPdf(new Uint8Array(pdf));
  const upload = await checkFile(new Uint8Array(pdf));
  for (const r of [direct, worker]) expect(r.active || r.uninspectable, `${label}: ${JSON.stringify(r)}`).toBe(true);
  expect(upload.ok, label).toBe(false);
}

describe("H-1 a: cabecera escondida con la gramática de números de pdf.js y xref de solo lector", () => {
  for (const mode of ["ff", "nul"] as const) {
    for (const gen of HIDDEN_GENS) {
      it(`startxref + ${mode === "ff" ? "salto de página" : "NUL"}, cabecera «2 ${gen} obj»`, async () => {
        await expectNotAccepted(buildHidden(mode, gen), `${mode} ${gen}`);
      });
    }
  }
});

describe("H-1 b: /Linearized tras más de 1 KB de comentario", () => {
  it("el lector parte de 0 y toma el primer objeto como xref: no se acepta", async () => {
    await expectNotAccepted(buildHidden("lin", "-0"), "lin");
  });
});

describe("H-1 c: una fila de tipo 3 y /XRef en un objeto cualquiera (reconstrucción)", () => {
  it("la PoC de recuperación no se acepta", async () => {
    await expectNotAccepted(buildRecovery(), "recovery");
  });
});

describe("H-2: flujo de objetos anidado y objeto duplicado en la xref", () => {
  it("la PoC del objeto 7 comprimido en el 2 y sin comprimir no se acepta", async () => {
    await expectNotAccepted(buildNested(), "nested");
  });
});

describe("controles: lo legítimo sigue limpio", () => {
  it("un PDF mínimo con tabla clásica", () => {
    expect(scan(minimalPdf())).toEqual(CLEAN);
  });
  it("blancos normales entre startxref y su número (espacio, tab, CR, LF)", () => {
    const base = minimalPdf().toString("latin1");
    for (const sep of ["\n", "\r\n", "\r", " ", "\t", " \n", "\n\n"]) {
      expect(scan(base.replace("startxref\n", `startxref${sep}`)), JSON.stringify(sep)).toEqual(CLEAN);
    }
  });
  it("una tabla clásica cuya subsección empieza en 1 con una entrada en uso", () => {
    const body = `${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`;
    const o1 = HDR.length;
    const o2 = body.indexOf("2 0 obj");
    const pdf = `${body}xref\n1 2\n${pad10(o1)} 00000 n \n${pad10(o2)} 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
    expect(scan(pdf)).toEqual(CLEAN);
  });
  it("PDF 1.5 con flujo de referencias en la cadena y un ObjStm Flate cuyo texto contiene la palabra «stream» en una cadena", () => {
    const objs: Array<[number, string]> = [
      [1, "<< /Type /Catalog /Pages 2 0 R /Lang (en) >>"],
      [2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"],
      [3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Title (waste stream) /Note (the stream is not a keyword here) >>"],
    ];
    let pairs = "";
    let bodies = "";
    for (const [n, t] of objs) {
      pairs += `${n} ${bodies.length} `;
      bodies += `${t}\n`;
    }
    const data = zlib.deflateSync(L(pairs + bodies));
    const parts: Buffer[] = [];
    let len = 0;
    const push = (b: Buffer | string) => {
      const x = typeof b === "string" ? L(b) : b;
      parts.push(x);
      len += x.length;
    };
    push(HDR);
    const o4 = len;
    push(`4 0 obj\n<< /Type /ObjStm /N 3 /First ${pairs.length} /Filter /FlateDecode /Length ${data.length} >>\nstream\n`);
    push(data);
    push("\nendstream\nendobj\n");
    const o5 = len;
    const xr = Buffer.concat([row(0, 0, 65535), row(2, 4, 0), row(2, 4, 1), row(2, 4, 2), row(1, o4, 0), row(1, o5, 0)]);
    push(`5 0 obj\n<< /Type /XRef /Size 6 /W [1 4 2] /Root 1 0 R /Length ${xr.length} >>\nstream\n`);
    push(xr);
    push(`\nendstream\nendobj\nstartxref\n${o5}\n%%EOF\n`);
    expect(scan(Buffer.concat(parts))).toEqual(CLEAN);
  });
  it("actualización incremental: el flujo de objetos es una entrada libre en la sección antigua y en uso en la nueva", () => {
    const body = `${HDR}1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
`;
    const o1 = HDR.length;
    const o2 = body.indexOf("2 0 obj");
    const oldX = body.length;
    const old = `xref
0 5
0000000000 65535 f 
${pad10(o1)} 00000 n 
${pad10(o2)} 00000 n 
0000000000 00000 f 
0000000000 00000 f 
trailer
<< /Size 5 /Root 1 0 R >>
startxref
${oldX}
%%EOF
`;
    const objs = "3 0 << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] >>\n";
    const text = L(objs);
    const o4 = body.length + old.length;
    const stm = `4 0 obj
<< /Type /ObjStm /N 1 /First 4 /Length ${text.length} >>
stream
${objs}
endstream
endobj
`;
    const o5 = o4 + stm.length;
    const xr = Buffer.concat([row(2, 4, 0), row(1, o4, 0), row(1, o5, 0)]);
    const pdf = Buffer.concat([L(body + old + stm), L(`5 0 obj
<< /Type /XRef /Size 6 /Index [3 3] /W [1 4 2] /Prev ${oldX} /Root 1 0 R /Length ${xr.length} >>
stream
`), xr, L(`
endstream
endobj
startxref
${o5}
%%EOF
`)]);
    expect(scan(pdf)).toEqual(CLEAN);
  });
  it("un híbrido con /XRefStm no cuenta como un /XRef de fuera de la cadena", () => {
    // /XRefStm lleva «/XRef» seguido de «S» (un byte mayor que 63): pdf.js no lo toma por un flujo de referencias.
    const body = `${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`;
    const o3 = body.length;
    const xs = `3 0 obj\n<< /Type /XRef /W [1 4 2] /Index [2 1] /Size 4 /Length 7 >>\nstream\n${row(1, body.indexOf("2 0 obj"), 0).toString("latin1")}\nendstream\nendobj\n`;
    const main = body.length + xs.length;
    const pdf = `${body}${xs}xref\n0 2\n0000000000 65535 f \n${pad10(HDR.length)} 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R /XRefStm ${o3} >>\nstartxref\n${main}\n%%EOF\n`;
    expect(scan(pdf)).toEqual(CLEAN);
  });
});

describe("H-1: la gramática de números de pdf.js en una cabecera escondida (cadena y datos crudos)", () => {
  const HEADERS = ["2 -0 obj", "2 +0 obj", "2 0.0 obj", "2 0. obj", "2 0- obj", "2 - obj", "2 -\n0 obj", "2.0.0 obj", "-2 0 obj", "+2 0 obj", "2 .0 obj", "2 \u0000- obj", "2 --0 obj", "- - obj", "2 -0\nobj"];
  for (const h of HEADERS) {
    it(`${JSON.stringify(h)} dentro de una cadena y de los datos de un flujo`, () => {
      const inString = withXref(`${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R /X (${h}) >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`);
      expect(rejected(inString), "cadena").toBe(true);
      const data = `before ${h} after`;
      const inStream = withXref(`${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n3 0 obj\n<< /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`);
      expect(rejected(inStream), "flujo").toBe(true);
    });
  }
  it("texto corriente con números sueltos y la palabra «obj» sin dos números delante no se rechaza", () => {
    for (const t of ["see object 5", "an obj", "1 obj", "- obj", "x 1 obj", "1 2 3 obj"]) {
      const data = `title ${t} end`;
      const pdf = withXref(`${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n3 0 obj\n<< /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj\n`);
      // «x 1 obj» y «1 2 3 obj» pueden leerse como cabecera (x es otro token, pero «2 3 obj» sí lo es): solo se exige lo seguro.
      if (t === "x 1 obj" || t === "1 2 3 obj") continue;
      expect(scan(pdf), t).toEqual(CLEAN);
    }
  });
});

describe("H-1: puntos de entrada de un lector que el escáner no sigue", () => {
  const base = () => minimalPdf().toString("latin1");
  it("startxref seguido de un salto de página o de un NUL (o de otro blanco que pdf.js no cuenta)", () => {
    for (const sep of ["\f", "\0", "\n\f", "\f\n", "\0\n", " \0"]) {
      expect(rejected(base().replace("startxref\n", `startxref${sep}`)), JSON.stringify(sep)).toBe(true);
    }
  });
  it("un diccionario /Linearized colocado tras más de 1 KB de comentario", () => {
    const body = `${HDR}%${"A".repeat(1100)}\n1 0 obj\n<< /Linearized 1 /L 99999 /H [1 1] /O 3 /E 1 /N 1 /T 1 >>\nendobj\n3 0 obj\n<< /Type /Catalog /Pages 4 0 R >>\nendobj\n4 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`;
    const pdf = withXref(body, "").toString("latin1").replace("/Root 1 0 R", "/Root 3 0 R");
    expect(rejected(pdf)).toBe(true);
  });
  it("una fila de tipo 3 (o mayor) en un flujo de referencias", () => {
    for (const t of [3, 4, 255]) {
      const o1 = HDR.length;
      const body = `${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`;
      const o3 = body.length;
      const xr = Buffer.concat([row(0, 0, 65535), row(1, o1, 0), row(1, body.indexOf("2 0 obj"), 0), row(1, o3, 0), row(t, 0, 0)]);
      const pdf = Buffer.concat([L(body), L(`3 0 obj\n<< /Type /XRef /Size 5 /W [1 4 2] /Root 1 0 R /Length ${xr.length} >>\nstream\n`), xr, L(`\nendstream\nendobj\nstartxref\n${o3}\n%%EOF\n`)]);
      expect(rejected(pdf), `tipo ${t}`).toBe(true);
    }
  });
  it("un flujo con /W que la cadena de xref no alcanza y que no lleva /Type /XRef", () => {
    const row0 = row(1, 0, 0).toString("latin1");
    const extra = `9 0 obj\n<< /W [1 4 2] /Size 1 /Length 7 >>\nstream\n${row0}\nendstream\nendobj\n`;
    expect(rejected(withXref(`${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n${extra}`))).toBe(true);
  });
  it("un objeto que menciona /XRef (con un byte menor que 64 detrás) fuera de la cadena", () => {
    for (const o of ["<< /Kind /XRef >>", "<< /Kind /XRef/A 1 >>", "<< /Kind /XRef1 >>", "<< /Kind /XRef\n>>", "<< /Kind /Xre#66 /A /XRef >>"]) {
      const pdf = withXref(`${HDR}1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [] /Count 0 >>
endobj
5 0 obj
${o}
endobj
`);
      expect(rejected(pdf), JSON.stringify(o)).toBe(true);
    }
  });
  it("una subsección clásica que empieza en 1 con la primera entrada libre (pdf.js la renumera a 0)", () => {
    const body = `${HDR}1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n`;
    const o1 = HDR.length;
    const o2 = body.indexOf("2 0 obj");
    const pdf = `${body}xref\n1 3\n0000000000 65535 f \n${pad10(o1)} 00000 n \n${pad10(o2)} 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
    expect(rejected(pdf)).toBe(true);
  });
});

describe("H-2: filas repetidas y flujos de objetos anidados", () => {
  const catalog = "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
  it("la misma fila de objeto dos veces en una sección (tabla clásica)", () => {
    const body = HDR + catalog;
    const o1 = HDR.length;
    const o2 = body.indexOf("2 0 obj");
    const dup = `${body}xref\n0 3\n0000000000 65535 f \n${pad10(o1)} 00000 n \n${pad10(o2)} 00000 n \n2 1\n${pad10(o2)} 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
    expect(rejected(dup)).toBe(true);
    const ok = `${body}xref\n0 3\n0000000000 65535 f \n${pad10(o1)} 00000 n \n${pad10(o2)} 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
    expect(scan(ok)).toEqual(CLEAN);
  });
  it("un objeto de la xref repetido con /Index en un flujo de referencias", () => {
    const body = HDR + catalog;
    const o1 = HDR.length;
    const o2 = body.indexOf("2 0 obj");
    const o3 = body.length;
    const rows = (dup: boolean) => Buffer.concat([row(0, 0, 65535), row(1, o1, 0), row(1, o2, 0), row(1, o3, 0), ...(dup ? [row(1, o2, 0)] : [])]);
    const mk = (dup: boolean) => {
      const xr = rows(dup);
      return Buffer.concat([L(body), L(`3 0 obj\n<< /Type /XRef /Size 4 ${dup ? "/Index [0 4 2 1] " : ""}/W [1 4 2] /Root 1 0 R /Length ${xr.length} >>\nstream\n`), xr, L(`\nendstream\nendobj\nstartxref\n${o3}\n%%EOF\n`)]);
    };
    expect(rejected(mk(true))).toBe(true);
    expect(scan(mk(false))).toEqual(CLEAN);
  });
  it("un flujo de objetos cuyo contenido incluye un flujo (la palabra clave `stream` tras un objeto)", () => {
    const mk = (inner: string) => {
      const objs: Array<[number, string]> = [
        [1, "<< /Type /Catalog /Pages 2 0 R >>"],
        [2, inner],
      ];
      let pairs = "";
      let bodies = "";
      for (const [n, t] of objs) {
        pairs += `${n} ${bodies.length} `;
        bodies += `${t}\n`;
      }
      const text = pairs + bodies;
      const o4 = HDR.length;
      const head = `4 0 obj\n<< /Type /ObjStm /N 2 /First ${pairs.length} /Length ${text.length} >>\nstream\n${text}\nendstream\nendobj\n`;
      const o5 = o4 + head.length;
      const xr = Buffer.concat([row(0, 0, 65535), row(2, 4, 0), row(2, 4, 1), row(0, 0, 0), row(1, o4, 0), row(1, o5, 0)]);
      return Buffer.concat([L(HDR + head), L(`5 0 obj\n<< /Type /XRef /Size 6 /W [1 4 2] /Root 1 0 R /Length ${xr.length} >>\nstream\n`), xr, L(`\nendstream\nendobj\nstartxref\n${o5}\n%%EOF\n`)]);
    };
    expect(scan(mk("<< /Type /Pages /Kids [] /Count 0 >>"))).toEqual(CLEAN);
    expect(scan(mk("<< /Type /Pages /Kids [] /Count 0 /Title (waste stream) >>"))).toEqual(CLEAN);
    expect(rejected(mk("<< /Type /Pages /Kids [] /Count 0 /Length 0 >>\nstream\n\nendstream"))).toBe(true);
    expect(rejected(mk("<< /Type /Pages /Kids [] /Count 0 /Length 0 >> stream"))).toBe(true);
  });
});

describe("L-1: addAnchor y el presupuesto de trabajo", () => {
  it("40.000 subsecciones del mismo objeto con cabeceras distintas: se rechaza y no tarda", () => {
    const N = 40_000;
    const parts: string[] = [HDR];
    const offs: number[] = [];
    let len = HDR.length;
    for (let i = 0; i < N; i++) {
      const s = "1 0 obj\nnull\nendobj\n";
      offs.push(len);
      parts.push(s);
      len += s.length;
    }
    let table = "xref\n";
    for (const o of offs) table += `1 1\n${pad10(o)} 00000 n \n`;
    parts.push(`${table}trailer\n<< /Size 2 /Root 1 0 R >>\nstartxref\n${len}\n%%EOF\n`);
    const pdf = L(parts.join(""));
    const t0 = performance.now();
    const r = scan(pdf);
    const ms = performance.now() - t0;
    expect(r.active || r.uninspectable, JSON.stringify(r)).toBe(true);
    expect(ms, `tardó ${Math.round(ms)} ms`).toBeLessThan(500);
  });
});
