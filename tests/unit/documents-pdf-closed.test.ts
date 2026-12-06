import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf } from "@/lib/documents/pdf-scan";
import { withXref } from "./helpers/pdf-xref";

/**
 * Re-auditoría de D8 (H1-bis), variantes que tienen que quedar cerradas: un ObjStm con el Catalog y su /OpenAction /JavaScript
 * escondido con filtros de imagen, con cabeceras que un lector lee y un recorrido ingenuo no («2 0obj», con comentarios en medio),
 * dentro de los datos de otro flujo, tras %%EOF o en una actualización incremental. Todas, con una xref válida para que el
 * resultado no sea «no inspeccionable» por falta de ella: o se detecta (activo) o se rechaza; nunca limpio.
 */
const L = (s: string) => Buffer.from(s, "latin1");
const z = (s: string) => zlib.deflateSync(L(s));
const CAT = "3 0 << /Type /Catalog /OpenAction << /S /JavaScript /JS (x) >> >>";
const hidden = (hdr: string) => {
  const d = z(CAT);
  return Buffer.concat([L(`${hdr}\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length ${d.length} >>\nstream\n`), d, L("\nendstream\nendobj\n")]);
};
const scan = (b: Buffer) => scanPdf(new Uint8Array(b), zlib);
const notClean = (r: { active: boolean; uninspectable: boolean }) => r.active || r.uninspectable;

describe("variantes del auditor que deben quedar cerradas (H1-bis)", () => {
  for (const f of ["CCITTFaxDecode", "JBIG2Decode", "JPXDecode", "DCTDecode"]) {
    it(`ObjStm con /${f} y con [/${f}] y /N indirecto: no limpio`, () => {
      const data = L("\x00\x01\x02 opaque image-coded object stream bytes \x03");
      const mk = (extra: string, filter: string) => withXref(Buffer.concat([L(`%PDF-1.7\n2 0 obj\n<< /Type /ObjStm ${extra} /First 4 /Filter ${filter} /Length ${data.length} >>\nstream\n`), data, L("\nendstream\nendobj\n%%EOF\n")]));
      expect(notClean(scan(mk("/N 1", `/${f}`)))).toBe(true);
      expect(notClean(scan(mk("/N 7 0 R", `[/${f}]`)))).toBe(true);
    });
  }
  for (const hdr of ["2 0obj", "2 0 %c\nobj", "2%c\n0 obj", "2\r\n0\r\nobj"]) {
    it(`cabecera ${JSON.stringify(hdr)}: dentro de un flujo sin filtro y en el primer nivel, no limpio`, () => {
      const inner = hidden(hdr);
      const inside = withXref(Buffer.concat([L(`%PDF-1.7\n1 0 obj\n<< /Length ${inner.length} >>\nstream\n`), inner, L("\nendstream\nendobj\n%%EOF\n")]));
      expect(notClean(scan(inside))).toBe(true);
      const top = withXref(Buffer.concat([L("%PDF-1.7\n"), inner, L("%%EOF\n")]));
      expect(notClean(scan(top))).toBe(true);
    });
  }
  it("un objeto tras %%EOF y una actualización incremental con ObjStm: no limpio", () => {
    expect(notClean(scan(withXref(Buffer.concat([L("%PDF-1.7\n%%EOF\n"), hidden("2 0 obj"), L("%%EOF\n")]))))).toBe(true);
    const first = withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n");
    const upd = Buffer.concat([first, hidden("2 0 obj"), L("startxref\n99\n%%EOF\n")]);
    expect(notClean(scan(upd))).toBe(true);
  });
});

describe("falsos positivos de la re-auditoría que ya no lo son", () => {
  it("Flate con /Length correcto y CRLF CRLF o espacio y LF antes de endstream; sin EOL; con /Length indirecto correcto", () => {
    const flate = zlib.deflateSync(L("BT (hello) Tj ET"));
    const one = (len: string, tail: string, extra = "") => withXref(Buffer.concat([L(`%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length ${len} >>\nstream\n`), flate, L(`${tail}endobj\n${extra}`)]));
    const clean = { encrypted: false, active: false, uninspectable: false };
    expect(scan(one(String(flate.length), "\r\n\r\nendstream\n"))).toEqual(clean);
    expect(scan(one(String(flate.length), " \nendstream\n"))).toEqual(clean);
    expect(scan(one(String(flate.length), "endstream\n"))).toEqual(clean);
    expect(scan(one("5 0 R", "\nendstream\n", `5 0 obj\n${flate.length}\nendobj\n`))).toEqual(clean);
  });
  it("XMP sin comprimir con «Revenue stream» y contenido con «waste stream»: limpios", () => {
    const xmp = `<x:xmpmeta><dc:title><rdf:li>Revenue stream report</rdf:li></dc:title></x:xmpmeta>`;
    const content = "BT /F1 12 Tf 72 712 Td (The packaging waste stream is reported yearly) Tj ET";
    const mk = (type: string, body: string) => withXref(`%PDF-1.4\n1 0 obj\n<< ${type} /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n`);
    expect(scan(mk("/Type /Metadata /Subtype /XML", xmp))).toEqual({ encrypted: false, active: false, uninspectable: false });
    expect(scan(mk("", content))).toEqual({ encrypted: false, active: false, uninspectable: false });
  });
  it("si el motor de inflado no dice cuántos bytes consumió, falla cerrado", () => {
    const flate = zlib.deflateSync(L("BT (hello) Tj ET"));
    const pdf = withXref(Buffer.concat([L(`%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length ${flate.length} >>\nstream\n`), flate, L("\nendstream\nendobj\n")]));
    const broken = { inflateSync: (buf: Uint8Array, o: { maxOutputLength: number; info: true }) => ({ buffer: (zlib.inflateSync(buf, o) as unknown as { buffer: Uint8Array }).buffer ?? zlib.inflateSync(buf), engine: { bytesWritten: "mucho" } }) };
    expect(scanPdf(new Uint8Array(pdf), broken as never)).toEqual({ encrypted: false, active: false, uninspectable: true });
    const noEngine = { inflateSync: (buf: Uint8Array) => ({ buffer: zlib.inflateSync(buf) }) };
    expect(scanPdf(new Uint8Array(pdf), noEngine as never)).toEqual({ encrypted: false, active: false, uninspectable: true });
  });
});
