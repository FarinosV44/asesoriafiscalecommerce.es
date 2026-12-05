import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { decodePdfNames, detectFileKind, inspectPdf, KIND_EXT, KIND_MIME } from "@/lib/documents/file-type";
import { cleanTitle, downloadFileName, expiryStatus, formatBytes, formatDay, isIsoDate, madridToday, parseDocumentMeta, safeDisplayName, titleFromFileName } from "@/lib/documents/rules";

const bytes = (...n: number[]) => Uint8Array.from(n);
const text = (s: string) => new TextEncoder().encode(s);
const pad = (head: Uint8Array, len = 64) => {
  const out = new Uint8Array(Math.max(len, head.length));
  out.set(head);
  return out;
};

describe("detectFileKind: el tipo sale de los bytes, no del nombre ni del tipo declarado", () => {
  it("acepta PDF, JPEG, PNG y WebP", () => {
    expect(detectFileKind(pad(text("%PDF-1.7\n")))).toBe("pdf");
    expect(detectFileKind(pad(bytes(0xff, 0xd8, 0xff, 0xe0)))).toBe("jpeg");
    expect(detectFileKind(pad(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)))).toBe("png");
    expect(detectFileKind(pad(Uint8Array.from([...text("RIFF"), 0, 0, 0, 0, ...text("WEBP")])))).toBe("webp");
  });
  it.each([
    ["SVG", '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><script>alert(1)</script></svg>'],
    ["HTML", "<!doctype html><html><body><script>alert(1)</script></body></html>"],
    ["ZIP / XLSX", "PK\u0003\u0004 contenido de un zip cualquiera"],
    ["ejecutable de Windows", "MZ\u0090\u0000\u0003\u0000\u0000\u0000 cabecera de un exe"],
    ["texto plano", "esto es una factura en texto plano sin cabecera"],
    ["GIF", "GIF89a\u0001\u0000\u0001\u0000 datos gif"],
    ["PDF con basura delante", "\n\n%PDF-1.4 el PDF no empieza en el byte 0"],
  ])("rechaza %s", (_n, body) => {
    expect(detectFileKind(pad(text(body)))).toBeNull();
  });
  it("rechaza lo vacío o demasiado corto", () => {
    expect(detectFileKind(new Uint8Array(0))).toBeNull();
    expect(detectFileKind(text("%PDF-1"))).toBeNull();
  });
  it("RIFF que no es WebP (un WAV) no pasa", () => {
    expect(detectFileKind(pad(Uint8Array.from([...text("RIFF"), 0, 0, 0, 0, ...text("WAVE")])))).toBeNull();
  });
  it("cada tipo tiene su MIME y su extensión fijos", () => {
    expect(KIND_MIME.pdf).toBe("application/pdf");
    expect(KIND_MIME.jpeg).toBe("image/jpeg");
    expect(KIND_EXT.jpeg).toBe("jpg");
    expect(Object.values(KIND_EXT).every((e) => /^[a-z]{3,4}$/.test(e))).toBe(true);
  });
});

describe("inspectPdf: contenido activo, cifrado y flujos que no se pueden revisar", () => {
  const pdf = (body: string) => text(`%PDF-1.7\n${body}\n%%EOF\n`);
  it("un PDF sencillo está limpio", () => {
    expect(inspectPdf(pdf("1 0 obj\n<< /Type /Catalog >>\nendobj"))).toEqual({ encrypted: false, active: false, uninspectable: false });
  });
  it.each(["/JavaScript", "/JS", "/OpenAction", "/AA", "/Launch", "/SubmitForm", "/EmbeddedFile", "/XFA", "/RichMedia", "/GoToR"])("detecta %s", (key) => {
    expect(inspectPdf(pdf(`1 0 obj\n<< ${key} 2 0 R >>\nendobj`)).active).toBe(true);
  });
  it("detecta el nombre disfrazado con #xx (/Java#53cript)", () => {
    expect(inspectPdf(pdf("<< /Java#53cript 2 0 R >>")).active).toBe(true);
    expect(decodePdfNames("/Java#53cript")).toBe("/JavaScript");
  });
  it("los enlaces /URI se permiten", () => {
    expect(inspectPdf(pdf("<< /S /URI /URI (https://example.com) >>")).active).toBe(false);
  });
  it("detecta un PDF cifrado", () => {
    expect(inspectPdf(pdf("trailer\n<< /Encrypt 5 0 R /Root 1 0 R >>")).encrypted).toBe(true);
  });
  it("mira dentro de los flujos FlateDecode", () => {
    const inner = deflateSync(Buffer.from("<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>"));
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Length 10 >>\nstream\n"), inner, Buffer.from("\nendstream\nendobj\n%%EOF\n")]);
    const info = inspectPdf(new Uint8Array(body));
    expect(info.active).toBe(true);
    expect(info.uninspectable).toBe(false);
  });
  it("un flujo Flate limpio no es activo", () => {
    const inner = deflateSync(Buffer.from("BT /F1 12 Tf (Hola) Tj ET"));
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n"), inner, Buffer.from("\nendstream\nendobj\n")]);
    expect(inspectPdf(new Uint8Array(body))).toEqual({ encrypted: false, active: false, uninspectable: false });
  });
  it("falla cerrado: filtro desconocido, compresión rota o flujo sin cerrar", () => {
    expect(inspectPdf(pdf("<< /Filter /LZWDecode >>\nstream\nxx\nendstream")).uninspectable).toBe(true);
    expect(inspectPdf(pdf("<< /Filter /FlateDecode >>\nstream\nesto no es zlib\nendstream")).uninspectable).toBe(true);
    expect(inspectPdf(pdf("<< >>\nstream\nsin cierre")).uninspectable).toBe(true);
  });
  it("las imágenes (DCTDecode) no hace falta descomprimirlas", () => {
    expect(inspectPdf(pdf("<< /Filter /DCTDecode >>\nstream\n\u00ff\u00d8\u00ff\nendstream")).uninspectable).toBe(false);
  });
});

describe("safeDisplayName y títulos", () => {
  it("quita la ruta, los caracteres de control y los de dirección de texto", () => {
    expect(safeDisplayName("C:\\Users\\x\\factura.pdf")).toBe("factura.pdf");
    expect(safeDisplayName("../../etc/passwd")).toBe("passwd");
    expect(safeDisplayName("factura\u202Efdp.exe")).toBe("facturafdp.exe");
    expect(safeDisplayName("a\u0000b\r\nc\u200Bd")).toBe("abcd");
  });
  it("quita comillas, ángulos y barras que rompen una cabecera o un HTML", () => {
    expect(safeDisplayName('"><img src=x onerror=alert(1)>.pdf')).toBe("img src=x onerror=alert(1).pdf");
  });
  it("recorta a 160 y no parte un par sustituto", () => {
    const long = "😀".repeat(200);
    const out = safeDisplayName(long);
    expect(Array.from(out)).toHaveLength(160);
    expect(out).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
  it("no devuelve nada para lo que no es texto", () => {
    expect(safeDisplayName(undefined)).toBe("");
    expect(safeDisplayName(42)).toBe("");
  });
  it("titleFromFileName quita la extensión y usa un respaldo", () => {
    expect(titleFromFileName("Certificado IVA 2026.pdf")).toBe("Certificado IVA 2026");
    expect(titleFromFileName(".pdf")).toBe("Document");
    expect(titleFromFileName("", "Documento")).toBe("Documento");
  });
  it("cleanTitle exige de 1 a 160 caracteres", () => {
    expect(cleanTitle("  Contrato  de   servicio ")).toBe("Contrato de servicio");
    expect(cleanTitle("   ")).toBeNull();
    expect(cleanTitle("x".repeat(161))).toBeNull();
    expect(cleanTitle("x".repeat(160))).toHaveLength(160);
    expect(cleanTitle(3)).toBeNull();
  });
});

describe("downloadFileName: ASCII seguro con la extensión del tipo guardado", () => {
  it("usa la extensión del MIME guardado, no la del nombre", () => {
    expect(downloadFileName("factura.exe", "application/pdf")).toBe("factura.exe.pdf");
    expect(downloadFileName("foto", "image/jpeg")).toBe("foto.jpg");
    expect(downloadFileName("foto", "image/webp")).toBe("foto.webp");
  });
  it("quita acentos y todo lo que no sea ASCII seguro", () => {
    expect(downloadFileName("Certificado de residencia fiscal ñ é", "application/pdf")).toBe("Certificado-de-residencia-fiscal-n-e.pdf");
    expect(downloadFileName('a"b\r\nContent-Type: text/html', "application/pdf")).not.toMatch(/["\r\n:;/\\ ]/);
  });
  it("sin base utilizable, «document»; un MIME raro no da una extensión peligrosa", () => {
    expect(downloadFileName("", "application/pdf")).toBe("document.pdf");
    expect(downloadFileName("\u202E\u202E", "application/pdf")).toBe("document.pdf");
    expect(downloadFileName("x", "text/html")).toBe("x.bin");
    expect(downloadFileName("x", undefined)).toBe("x.bin");
  });
  it("acota la longitud y no deja puntos dobles ni al principio", () => {
    const n = downloadFileName(`..${"a".repeat(300)}..`, "application/pdf");
    expect(n.length).toBeLessThanOrEqual(84);
    expect(n).not.toMatch(/\.\./);
    expect(n.startsWith(".")).toBe(false);
  });
});

describe("parseDocumentMeta", () => {
  const ok = { title: "Certificado", category: "vat_certificate", expiresOn: "2027-03-01" };
  it("acepta datos válidos y normaliza la fecha vacía a null", () => {
    expect(parseDocumentMeta(ok, "x")).toEqual({ ok: true, value: { title: "Certificado", category: "vat_certificate", expiresOn: "2027-03-01" } });
    expect(parseDocumentMeta({ ...ok, expiresOn: "" }, "x")).toMatchObject({ ok: true, value: { expiresOn: null } });
    expect(parseDocumentMeta({ ...ok, expiresOn: undefined }, "x")).toMatchObject({ ok: true, value: { expiresOn: null } });
  });
  it("sin título usa el de respaldo; sin respaldo, error", () => {
    expect(parseDocumentMeta({ ...ok, title: "  " }, "factura")).toMatchObject({ ok: true, value: { title: "factura" } });
    expect(parseDocumentMeta({ ...ok, title: "" }, "")).toEqual({ ok: false, field: "title", code: "title_required" });
  });
  it("título largo, categoría fuera de la lista y fechas imposibles", () => {
    expect(parseDocumentMeta({ ...ok, title: "x".repeat(161) }, "")).toEqual({ ok: false, field: "title", code: "title_long" });
    expect(parseDocumentMeta({ ...ok, category: "engagement_letter" }, "")).toEqual({ ok: false, field: "category", code: "category_invalid" });
    expect(parseDocumentMeta({ ...ok, category: "mandate" }, "")).toMatchObject({ ok: false, code: "category_invalid" });
    expect(parseDocumentMeta({ ...ok, category: undefined }, "")).toMatchObject({ ok: false, code: "category_invalid" });
    expect(parseDocumentMeta({ ...ok, expiresOn: "2027-02-30" }, "")).toEqual({ ok: false, field: "expiresOn", code: "date_invalid" });
    expect(parseDocumentMeta({ ...ok, expiresOn: "01/03/2027" }, "")).toMatchObject({ ok: false, code: "date_invalid" });
  });
  it("isIsoDate acota 1990 a 2100", () => {
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2023-02-29")).toBe(false);
    expect(isIsoDate("1989-12-31")).toBe(false);
    expect(isIsoDate("2101-01-01")).toBe(false);
    expect(isIsoDate(20260101)).toBe(false);
  });
});

describe("caducidad y formatos", () => {
  it("expiryStatus: sin fecha, vigente, a punto, caduca hoy y caducado", () => {
    expect(expiryStatus(null, "2026-12-05")).toEqual({ state: "none", days: null });
    expect(expiryStatus("2027-06-01", "2026-12-05").state).toBe("ok");
    expect(expiryStatus("2027-01-04", "2026-12-05")).toEqual({ state: "soon", days: 30 });
    expect(expiryStatus("2027-01-05", "2026-12-05")).toEqual({ state: "ok", days: 31 });
    expect(expiryStatus("2026-12-05", "2026-12-05")).toEqual({ state: "soon", days: 0 });
    expect(expiryStatus("2026-12-04", "2026-12-05")).toEqual({ state: "expired", days: -1 });
  });
  it("madridToday usa el día de Madrid, no el de UTC", () => {
    expect(madridToday(new Date("2026-12-05T23:30:00Z"))).toBe("2026-12-06");
    expect(madridToday(new Date("2026-07-01T21:59:00Z"))).toBe("2026-07-01");
  });
  it("formatBytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(340 * 1024)).toBe("340 KB");
    expect(formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
    expect(formatBytes(2 * 1024 * 1024, "es")).toBe("2,0 MB");
    expect(formatBytes(-5)).toBe("0 B");
    expect(formatBytes(Number.NaN)).toBe("0 B");
  });
  it("formatDay: un día de calendario no se mueve con la zona horaria", () => {
    expect(formatDay("2026-12-31", "es")).toBe("31/12/2026");
    expect(formatDay("2026-12-31", "en")).toMatch(/^31 Dec 2026$/);
    expect(formatDay("2026-12-05T23:30:00Z", "es")).toBe("06/12/2026");
    expect(formatDay(null)).toBe("");
    expect(formatDay("basura")).toBe("");
  });
});
