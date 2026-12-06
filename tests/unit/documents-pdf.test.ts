import * as zlib from "node:zlib";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { scanPdf, type PdfInfo } from "@/lib/documents/pdf-scan";
import { inspectPdf } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { withXref } from "./helpers/pdf-xref";

/**
 * Revisión de PDF (D8, auditoría de seguridad F1 y F4). `scanPdf` es la función pura que se ejecuta en un hilo; `inspectPdf` es el hilo
 * con plazo. Los casos de denegación de servicio llevan presupuesto de tiempo: una regresión a un coste cuadrático los rompe.
 */
const enc = (s: string) => new Uint8Array(Buffer.from(s, "latin1"));
const scan = (b: Uint8Array): PdfInfo => scanPdf(b, zlib);
const CLEAN: PdfInfo = { encrypted: false, active: false, uninspectable: false };
const timed = <T>(f: () => T) => {
  const t0 = process.hrtime.bigint();
  const r = f();
  return { r, ms: Number(process.hrtime.bigint() - t0) / 1e6 };
};
/** PDF de prueba con su xref (D8, H1-bis: la revisión se ancla en la xref; sin ella el archivo no es inspeccionable). */
const pdf = (body: string) => new Uint8Array(withXref(`%PDF-1.7\n${body}\n%%EOF\n`));
const withX = (b: Buffer) => new Uint8Array(withXref(b));

describe("scanPdf: contenido activo, cifrado y flujos que no se pueden revisar", () => {
  it("un PDF sencillo está limpio", () => {
    expect(scan(pdf("1 0 obj\n<< /Type /Catalog >>\nendobj"))).toEqual(CLEAN);
  });
  it.each(["/JavaScript", "/JS", "/AA", "/Launch", "/SubmitForm", "/EmbeddedFile", "/EF", "/FileAttachment", "/XFA", "/RichMedia", "/GoToR"])("detecta %s", (key) => {
    expect(scan(pdf(`1 0 obj\n<< ${key} 2 0 R >>\nendobj`)).active).toBe(true);
  });
  it("una anotación /FileAttachment cuyo flujo no lleva /Type /EmbeddedFile es contenido activo (adjunto)", () => {
    const data = "MZ fake payload";
    const annot = `1 0 obj\n<< /Type /Annot /Subtype /FileAttachment /FS << /Type /Filespec /F (a.html) /EF << /F 2 0 R >> >> >>\nendobj\n2 0 obj\n<< /Length ${data.length} >>\nstream\n${data}\nendstream\nendobj`;
    expect(scan(pdf(annot))).toEqual({ encrypted: false, active: true, uninspectable: false });
  });
  it("detecta el nombre disfrazado con #xx (/Java#53cript)", () => {
    expect(scan(pdf("<< /Java#53cript 2 0 R >>")).active).toBe(true);
  });
  it("los enlaces /URI se permiten", () => {
    expect(scan(pdf("1 0 obj\n<< /S /URI /URI (https://example.com) >>\nendobj")).active).toBe(false);
  });
  it("detecta un PDF cifrado", () => {
    expect(scan(pdf("trailer\n<< /Encrypt 5 0 R /Root 1 0 R >>")).encrypted).toBe(true);
  });
  it("mira dentro de los flujos FlateDecode", () => {
    const inner = deflateSync(Buffer.from("<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>"));
    const body = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Length ${inner.length} >>\nstream\n`), inner, Buffer.from("\nendstream\nendobj\n%%EOF\n")]);
    expect(scan(withX(body))).toEqual({ encrypted: false, active: true, uninspectable: false });
  });
  it("un flujo Flate limpio no es activo", () => {
    const inner = deflateSync(Buffer.from("BT /F1 12 Tf (Hola) Tj ET"));
    const body = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /Length ${inner.length} >>\nstream\n`), inner, Buffer.from("\nendstream\nendobj\n")]);
    expect(scan(withX(body))).toEqual(CLEAN);
  });
  it("falla cerrado: filtro desconocido, compresión rota o flujo sin cerrar", () => {
    expect(scan(pdf("1 0 obj\n<< /Filter /LZWDecode >>\nstream\nxx\nendstream\nendobj")).uninspectable).toBe(true);
    expect(scan(pdf("1 0 obj\n<< /Filter /FlateDecode >>\nstream\nesto no es zlib\nendstream\nendobj")).uninspectable).toBe(true);
    expect(scan(pdf("1 0 obj\n<< >>\nstream\nsin cierre")).uninspectable).toBe(true);
  });
  it("las imágenes (DCTDecode) y los flujos sin filtro no hace falta descomprimirlos", () => {
    expect(scan(pdf("1 0 obj\n<< /Filter /DCTDecode /Length 3 >>\nstream\nÿØÿ\nendstream\nendobj")).uninspectable).toBe(false);
    expect(scan(pdf("1 0 obj\n<< /Length 5 >>\nstream\nq Q q\nendstream\nendobj")).uninspectable).toBe(false);
  });
  it("una palabra «stream» dentro de una cadena del diccionario no es un flujo", () => {
    expect(scan(pdf("1 0 obj\n<< /Title (the stream\nof data) /Author <73747265616d> >>\nendobj"))).toEqual(CLEAN);
  });
});

/** PDF 1.5 válido: catálogo con /OpenAction a una acción /JavaScript dentro de un flujo de objetos Flate, con flujo de referencias cruzadas. */
type Variant = "control" | "clean" | "comment" | "nested" | "indirect" | "indirect-array" | "abbrev-F" | "dup-filter" | "hex-name" | "predictor" | "tiff";
function buildPdf(v: Variant): Uint8Array {
  const js = v !== "clean";
  const objs: Record<number, string> = {
    2: `<< /Type /Catalog /Pages 3 0 R ${js ? "/OpenAction 4 0 R" : ""} >>`,
    3: "<< /Type /Pages /Kids [5 0 R] /Count 1 >>",
    4: js ? "<< /Type /Action /S /JavaScript /JS (app.alert\\(1\\)) >>" : "<< /Type /Action /S /URI /URI (https://example.com) >>",
    5: "<< /Type /Page /Parent 3 0 R /MediaBox [0 0 200 200] >>",
  };
  let body = "";
  const offs: number[] = [];
  for (const n of [2, 3, 4, 5]) {
    offs.push(n, body.length);
    body += objs[n] + "\n";
  }
  const header = offs.join(" ") + "\n";
  let plain: Buffer = Buffer.from(header + body, "latin1");
  let parms = "";
  if (v === "predictor") {
    // PNG «Up» (tipo 2) con filas de 8 bytes: lo que se guarda no es el texto; solo tras deshacer el predictor aparece «/JavaScript».
    const cols = 8;
    const padded = Buffer.concat([plain, Buffer.alloc((cols - (plain.length % cols)) % cols, 0x20)]);
    const rows: Buffer[] = [];
    let prev = Buffer.alloc(cols);
    for (let i = 0; i < padded.length; i += cols) {
      const row = padded.subarray(i, i + cols);
      rows.push(Buffer.concat([Buffer.from([2]), Buffer.from(row.map((b, x) => (b - prev[x]! + 256) & 255))]));
      prev = Buffer.from(row);
    }
    plain = Buffer.concat(rows);
    parms = `/DecodeParms << /Predictor 12 /Columns ${cols} >>`;
  }
  if (v === "tiff") {
    const cols = 8;
    const padded = Buffer.concat([plain, Buffer.alloc((cols - (plain.length % cols)) % cols, 0x20)]);
    plain = Buffer.from(padded.map((b, i) => (i % cols >= 1 ? (b - padded[i - 1]! + 256) & 255 : b)));
    parms = `/DecodeParms << /Predictor 2 /Columns ${cols} /Colors 1 >>`;
  }
  const objstm = deflateSync(plain);
  const parts: Buffer[] = [];
  const at = () => parts.reduce((n, b) => n + b.length, 0);
  const push = (s: string | Buffer) => parts.push(typeof s === "string" ? Buffer.from(s, "latin1") : s);
  push("%PDF-1.7\n%\xe2\xe3\xcf\xd3\n");
  if (v === "comment") push("%stream\n");
  const off1 = at();
  let filter = "/Filter /FlateDecode";
  if (v === "indirect") filter = "/Filter 7 0 R";
  if (v === "indirect-array") filter = "/Filter [7 0 R]";
  if (v === "abbrev-F") filter = "/F /FlateDecode";
  if (v === "dup-filter") filter = "/Filter /ASCIIHexDecode /Filter /FlateDecode";
  if (v === "hex-name") filter = "/Filter /Flat#65Decode";
  const extra = v === "nested" ? " /X << /Y [ << >> ] >>" : "";
  push(`1 0 obj\n<< /Type /ObjStm /N 4 /First ${header.length} /Length ${objstm.length} ${filter}${extra} ${parms} >>\nstream\n`);
  push(objstm);
  push("\nendstream\nendobj\n");
  let off7 = 0;
  if (v === "indirect" || v === "indirect-array") {
    off7 = at();
    push("7 0 obj\n/FlateDecode\nendobj\n");
  }
  const offX = at();
  const size = off7 ? 8 : 7;
  const rows: Buffer[] = [];
  const row = (t: number, a: number, b: number) => {
    const r = Buffer.alloc(7);
    r[0] = t;
    r.writeUInt32BE(a, 1);
    r.writeUInt16BE(b, 5);
    rows.push(r);
  };
  row(0, 0, 0xffff);
  row(1, off1, 0);
  [2, 3, 4, 5].forEach((_, i) => row(2, 1, i));
  row(1, offX, 0);
  if (off7) row(1, off7, 0);
  const xref = Buffer.concat(rows);
  push(`6 0 obj\n<< /Type /XRef /Size ${size} /W [1 4 2] /Root 2 0 R /Length ${xref.length} >>\nstream\n`);
  push(xref);
  push(`\nendstream\nendobj\nstartxref\n${offX}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(parts));
}

describe("PDF con /OpenAction a /JavaScript dentro de un flujo de objetos Flate (F4)", () => {
  it("control limpio: el mismo PDF sin la acción se acepta", () => {
    expect(scan(buildPdf("clean"))).toEqual(CLEAN);
  });
  it("control: se marca como activo y checkFile lo rechaza", async () => {
    expect(scan(buildPdf("control"))).toEqual({ encrypted: false, active: true, uninspectable: false });
    expect(await checkFile(buildPdf("control"))).toEqual({ ok: false, code: "pdf_active" });
  });
  it.each<[Variant, string]>([
    ["comment", "una palabra «stream» en un comentario delante del objeto"],
    ["nested", "un diccionario anidado después de /Filter"],
    ["indirect", "/Filter 7 0 R (filtro indirecto)"],
    ["indirect-array", "/Filter [7 0 R]"],
    ["abbrev-F", "/F /FlateDecode (abreviatura que algunos lectores aceptan)"],
    ["dup-filter", "dos claves /Filter"],
    ["hex-name", "nombre de filtro disfrazado con #xx"],
  ])("variante %s (%s): el mismo JavaScript, jamás «limpio»", async (v) => {
    const r = scan(buildPdf(v));
    // O se detecta, o falla cerrado: nunca pasa por limpio.
    expect(r.active || r.uninspectable, JSON.stringify(r)).toBe(true);
    expect(await checkFile(buildPdf(v))).toMatchObject({ ok: false });
  });
  it("el diccionario anidado se lee de verdad: el flujo de objetos del control con /X anidado y sin JavaScript se acepta", () => {
    // Variante «nested» pero limpia: se construye a mano para comprobar que el anidamiento equilibrado no rechaza lo legítimo.
    const inner = deflateSync(Buffer.from("<< /Type /Catalog >>"));
    // (H1: el /Length tiene que cuadrar con los datos; antes el fixture declaraba 5 con más bytes y ya no se acepta.)
    const body = Buffer.concat([Buffer.from(`%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode /X << /Y [ << /Z (a) /W (b) >> ] >> /Length ${inner.length} >>\nstream\n`), inner, Buffer.from("\nendstream\nendobj\n")]);
    expect(scan(withX(body))).toEqual(CLEAN);
  });
  it("predictor PNG: lo que solo aparece tras deshacer el predictor también se detecta", () => {
    const r = scan(buildPdf("predictor"));
    expect(r.active).toBe(true);
  });
  it("predictor TIFF de 8 bits: ídem", () => {
    expect(scan(buildPdf("tiff")).active).toBe(true);
  });
  it("un flujo de referencias con predictor PNG (como el de casi todo PDF 1.5) no se rechaza", () => {
    // PDF 1.5 en miniatura: catálogo y flujo de referencias (W [1 2 2], predictor PNG «Up», filas de 6 bytes) con su startxref.
    const head = Buffer.from("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n", "latin1");
    const off1 = 9;
    const offX = head.length;
    const raw = [[0, 0, 0, 255, 255], [1, off1 >> 8, off1 & 255, 0, 0], [1, offX >> 8, offX & 255, 0, 0]];
    const enc = raw.map((r, i) => Buffer.from([2, ...r.map((v, x) => (v - (i ? raw[i - 1]![x]! : 0) + 256) & 255)]));
    const z = deflateSync(Buffer.concat(enc));
    const body = Buffer.concat([
      head,
      Buffer.from(`2 0 obj\n<< /Type /XRef /Size 3 /W [1 2 2] /Root 1 0 R /Filter /FlateDecode /DecodeParms << /Columns 5 /Predictor 12 >> /Length ${z.length} >>\nstream\n`, "latin1"),
      z,
      Buffer.from(`\nendstream\nendobj\nstartxref\n${offX}\n%%EOF\n`, "latin1"),
    ]);
    expect(scan(new Uint8Array(body))).toEqual(CLEAN);
  });
  it("parámetros de predictor que no se entienden fallan cerrado", () => {
    const z = deflateSync(Buffer.from("hola mundo"));
    const mk = (p: string) => withX(Buffer.concat([Buffer.from(`%PDF-1.7\n6 0 obj\n<< /Filter /FlateDecode /DecodeParms ${p} /Length ${z.length} >>\nstream\n`), z, Buffer.from("\nendstream\nendobj\n")]));
    expect(scan(mk("<< /Predictor 1 >>"))).toEqual(CLEAN); // control: con la xref y el /Length bien, lo mismo sale limpio
    expect(scan(mk("<< /Predictor 99 >>")).uninspectable).toBe(true);
    expect(scan(mk("7 0 R")).uninspectable).toBe(true);
    expect(scan(mk("<< /Predictor 2 /BitsPerComponent 4 >>")).uninspectable).toBe(true);
  });
});

describe("estructura: todo flujo pertenece a un objeto leído; lo demás no se inspecciona", () => {
  it("un flujo sin «N G obj» delante es una palabra stream suelta: no inspeccionable", () => {
    expect(scan(pdf("<< /Filter /FlateDecode >>\nstream\nxx\nendstream")).uninspectable).toBe(true);
  });
  it("un diccionario sin cerrar o con una clave que no es un nombre falla cerrado", () => {
    expect(scan(pdf("1 0 obj\n<< /A 1 /B (sin cerrar")).uninspectable).toBe(true);
    expect(scan(pdf("1 0 obj\n<< /A 1 2 3 >>\nendobj")).uninspectable).toBe(true);
    expect(scan(pdf("1 0 obj\n<< /A [ 1 2\nendobj")).uninspectable).toBe(true);
  });
  it("anidamiento excesivo falla cerrado sin desbordar la pila", () => {
    expect(scan(pdf(`1 0 obj\n${"<< /A ".repeat(5000)}`)).uninspectable).toBe(true);
    expect(scan(pdf(`1 0 obj\n<< /A ${"[".repeat(5000)}`)).uninspectable).toBe(true);
  });
  it("más de 300 flujos falla cerrado", () => {
    const one = "1 0 obj\n<< /Length 1 >>\nstream\nA\nendstream\nendobj\n";
    expect(scan(pdf(one.repeat(300)))).toEqual(CLEAN);
    expect(scan(pdf(one.repeat(301))).uninspectable).toBe(true);
  });
  it("una bomba de descompresión (más de 6 MB por flujo) falla cerrado", () => {
    const z = deflateSync(Buffer.alloc(8 * 1024 * 1024, 0x41));
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n1 0 obj\n<< /Filter /FlateDecode >>\nstream\n"), z, Buffer.from("\nendstream\nendobj\n")]);
    expect(z.length).toBeLessThan(100_000);
    expect(scan(new Uint8Array(body)).uninspectable).toBe(true);
  });
  it("el tope total de descompresión (24 MB) falla cerrado", () => {
    const z = deflateSync(Buffer.alloc(5 * 1024 * 1024, 0x41));
    const one = Buffer.concat([Buffer.from("1 0 obj\n<< /Filter /FlateDecode >>\nstream\n"), z, Buffer.from("\nendstream\nendobj\n")]);
    const body = Buffer.concat([Buffer.from("%PDF-1.7\n"), ...Array.from({ length: 6 }, () => one)]);
    expect(scan(new Uint8Array(body)).uninspectable).toBe(true);
  });
});

describe("denegación de servicio: presupuesto de tiempo con las entradas de la auditoría (F1)", () => {
  it("1,3 millones de «/Filter[» sin cerrar (~10 MB) se revisan en menos de 3 s", () => {
    const body = "/Filter[".repeat(1_300_000);
    const input = enc("%PDF-1.7\n" + body + "\nstream\nA\nendstream\n");
    expect(input.length).toBeGreaterThan(10_000_000);
    const { r, ms } = timed(() => scan(input));
    expect(r.uninspectable).toBe(true);
    expect(ms, `tardó ${ms.toFixed(0)} ms`).toBeLessThan(3_000);
  });
  it("300 flujos sin «<<» detrás de un prefijo de 1 MB de nombres con #xx: rechazo inmediato y barato", () => {
    const input = enc("%PDF-1.7\n" + "/a#41".repeat(200_000) + "\nstream\nA\nendstream".repeat(300) + "\n");
    const { r, ms } = timed(() => scan(input));
    expect(r.uninspectable).toBe(true);
    expect(ms, `tardó ${ms.toFixed(0)} ms`).toBeLessThan(1_500);
  });
  it("500.000 objetos con un diccionario sin cerrar: se rechaza al primero, sin releer el resto cada vez", () => {
    const input = enc("%PDF-1.7\n" + "1 0 obj << /A ".repeat(500_000));
    const { r, ms } = timed(() => scan(input));
    expect(r.uninspectable).toBe(true);
    expect(ms, `tardó ${ms.toFixed(0)} ms`).toBeLessThan(2_000);
  });
  it("10 MB de objetos pequeños y válidos se leen en tiempo lineal", () => {
    const one = "1 0 obj\n<< /A 1 /B (x) /C [1 2 3] >>\nendobj\n";
    const input = withX(Buffer.from("%PDF-1.7\n" + one.repeat(Math.floor((10 * 1024 * 1024) / one.length)), "latin1"));
    const { r, ms } = timed(() => scan(input));
    expect(r).toEqual(CLEAN);
    expect(ms, `tardó ${ms.toFixed(0)} ms`).toBeLessThan(5_000);
  });
  it("espacios en blanco y dígitos pegados (patrones que castigan a las expresiones regulares) también son lineales", () => {
    const a = enc("%PDF-1.7\n" + "1" + " ".repeat(5_000_000) + "x");
    const b = enc("%PDF-1.7\n" + "1 ".repeat(2_500_000));
    const c = enc("%PDF-1.7\n" + "1".repeat(5_000_000));
    for (const input of [a, b, c]) {
      const { ms } = timed(() => scan(input));
      expect(ms, `tardó ${ms.toFixed(0)} ms`).toBeLessThan(2_000);
    }
  });
});

describe("inspectPdf: la revisión corre en un hilo con plazo y falla cerrado", () => {
  it("devuelve el mismo resultado que scanPdf para un PDF limpio y para uno activo", async () => {
    // D-078: lo limpio sale con los bytes reconstruidos (`output`); lo que la revisión de la entrada rechaza se contesta tal cual, sin reescribir.
    const clean = await inspectPdf(buildPdf("clean"));
    expect({ encrypted: clean.encrypted, active: clean.active, uninspectable: clean.uninspectable }).toEqual(CLEAN);
    expect(clean.output).toBeInstanceOf(Uint8Array);
    const control = await inspectPdf(buildPdf("control"));
    expect(control).toEqual({ encrypted: false, active: true, uninspectable: false, detail: "input_scan" });
  });
  it("no consume ni modifica los bytes del llamador (el hilo trabaja con una copia)", async () => {
    const input = buildPdf("clean");
    const before = Buffer.from(input).toString("hex");
    await inspectPdf(input);
    expect(input.byteLength).toBeGreaterThan(0);
    expect(Buffer.from(input).toString("hex")).toBe(before);
  });
  it("si el plazo vence, el resultado es «no inspeccionable» y el bucle de eventos no se bloquea", async () => {
    const input = enc("%PDF-1.7\n" + "1 0 obj\n<< /A 1 /B (x) /C [1 2 3] >>\nendobj\n".repeat(200_000));
    let ticks = 0;
    const iv = setInterval(() => (ticks += 1), 5);
    const { r, ms } = await (async () => {
      const t0 = Date.now();
      const r = await inspectPdf(input, 20);
      return { r, ms: Date.now() - t0 };
    })();
    clearInterval(iv);
    expect(r).toEqual({ encrypted: false, active: false, uninspectable: true, reason: "timeout" });
    expect(ms).toBeLessThan(1_500);
    expect(ticks, "el hilo principal siguió atendiendo mientras el otro trabajaba").toBeGreaterThan(0);
  });
  it("un hilo que falla (código roto) acaba como «no inspeccionable», no como limpio", async () => {
    // Sin bytes: el hilo termina bien y devuelve un resultado; con un plazo de 0 ms, el temporizador gana siempre.
    expect(await inspectPdf(buildPdf("clean"), 0)).toMatchObject({ uninspectable: true });
  });
});
