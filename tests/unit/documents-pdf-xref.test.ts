/**
 * Re-auditoría D8 (H1-bis), pruebas de regresión de las cuatro PoC del auditor. Un ObjStm Flate real con el Catalog y su
 * /OpenAction /JavaScript queda dentro de una región que un recorrido hacia delante daba por cadena o dato crudo, pero que un lector
 * que localiza los objetos por la xref (pdf.js, Acrobat, MuPDF) sí lee. El arreglo ancla la revisión en la xref (cada desplazamiento
 * en uso tiene que coincidir con una cabecera «N G obj», todo objeto comprimido apunta a un ObjStm que se inspecciona) y trata como
 * no inspeccionable una cadena o un dato crudo que lleve algo que un lector leería como cabecera de objeto.
 *  - swallow-comment: «1 0 obj << /X (» está en un COMENTARIO; el objeto 2 es de primer nivel para el lector.
 *  - swallow-string: el objeto 2 está dentro de la cadena /Producer de un objeto real; la xref apunta dentro de esa cadena.
 *  - fake-endstream: flujo sin filtro con /Length INDIRECTO y «(endstream)» en su texto; el objeto 2 queda tras un «9 0 obj << /X (» falso.
 *  - desync-dict: la cadena del objeto falso se cierra con el «)» de un comentario dentro del diccionario REAL del objeto 2.
 * Las aserciones del auditor (limpio) están invertidas: el resultado ya no puede ser limpio ni aceptado.
 */
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { withXref } from "./helpers/pdf-xref";

const L = (s: string) => Buffer.from(s, "latin1");
const CATALOG = (pad: string) => `3 0 << /Type /Catalog /Pages 4 0 R /OpenAction << /S /JavaScript /JS (app.alert\\(1\\)) >> /Pad (${pad}) >>`;

/** ObjStm cuyo flujo comprimido no lleva «(», «)» ni «\» (así la cadena que lo contiene queda equilibrada). */
function hiddenObjStm(): Buffer {
  for (let i = 0; i < 100000; i++) {
    const d = zlib.deflateSync(L(CATALOG(String(i))));
    if (!d.includes(0x28) && !d.includes(0x29) && !d.includes(0x5c)) {
      return Buffer.concat([L(`2 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${d.length} >>\nstream\n`), d, L("\nendstream\nendobj\n")]);
    }
  }
  throw new Error("sin suerte");
}

type Variant = "swallow-comment" | "swallow-string" | "fake-endstream" | "desync-dict";
function build(v: Variant): Buffer {
  const parts: Buffer[] = [];
  let len = 0;
  const off: Record<number, number> = {};
  const push = (b: Buffer) => { parts.push(b); len += b.length; };
  push(L("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"));
  let info = "";
  if (v === "swallow-comment") {
    push(L("%1 0 obj << /X (\n"));
    off[2] = len;
    push(hiddenObjStm());
    push(L("%) >>\n"));
  } else if (v === "swallow-string") {
    off[1] = len;
    const head = L("1 0 obj\n<< /Producer (\n");
    off[2] = len + head.length;
    push(Buffer.concat([head, hiddenObjStm(), L(") >>\nendobj\n")]));
    info = " /Info 1 0 R";
  } else if (v === "fake-endstream") {
    const contentForReader = L("BT /F1 12 Tf (endstream) Tj ET\n9 0 obj << /X (\n");
    off[7] = len;
    push(L("7 0 obj\n<< /Length 6 0 R >>\nstream\n"));
    push(contentForReader);
    push(L("endstream\nendobj\n"));
    off[2] = len;
    push(hiddenObjStm());
    push(L(") >>\n"));
    off[6] = len;
    push(L(`6 0 obj\n${contentForReader.length}\nendobj\n`));
  } else {
    const d = zlib.deflateSync(L(CATALOG("x")));
    push(L("% 1 0 obj << /Filter /DCTDecode /Length 9 0 R /X (\n"));
    off[2] = len;
    push(Buffer.concat([L(`2 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${d.length} % )\n>>\nstream\n`), d, L("\nendstream\nendobj\n")]));
  }
  off[4] = len;
  push(L("4 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"));
  off[5] = len;
  const row = (t: number, a: number, b: number) => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]);
  const rows: Buffer[] = [];
  for (let i = 0; i < 8; i++) {
    if (i === 3) rows.push(row(2, 2, 0));
    else if (off[i] !== undefined) rows.push(row(1, off[i]!, 0));
    else rows.push(row(0, 0, i === 0 ? 65535 : 0));
  }
  const xr = zlib.deflateSync(Buffer.concat(rows));
  push(Buffer.concat([L(`5 0 obj\n<< /Type /XRef /Size 8 /W [1 4 2] /Root 3 0 R${info} /Filter /FlateDecode /Length ${xr.length} >>\nstream\n`), xr, L("\nendstream\nendobj\n")]));
  push(L(`startxref\n${off[5]}\n%%EOF\n`));
  return Buffer.concat(parts);
}

/* Lector mínimo al estilo de pdf.js: startxref -> xref stream -> objeto por desplazamiento (comentarios y «0obj» admitidos) -> ObjStm. */
function reader(pdf: Buffer) {
  const s = pdf.toString("latin1");
  let i = 0;
  const ws = (c: number) => c === 32 || c === 10 || c === 13 || c === 9 || c === 12 || c === 0;
  const skip = () => { for (;;) { while (i < s.length && ws(s.charCodeAt(i))) i++; if (s[i] === "%") { while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; } else break; } };
  const int = () => { skip(); const m = /^\d+/.exec(s.slice(i, i + 12)); if (!m) throw new Error("int @" + i); i += m[0].length; return Number(m[0]); };
  const kw = (k: string) => { skip(); if (!s.startsWith(k, i)) throw new Error(`esperaba ${k} @${i}: ${JSON.stringify(s.slice(i, i + 20))}`); i += k.length; };
  const objAt = (at: number, num: number) => {
    i = at;
    if (int() !== num) throw new Error("num");
    int();
    kw("obj");
    skip();
    const d0 = i;
    let depth = 0;
    for (;;) {
      if (s[i] === "%") { while (i < s.length && s[i] !== "\n" && s[i] !== "\r") i++; }
      else if (s.startsWith("<<", i)) { depth++; i += 2; }
      else if (s.startsWith(">>", i)) { depth--; i += 2; if (!depth) break; }
      else if (s[i] === "(") { let lv = 0; do { if (s[i] === "\\") i++; else if (s[i] === "(") lv++; else if (s[i] === ")") lv--; i++; } while (lv); }
      else i++;
    }
    const dict = s.slice(d0, i).replace(/%[^\r\n]*/g, "");
    kw("stream");
    if (s[i] === "\r") i++;
    if (s[i] === "\n") i++;
    const lenM = /\/Length (\d+)/.exec(dict)!;
    return { dict, data: pdf.subarray(i, i + Number(lenM[1])) };
  };
  const sx = Number(/startxref\s+(\d+)\s+%%EOF\s*$/.exec(s)![1]);
  const x = objAt(sx, 5);
  const rows = zlib.inflateSync(x.data);
  const entry = (n: number) => ({ t: rows[n * 7]!, a: rows.readUInt32BE(n * 7 + 1) });
  const e3 = entry(3);
  expect(e3.t).toBe(2);
  const stm = objAt(entry(e3.a).a, e3.a);
  expect(stm.dict).toMatch(/\/Type \/ObjStm/);
  const plain = zlib.inflateSync(stm.data).toString("latin1");
  return plain.slice(Number(/\/First (\d+)/.exec(stm.dict)![1]));
}

describe("H1 re-auditoría: ObjStm real que el escáner no inspecciona", () => {
  for (const v of ["swallow-comment", "swallow-string", "fake-endstream", "desync-dict"] as const) {
    it(`${v}: el lector llega al Catalog con /OpenAction /JavaScript y ni el escáner, ni el hilo ni checkFile lo dan por bueno`, async () => {
      const pdf = build(v);
      const catalog = reader(pdf);
      expect(catalog).toMatch(/^<< \/Type \/Catalog .*\/OpenAction << \/S \/JavaScript \/JS/);
      expect(pdf.toString("latin1")).not.toMatch(/JavaScript|OpenAction|\/JS\b|\/AA\b/);
      const direct = scanPdf(new Uint8Array(pdf), zlib);
      const worker = await inspectPdf(new Uint8Array(pdf));
      const upload = await checkFile(new Uint8Array(pdf));
      for (const r of [direct, worker]) expect(r.active || r.uninspectable, JSON.stringify(r)).toBe(true);
      expect(upload.ok).toBe(false);
    });
  }
  it("control: el mismo ObjStm a la vista se detecta", () => {
    const pdf = withXref(Buffer.concat([L("%PDF-1.7\n"), hiddenObjStm(), L("%%EOF\n")]));
    expect(scanPdf(new Uint8Array(pdf), zlib).active).toBe(true);
  });
});
