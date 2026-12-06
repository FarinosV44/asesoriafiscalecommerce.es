import * as zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { withXref } from "./helpers/pdf-xref";

/**
 * Auditoría de seguridad de D8, H1: objetos escondidos DENTRO de los datos de otro flujo.
 *
 * `scanPdf` delimita cada flujo por el primer «endstream» y no miraba lo que hay dentro de un flujo sin filtro, de imagen o tras el
 * final del deflate. Un lector que localiza los objetos por la tabla xref (pdf.js, Acrobat, MuPDF) sí los ve: un ObjStm con el
 * Catalog y su /OpenAction /JavaScript pasaba por limpio. Reproducciones de la auditoría (tres variantes y el control) más los
 * casos de cada regla del arreglo y PDF legítimos para que no haya falsos positivos.
 */
const REJECTED: PdfInfo = { encrypted: false, active: false, uninspectable: true };
const CLEAN: PdfInfo = { encrypted: false, active: false, uninspectable: false };
const scan = (b: Uint8Array): PdfInfo => scanPdf(b, zlib);
const lat = (s: string) => Buffer.from(s, "latin1");

/** Construye un PDF con xref stream; `wrap` decide cómo se esconde el ObjStm (obj 2) dentro de los datos del flujo del obj 1. */
function build(wrap: "plain" | "flate-trailing" | "image"): Buffer {
  const catalog = "<< /Type /Catalog /Pages 4 0 R /OpenAction << /S /JavaScript /JS (app.alert('x')) >> >>";
  const header = "3 0 ";
  const objstmData = zlib.deflateSync(lat(header + catalog));
  const hidden = Buffer.concat([
    lat(`2 0 obj\n<< /Type /ObjStm /N 1 /First ${header.length} /Filter /FlateDecode /Length ${objstmData.length} >>\nstream\n`),
    objstmData,
    lat("\nendstream\nendobj\n"),
  ]);
  const parts: Buffer[] = [];
  const offsets: Record<number, number> = {};
  let len = 0;
  const push = (b: Buffer) => {
    parts.push(b);
    len += b.length;
  };
  push(lat("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n"));
  let obj1Body: Buffer;
  let obj1Dict: string;
  let hiddenAt: number;
  if (wrap === "plain") {
    obj1Body = Buffer.concat([hidden, lat("% relleno\n")]);
    obj1Dict = `<< /Length ${obj1Body.length} >>`;
    hiddenAt = 0;
  } else if (wrap === "flate-trailing") {
    const ok = zlib.deflateSync(lat("q 1 0 0 1 0 0 cm Q"));
    obj1Body = Buffer.concat([ok, lat("\n"), hidden]);
    obj1Dict = `<< /Filter /FlateDecode /Length ${obj1Body.length} >>`;
    hiddenAt = ok.length + 1;
  } else {
    obj1Body = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), lat("\n"), hidden, Buffer.from([0xff, 0xd9])]);
    obj1Dict = `<< /Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length ${obj1Body.length} >>`;
    hiddenAt = 5;
  }
  offsets[1] = len;
  const obj1Head = lat(`1 0 obj\n${obj1Dict}\nstream\n`);
  offsets[2] = len + obj1Head.length + hiddenAt; // la xref apunta DENTRO de los datos del obj 1
  push(Buffer.concat([obj1Head, obj1Body, lat("\nendstream\nendobj\n")]));
  offsets[4] = len;
  push(lat("4 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n"));
  offsets[5] = len;
  const row = (t: number, a: number, b: number) => Buffer.from([t, (a >>> 24) & 255, (a >>> 16) & 255, (a >>> 8) & 255, a & 255, (b >>> 8) & 255, b & 255]);
  const xr = zlib.deflateSync(Buffer.concat([row(0, 0, 65535), row(1, offsets[1]!, 0), row(1, offsets[2]!, 0), row(2, 2, 0), row(1, offsets[4]!, 0), row(1, offsets[5]!, 0)]));
  push(Buffer.concat([lat(`5 0 obj\n<< /Type /XRef /Size 6 /W [1 4 2] /Root 3 0 R /Filter /FlateDecode /Length ${xr.length} >>\nstream\n`), xr, lat("\nendstream\nendobj\n")]));
  push(lat(`startxref\n${offsets[5]}\n%%EOF\n`));
  return Buffer.concat(parts);
}

/** Lo que hace un lector por la xref: startxref → xref stream → offset del obj 2 → inflar el ObjStm → el Catalog (obj 3). */
function catalogViaXref(pdf: Buffer): string {
  const s = pdf.toString("latin1");
  const sx = Number(/startxref\s+(\d+)/.exec(s)![1]);
  const xstart = s.indexOf("stream", sx) + 7;
  const xlen = Number(/\/Length (\d+)/.exec(s.slice(sx, xstart))![1]);
  const rows = zlib.inflateSync(pdf.subarray(xstart, xstart + xlen));
  const o2 = rows.readUInt32BE(2 * 7 + 1);
  const h2 = s.slice(o2, s.indexOf("stream", o2));
  expect(h2.startsWith("2 0 obj")).toBe(true);
  const l2 = Number(/\/Length (\d+)/.exec(h2)![1]);
  const d2 = s.indexOf("stream", o2) + 7;
  return zlib.inflateSync(pdf.subarray(d2, d2 + l2)).toString("latin1");
}

describe("H1: objetos escondidos dentro de los datos de un flujo", () => {
  for (const wrap of ["plain", "flate-trailing", "image"] as const) {
    it(`${wrap}: por la xref el Catalog lleva /OpenAction /JavaScript y el escáner ya no lo da por limpio`, async () => {
      const pdf = build(wrap);
      expect(catalogViaXref(pdf)).toMatch(/\/OpenAction << \/S \/JavaScript/);
      expect(pdf.toString("latin1")).not.toMatch(/JavaScript|OpenAction/); // nada visible sin inflar
      // Con la xref como ancla, el ObjStm escondido se lee desde su desplazamiento y se ve el /JavaScript: activo (o, como mínimo, no limpio).
      for (const r of [scan(new Uint8Array(pdf)), await inspectPdf(new Uint8Array(pdf))]) expect(r.active || r.uninspectable, JSON.stringify(r)).toBe(true);
    });
  }

  it("control: el mismo ObjStm fuera de otro flujo se detecta", () => {
    const d = zlib.deflateSync(lat("3 0 << /Type /Catalog /OpenAction << /S /JavaScript /JS (x) >> >>"));
    const pdf = withXref(Buffer.concat([lat(`%PDF-1.7\n2 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${d.length} >>\nstream\n`), d, lat("\nendstream\nendobj\n%%EOF\n")]));
    expect(scan(new Uint8Array(pdf)).active).toBe(true);
  });
});

describe("H1: cada regla del arreglo por separado", () => {
  // Con xref (la revisión se ancla en ella) y, si el diccionario no trae /Length, con el correcto: lo que se prueba es cada regla.
  const wrapObj = (dict: string, data: Buffer | string, eol = "\n") => {
    const bytes = Buffer.isBuffer(data) ? data : lat(data);
    const d = /\/Length/.test(dict) ? dict : dict.replace("<<", `<< /Length ${bytes.length}`);
    return new Uint8Array(withXref(Buffer.concat([lat("%PDF-1.7\n1 0 obj\n"), lat(d), lat("\nstream\n"), bytes, lat(`${eol}endstream\nendobj\n%%EOF\n`)])));
  };

  it("una cabecera «N G obj» dentro de los datos del flujo (sin la palabra stream) es no inspeccionable", () => {
    expect(scan(wrapObj("<< >>", "q Q\n7 0 obj\n<< /Type /Page >>\nendobj\nQ"))).toEqual(REJECTED);
    expect(scan(wrapObj("<< /Filter /DCTDecode >>", Buffer.concat([Buffer.from([0xff, 0xd8]), lat(" 7  0\r\nobj ")])))).toEqual(REJECTED);
  });
  it("la palabra «stream» suelta en los datos del flujo ya NO es motivo de rechazo (falso positivo de la re-auditoría: «waste stream» en el XMP)", () => {
    expect(scan(wrapObj("<< >>", "q Q % stream\nQ"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< >>", "BT (the waste stream, upstream and streams) Tj ET"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Type /Metadata /Subtype /XML >>", "<dc:title>waste stream report</dc:title>"))).toEqual(CLEAN);
  });
  it("cabeceras que un lector leería aunque no se vean como «N G obj»: «2 0obj», con comentario en medio o separadas por saltos", () => {
    for (const hidden of ["q 2 0obj << >> Q", "q 2 %c\n0 obj Q", "q 2%c\n0%c\nobj Q", "q 2\r\n0\r\nobj Q", "q 0002 00 obj Q"]) {
      expect(scan(wrapObj("<< >>", hidden)), JSON.stringify(hidden)).toEqual(REJECTED);
    }
    // y lo parecido que no lo es
    for (const fine of ["q 2 0 object Q", "q 2 0 objx Q", "q obj Q", "q 20 obj Q", "q 2 0 ob j Q"]) {
      expect(scan(wrapObj("<< >>", fine)), JSON.stringify(fine)).toEqual(CLEAN);
    }
  });
  it("una cadena literal o hexadecimal de un diccionario con algo que parece una cabecera es no inspeccionable", () => {
    const one = (body: string) => new Uint8Array(withXref(`%PDF-1.7\n1 0 obj\n${body}\nendobj\n%%EOF\n`));
    expect(scan(one("<< /Producer (hola 2 0 obj << /X 1 >> endobj) >>"))).toEqual(REJECTED);
    expect(scan(one("<< /Producer (hola 2 0\n%c\nobj) >>"))).toEqual(REJECTED);
    expect(scan(one("<< /Producer (la obj 2 0 version) >>"))).toEqual(CLEAN);
  });
  it("un comentario con «N G obj» no es una cabecera (no se traga lo que sigue), pero un lector sin comentarios lo leería como tal: no inspeccionable", () => {
    // Ronda 4 (H1-ter): antes salía limpio; un lector que reconstruye la xref sin entender de comentarios ve ese «9 0 obj».
    const pdf = new Uint8Array(withXref("%PDF-1.7\n%9 0 obj << /X (\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%) >>\n%%EOF\n"));
    expect(scan(pdf)).toEqual(REJECTED);
    // Un comentario corriente (sin «obj» ni «stream») sigue siendo inocuo.
    expect(scan(new Uint8Array(withXref("%PDF-1.7\n%un comentario cualquiera\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n")))).toEqual(CLEAN);
  });
  it("/Length entero directo que no cuadra con los datos es no inspeccionable (también por defecto y por exceso)", () => {
    expect(scan(wrapObj("<< /Length 3 >>", "q Q q Q q"))).toEqual(REJECTED);
    expect(scan(wrapObj("<< /Length 99 >>", "q Q q Q q"))).toEqual(REJECTED);
  });
  it("/Length que cuadra, con EOL «\\n», «\\r» o «\\r\\n» antes de endstream, y /Length indirecto o ausente no molestan", () => {
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q", "\r"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q", "\r\n"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q", ""))).toEqual(CLEAN);
    expect(scan(wrapObj("<< >>", "q Q q Q q"))).toEqual(CLEAN);
  });
  it("/Length indirecto: se resuelve por la xref; si cuadra, limpio; si no cuadra o no se puede resolver, no inspeccionable", () => {
    const withLen = (lenObj: string, ref = "5 0 R") =>
      new Uint8Array(withXref(`%PDF-1.7\n1 0 obj\n<< /Length ${ref} >>\nstream\nq Q q Q q\nendstream\nendobj\n${lenObj}%%EOF\n`));
    expect(scan(withLen("5 0 obj\n9\nendobj\n"))).toEqual(CLEAN);
    expect(scan(withLen("5 0 obj\n4\nendobj\n"))).toEqual(REJECTED); // «q Q » y lo que sigue no son blancos
    expect(scan(withLen("5 0 obj\n99\nendobj\n"))).toEqual(REJECTED);
    expect(scan(withLen("", "7 0 R"))).toEqual(REJECTED); // sin objeto: no se puede resolver
  });
  it("/Length menor que los datos pero con solo blancos hasta endstream: se acepta (tolerancia de la re-auditoría)", () => {
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q", " \r\n\t "))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Length 9 >>", "q Q q Q q\n\n"))).toEqual(CLEAN);
  });
  it("Flate: el inflado tiene que consumir todo el tramo (basura tras el final del deflate = no inspeccionable)", () => {
    const ok = zlib.deflateSync(lat("BT (hola) Tj ET"));
    expect(scan(wrapObj("<< /Filter /FlateDecode >>", ok))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Filter /FlateDecode >>", ok, "\r\n"))).toEqual(CLEAN);
    expect(scan(wrapObj("<< /Filter /FlateDecode >>", Buffer.concat([ok, lat("\n\r \n")])))).toEqual(CLEAN); // solo blancos tras el deflate
    expect(scan(wrapObj("<< /Filter /FlateDecode >>", Buffer.concat([ok, lat("XYZ")])))).toEqual(REJECTED);
    expect(scan(wrapObj("<< /Filter /FlateDecode >>", Buffer.concat([ok, Buffer.from([0, 1, 2, 3])])))).toEqual(REJECTED);
  });
  it("imagen (DCT/CCITT/JBIG2/JPX): se salta solo sin /N, /First ni /Extends", () => {
    for (const f of ["DCTDecode", "CCITTFaxDecode", "JBIG2Decode", "JPXDecode"]) {
      expect(scan(wrapObj(`<< /Type /XObject /Subtype /Image /Filter /${f} >>`, "\xff\xd8\xff\xe0 datos")), f).toEqual(CLEAN);
      expect(scan(wrapObj(`<< /Type /ObjStm /N 1 /First 4 /Filter /${f} >>`, "\xff\xd8\xff\xe0 datos")), `${f} /N /First`).toEqual(REJECTED);
      expect(scan(wrapObj(`<< /Filter [/${f}] /N 1 >>`, "x")), `${f} /N`).toEqual(REJECTED);
      expect(scan(wrapObj(`<< /Filter /${f} /First 4 >>`, "x")), `${f} /First`).toEqual(REJECTED);
      expect(scan(wrapObj(`<< /Filter /${f} /Extends 9 0 R >>`, "x")), `${f} /Extends`).toEqual(REJECTED);
    }
  });
  it("la detección de contenido activo sigue ganando (active, no solo no inspeccionable)", () => {
    const inner = zlib.deflateSync(lat("<< /OpenAction << /S /JavaScript /JS (x) >> >>"));
    expect(scan(wrapObj("<< /Filter /FlateDecode /Length 10 >>", inner))).toEqual({ encrypted: false, active: true, uninspectable: false });
  });
});

/** Bytes deterministas (LCG): aspecto de datos comprimidos o de una foto, sin depender de Math.random. */
function noise(len: number, seed: number): Buffer {
  const b = Buffer.alloc(len);
  let s = seed >>> 0;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    b[i] = s >>> 24;
  }
  return b;
}

describe("H1: un PDF legítimo (imágenes, flujos comprimidos, ObjStm, xref stream, predictor) sigue limpio", () => {
  /** PDF de tipo «exportado»: página con contenido Flate, dos imágenes JPEG y una FlateDecode con predictor PNG, ObjStm y xref stream. */
  function legit(eol: "\n" | "\r\n"): Buffer {
    const parts: Buffer[] = [];
    let len = 0;
    const push = (b: Buffer | string) => {
      const x = typeof b === "string" ? lat(b) : b;
      parts.push(x);
      len += x.length;
    };
    const offs = new Map<number, number>();
    const obj = (n: number, dict: string, data: Buffer) => {
      offs.set(n, len);
      push(`${n} 0 obj${eol}<< ${dict} /Length ${data.length} >>${eol}stream${eol}`);
      push(data);
      push(`${eol}endstream${eol}endobj${eol}`);
    };
    push("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n");
    const content = zlib.deflateSync(lat("q 200 0 0 100 10 10 cm /Im1 Do Q BT /F1 12 Tf 10 120 Td (Factura 2026) Tj ET"));
    obj(1, "/Filter /FlateDecode", content);
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), lat("JFIF\0"), noise(60_000, 7), Buffer.from([0xff, 0xd9])]);
    obj(2, "/Type /XObject /Subtype /Image /Width 200 /Height 100 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode", jpeg);
    obj(3, "/Type /XObject /Subtype /Image /Width 100 /Height 50 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode", Buffer.concat([Buffer.from([0xff, 0xd8]), noise(20_000, 11), Buffer.from([0xff, 0xd9])]));
    // Imagen Flate con predictor PNG (columnas de 8 px, 1 componente: filas de 9 bytes con el byte de filtro 0).
    const rows = Buffer.concat(Array.from({ length: 16 }, (_, r) => Buffer.concat([Buffer.from([0]), noise(8, 100 + r)])));
    obj(4, "/Type /XObject /Subtype /Image /Width 8 /Height 16 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 1 /BitsPerComponent 8 /Columns 8 >>", zlib.deflateSync(rows));
    // Fuente incrustada (datos binarios comprimidos) y un flujo sin filtro de texto.
    obj(5, "/Filter /FlateDecode /Length1 30000", zlib.deflateSync(noise(30_000, 21)));
    obj(6, "", lat("0 0 m 10 10 l S"));
    // ObjStm con dos objetos y xref stream, como los exporta un PDF 1.5+.
    const first = "7 0 8 30 ";
    const body = `${first}<< /Type /Catalog /Pages 8 0 R >>   << /Type /Pages /Kids [] /Count 0 >>`;
    obj(9, `/Type /ObjStm /N 2 /First ${first.length} /Filter /FlateDecode`, zlib.deflateSync(lat(body)));
    // Flujo de referencias de verdad: 11 filas de 5 bytes (tipo, desplazamiento de 3 bytes, generación o índice) con el predictor PNG «None».
    const entry = (t: number, a: number, b: number) => Buffer.from([0, t, (a >> 16) & 255, (a >> 8) & 255, a & 255, b]);
    const offX = len;
    const rowsX = [entry(0, 0, 255)];
    for (let k = 1; k <= 10; k++) rowsX.push(k === 7 || k === 8 ? entry(2, 9, k - 7) : entry(1, k === 10 ? offX : offs.get(k)!, 0));
    const xr = zlib.deflateSync(Buffer.concat(rowsX));
    push(`10 0 obj${eol}<< /Type /XRef /Size 11 /W [1 3 1] /Root 7 0 R /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 5 >> /Length ${xr.length} >>${eol}stream${eol}`);
    push(xr);
    push(`${eol}endstream${eol}endobj${eol}startxref${eol}${offX}${eol}%%EOF${eol}`);
    return Buffer.concat(parts);
  }
  it.each(["\n", "\r\n"] as const)("EOL %j", (eol) => {
    const pdf = legit(eol);
    expect(pdf.length).toBeGreaterThan(100_000);
    // Comprobación del propio PDF de prueba: sin falsas alarmas por azar en los datos aleatorios.
    expect(scan(new Uint8Array(pdf))).toEqual(CLEAN);
  });
});
