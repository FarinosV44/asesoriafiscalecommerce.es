import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { objStmPdf, withXref } from "./helpers/pdf-xref";

/**
 * Re-auditoría de D8 (H1-bis), falsos positivos: PDF REALES exportados por LibreOffice (también PDF/A, con «waste stream» en el XMP y
 * un /OpenAction que es un destino) y por Chromium (Skia/PDF) tienen que salir limpios, y /OpenAction es contenido activo solo si es
 * una acción distinta de /GoTo. Los PDF de tests/fixtures/pdf/ salen de un HTML de prueba sin datos personales.
 */
const CLEAN: PdfInfo = { encrypted: false, active: false, uninspectable: false };
const ACTIVE: PdfInfo = { encrypted: false, active: true, uninspectable: false };
const REJECTED: PdfInfo = { encrypted: false, active: false, uninspectable: true };
const DIR = path.join(process.cwd(), "tests", "fixtures", "pdf");
const read = (f: string) => new Uint8Array(fs.readFileSync(path.join(DIR, f)));
const scan = (b: Uint8Array | Buffer): PdfInfo => scanPdf(new Uint8Array(b), zlib);

describe("PDF reales de LibreOffice y Chromium", () => {
  it.each(["waste-libreoffice.pdf", "waste-libreoffice-pdfa.pdf", "waste-chromium.pdf"])("%s sale limpio por scanPdf, por el hilo y por checkFile", async (f) => {
    expect(scan(read(f))).toEqual(CLEAN);
    // D-078: además de limpio, sale reconstruido por el servidor (los bytes que se guardan; ver documents-pdf-rewrite.test.ts).
    const w = await inspectPdf(read(f));
    expect({ encrypted: w.encrypted, active: w.active, uninspectable: w.uninspectable }).toEqual(CLEAN);
    expect(w.output).toBeInstanceOf(Uint8Array);
    expect(await checkFile(read(f))).toMatchObject({ ok: true, kind: "pdf" });
  });
  it("el PDF/A de LibreOffice lleva «waste stream» en el XMP y un /OpenAction con destino (lo que dio el falso positivo)", () => {
    const s = Buffer.from(read("waste-libreoffice-pdfa.pdf")).toString("latin1");
    expect(s).toMatch(/waste stream/);
    expect(s).toMatch(/\/OpenAction\s*\[/);
  });
  it("tocar un byte de la xref del PDF real lo deja no inspeccionable (el ancla manda)", () => {
    const s = Buffer.from(read("waste-chromium.pdf")).toString("latin1");
    const sx = s.lastIndexOf("startxref");
    const bad = Buffer.from(s.slice(0, sx) + s.slice(sx).replace(/startxref\s+\d+/, "startxref\n7"), "latin1");
    expect(scan(bad)).toEqual(REJECTED);
  });
});

describe("/OpenAction: un destino no es una acción", () => {
  const cat = (extra: string) => `<< /Type /Catalog /Pages 2 0 R ${extra} >>`;
  const pages = "<< /Type /Pages /Kids [] /Count 0 >>";
  const classic = (openAction: string, more = "") => withXref(`%PDF-1.7\n1 0 obj\n${cat(openAction)}\nendobj\n2 0 obj\n${pages}\nendobj\n${more}%%EOF\n`);
  it("una lista directa [página /XYZ …] es un destino: limpio", () => {
    expect(scan(classic("/OpenAction [3 0 R /XYZ null null 0]"))).toEqual(CLEAN);
    expect(scan(classic("/OpenAction [3 0 R /Fit]"))).toEqual(CLEAN);
  });
  it("un diccionario directo: /GoTo es limpio; /URI, /Named y los sin /S son activos; /JavaScript y /Launch, también", () => {
    expect(scan(classic("/OpenAction << /S /GoTo /D [3 0 R /Fit] >>"))).toEqual(CLEAN);
    expect(scan(classic("/OpenAction << /S /URI /URI (https://example.com) >>"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction << /S /Named /N /Print >>"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction << /D [3 0 R /Fit] >>"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction << /S /JavaScript /JS (x) >>"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction << /S /Launch /F (a.exe) >>"))).toEqual(ACTIVE);
  });
  it("una referencia se resuelve por la xref: a una lista o a un /GoTo, limpio; a otra acción, activo; sin resolver, no inspeccionable", () => {
    expect(scan(classic("/OpenAction 5 0 R", "5 0 obj\n[3 0 R /XYZ 0 0 0]\nendobj\n"))).toEqual(CLEAN);
    expect(scan(classic("/OpenAction 5 0 R", "5 0 obj\n<< /S /GoTo /D [3 0 R /Fit] >>\nendobj\n"))).toEqual(CLEAN);
    expect(scan(classic("/OpenAction 5 0 R", "5 0 obj\n<< /S /URI /URI (https://example.com) >>\nendobj\n"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction 5 0 R", "5 0 obj\n<< /S /JavaScript /JS (x) >>\nendobj\n"))).toEqual(ACTIVE);
    expect(scan(classic("/OpenAction 9 0 R"))).toEqual(REJECTED);
  });
  it.each([false, true])("con el catálogo y la acción dentro de un flujo de objetos (Flate: %s)", (flate) => {
    const goto = objStmPdf([[1, cat("/OpenAction 3 0 R")], [2, pages], [3, "<< /S /GoTo /D [2 0 R /Fit] >>"]], { flate });
    expect(scan(goto)).toEqual(CLEAN);
    const uri = objStmPdf([[1, cat("/OpenAction 3 0 R")], [2, pages], [3, "<< /S /URI /URI (https://example.com) >>"]], { flate });
    expect(scan(uri)).toEqual(ACTIVE);
    const dest = objStmPdf([[1, cat("/OpenAction [2 0 R /XYZ 0 0 0]")], [2, pages]], { flate });
    expect(scan(dest)).toEqual(CLEAN);
    const missing = objStmPdf([[1, cat("/OpenAction 8 0 R")], [2, pages]], { flate });
    expect(scan(missing)).toEqual(REJECTED);
  });
  it("la acción /JavaScript dentro del flujo de objetos Flate sigue siendo activa", () => {
    expect(scan(objStmPdf([[1, cat("/OpenAction 3 0 R")], [2, pages], [3, "<< /S /JavaScript /JS (app.alert\\(1\\)) >>"]], { flate: true }))).toEqual(ACTIVE);
  });
});

describe("xref: el ancla", () => {
  it("un objeto comprimido cuyo flujo no lo contiene, o un desplazamiento que no coincide con su cabecera, es no inspeccionable", () => {
    const ok = objStmPdf([[1, "<< /Type /Catalog /Pages 2 0 R >>"], [2, "<< /Type /Pages /Kids [] /Count 0 >>"]], { flate: true });
    expect(scan(ok)).toEqual(CLEAN);
    const s = ok.toString("latin1");
    // el flujo de objetos pasa a ser el objeto 12, que no existe
    expect(scan(Buffer.from(s.replace("10 0 obj", "12 0 obj"), "latin1"))).toEqual(REJECTED);
    // desplazamiento desplazado un byte en la tabla clásica
    const classic = withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n").toString("latin1");
    expect(scan(Buffer.from(classic, "latin1"))).toEqual(CLEAN);
    expect(scan(Buffer.from(classic.replace("0000000009 00000 n", "0000000010 00000 n"), "latin1"))).toEqual(REJECTED);
  });
  it("sin xref, con startxref lejos del final o en un bucle de /Prev: no inspeccionable", () => {
    expect(scan(Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"))).toEqual(REJECTED);
    const base = withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n").toString("latin1");
    expect(scan(Buffer.from(base + "\n".repeat(2000), "latin1"))).toEqual(REJECTED);
    const loop = base.replace("/Root 1 0 R", "/Root 1 0 R /Prev " + base.indexOf("xref\n0"));
    expect(scan(Buffer.from(loop, "latin1"))).toEqual(REJECTED);
  });
  it("una actualización incremental con /Prev se lee entera", () => {
    const first = withXref("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n").toString("latin1");
    const prev = first.indexOf("xref\n0");
    const off2 = first.length;
    const upd = `2 0 obj\n<< /A 1 >>\nendobj\nxref\n2 1\n${String(off2).padStart(10, "0")} 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R /Prev ${prev} >>\nstartxref\n${off2 + "2 0 obj\n<< /A 1 >>\nendobj\n".length}\n%%EOF\n`;
    expect(scan(Buffer.from(first + upd, "latin1"))).toEqual(CLEAN);
  });
});
