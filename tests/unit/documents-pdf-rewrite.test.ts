/**
 * D8, ronda 6 (D-078): el servidor RECONSTRUYE todo PDF aceptado con una biblioteca de confianza (@cantoo/pdf-lib 2.11.1) y solo se
 * guarda lo reconstruido. Tras cuatro rondas de divergencias lector/escáner, la garantía ya no depende de que el escáner entienda el
 * archivo como lo entiende un lector, sino de que el lector solo vea un PDF que escribió el servidor.
 *
 * Aquí se prueba la reescritura SOLA (sin la revisión de la entrada: `rewritePdf` en el hilo de pruebas con la biblioteca real) y el
 * camino de producción (`inspectPdf`, el hilo con plazo y el tope de descompresión instalado).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import * as lib from "@cantoo/pdf-lib";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { installDecodeGuard, PDF_REWRITE_LIMITS, rewritePdf, type PdfRewriteResult } from "@/lib/documents/pdf-rewrite";
import { scanPdf } from "@/lib/documents/pdf-scan";
import { inspectPdf, PDF_INSPECT_TIMEOUT_MS, pdfInspectTimeoutMs, runPdfWorker } from "@/server/documents/pdf-inspect";
import { checkFile } from "@/server/documents/upload";
import { buildClassicObjStmBomb, buildDuplicateKids, buildExpDag, buildHostile, buildInherited, buildManyObjects, buildObjStmBomb, buildPages, buildResourcesAmplification, buildXRefStreamBomb } from "./helpers/pdf-hostile";
import { HIDDEN_GENS, POCS, buildHidden, buildNested, buildRecovery } from "./helpers/pdf-poc";

// Cada revisión por el hilo carga la biblioteca (cientos de ms) y, con la suite en paralelo, bastante más.
vi.setConfig({ testTimeout: 30_000 });

const CLEAN = { encrypted: false, active: false, uninspectable: false };
const DIR = path.join(process.cwd(), "tests", "fixtures", "pdf");
const fixture = (f: string) => new Uint8Array(fs.readFileSync(path.join(DIR, f)));
const FIXTURES = ["waste-chromium.pdf", "waste-libreoffice.pdf", "waste-libreoffice-pdfa.pdf"];
const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");
const sha = (b: Uint8Array) => crypto.createHash("sha256").update(b).digest("hex");

/** La reescritura sola, en este hilo, con la biblioteca real y sin tope de descompresión (las bombas se prueban por el hilo). */
const rewrite = (b: Uint8Array | Buffer): Promise<PdfRewriteResult> =>
  rewritePdf(new Uint8Array(b), { lib: lib as never, guard: { tripped: () => false }, scan: scanPdf, zlib, limits: PDF_REWRITE_LIMITS });

const FORBIDDEN =
  /JavaScript|\/JS\b|OpenAction|\/AA\b|\/AF\b|EmbeddedFile|Filespec|\/EF\b|\/XFA|AcroForm|\/URI|\/Launch|SubmitForm|\/Annots|\/Names|\/Dest\b|\/Metadata|\/Thumb|\/PieceInfo|\/OPI|\/Ref\b|\/ObjStm|\/XRef|\/Widget|\/Link\b|\/Bead|\/B\b|\/F\b|\/FFilter|\/FDecodeParms/;

/** Lo que sale es un PDF de una sola sección, sin ninguna estructura que un lector (pdf.js) trate como activa, y el escáner lo da por limpio. */
function expectNeutral(out: Uint8Array, label = "") {
  const t = text(out);
  expect(t.startsWith("%PDF-"), label).toBe(true);
  expect(t, label).not.toMatch(FORBIDDEN);
  expect(t.split("startxref").length - 1, `${label} startxref`).toBe(1);
  expect(t.split("%%EOF").length - 1, `${label} %%EOF`).toBe(1);
  expect(/startxref\r?\n\d+\r?\n%%EOF\r?\n?$/.test(t), `${label} cola`).toBe(true);
  expect(scanPdf(new Uint8Array(out), zlib), label).toEqual(CLEAN);
}

async function pageBoxes(bytes: Uint8Array) {
  const doc = await lib.PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPages().map((p) => {
    const m = p.getMediaBox();
    return { box: [m.x, m.y, m.width, m.height], rot: p.getRotation().angle };
  });
}

/** Lo que hace legible un PDF (fuentes, imágenes y flujos de contenido de las páginas) tiene que sobrevivir a la reescritura. */
async function visualParts(bytes: Uint8Array) {
  const doc = await lib.PDFDocument.load(bytes, { updateMetadata: false });
  const kinds = { fonts: 0, images: 0, forms: 0 };
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof lib.PDFStream ? o.dict : o instanceof lib.PDFDict ? o : null;
    if (!d) continue;
    const type = String(d.get(lib.PDFName.of("Type")) ?? "");
    const sub = String(d.get(lib.PDFName.of("Subtype")) ?? "");
    if (type === "/Font" && sub !== "/CIDFontType2" && sub !== "/CIDFontType0") kinds.fonts++;
    if (sub === "/Image") kinds.images++;
    if (sub === "/Form") kinds.forms++;
  }
  const contents = doc.getPages().map((p) => {
    const c = p.node.Contents();
    return c instanceof lib.PDFArray ? c.size() : c ? 1 : 0;
  });
  return { ...kinds, contents };
}

describe("lo legítimo: se acepta y se guarda lo reconstruido", () => {
  it.each(FIXTURES)("%s: mismas páginas y MediaBox, salida neutra, y solo se guarda la salida (hash y tamaño de la salida)", async (f) => {
    const input = fixture(f);
    const r = await inspectPdf(input);
    expect(r).toMatchObject(CLEAN);
    expect(r.output, "la revisión devuelve los bytes reconstruidos").toBeInstanceOf(Uint8Array);
    const out = r.output!;
    expectNeutral(out, f);
    expect(await pageBoxes(out)).toEqual(await pageBoxes(input));
    expect(await visualParts(out), "fuentes, imágenes y contenido de cada página se conservan").toEqual(await visualParts(input));
    const check = await checkFile(input);
    expect(check.ok).toBe(true);
    if (check.ok) {
      expect(sha(check.bytes)).toBe(sha(out));
      expect(check.bytes.byteLength).toBe(out.byteLength);
      expect(sha(check.bytes)).not.toBe(sha(input));
    }
  });
  it("determinista: la misma entrada da la misma salida (mismo sha256) también con segundos de por medio", async () => {
    const input = fixture("waste-libreoffice-pdfa.pdf");
    const a = (await inspectPdf(input)).output!;
    await new Promise((r) => setTimeout(r, 1100));
    const b = (await inspectPdf(input)).output!;
    expect(sha(a)).toBe(sha(b));
  });
  it("las imágenes no pasan por la reescritura: se guardan tal cual", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const check = await checkFile(png);
    expect(check).toMatchObject({ ok: true, kind: "png" });
    if (check.ok) expect(check.bytes).toBe(png);
  });
});

describe("páginas con atributos heredados", () => {
  it("MediaBox, Rotate y Resources del nodo /Pages se escriben explícitos en cada página", async () => {
    const r = await rewrite(buildInherited());
    expect(r).toMatchObject(CLEAN);
    const out = r.output!;
    expect(await pageBoxes(out)).toEqual([
      { box: [0, 0, 595, 842], rot: 90 },
      { box: [0, 0, 300, 400], rot: 0 },
    ]);
    const t = text(out);
    expect(t.match(/\/MediaBox/g)?.length).toBe(2);
    expect(t.match(/\/Resources/g)?.length).toBe(2);
    expect(t).toMatch(/\/BaseFont \/Helvetica/);
    expectNeutral(out);
  });
});

describe("contenido activo hostil: sale limpio", () => {
  it.each([
    ["nombres normales", false],
    ["nombres codificados (/Java#53cript, /J#53)", true],
  ])("catálogo, páginas, formularios, adjuntos y Form XObject con /AF: %s", async (_n, encodedNames) => {
    const r = await rewrite(buildHostile({ encodedNames }));
    expect(r, JSON.stringify({ ...r, output: undefined })).toMatchObject(CLEAN);
    expectNeutral(r.output!, "hostil");
    expect((await pageBoxes(r.output!)).length).toBe(2);
  });
  it("por el hilo real (sin la revisión de entrada, para llegar a la reescritura) también sale limpio, y el tope de descompresión no estorba", async () => {
    const r = await runPdfWorker(new Uint8Array(buildHostile({ encodedNames: true })), { scanInput: false });
    expect(r, JSON.stringify({ ...r, output: undefined })).toMatchObject(CLEAN);
    expectNeutral(r.output!, "hostil por el hilo");
  });
  it("la entrada hostil no pasa la revisión de entrada (defensa en profundidad), ni por el hilo ni por checkFile", async () => {
    const pdf = new Uint8Array(buildHostile());
    expect((await inspectPdf(pdf)).active).toBe(true);
    expect((await checkFile(pdf)).ok).toBe(false);
  });
});

describe("todas las PoC de las rondas 3, 4 y 5: la reescritura sola las neutraliza o las rechaza", () => {
  const all: Array<[string, Buffer]> = [
    ...POCS.map((p): [string, Buffer] => [p.name, p.build()]),
    ...HIDDEN_GENS.flatMap((g) => (["ff", "nul"] as const).map((m): [string, Buffer] => [`hidden-${m}-${g}`, buildHidden(m, g)])),
    ["hidden-lin", buildHidden("lin", "-0")],
    ["recovery", buildRecovery()],
    ["nested", buildNested()],
  ];
  it.each(all)("%s", async (name, pdf) => {
    const r = await rewrite(pdf);
    if (r.output) {
      expect(r).toMatchObject(CLEAN);
      expectNeutral(r.output, name);
    } else {
      expect(r.active || r.uninspectable || r.encrypted, name).toBe(true);
    }
  });
  it("y por el camino de producción ninguna se acepta ni se guarda", async () => {
    for (const [name, pdf] of all) {
      const r = await inspectPdf(new Uint8Array(pdf));
      expect(r.active || r.uninspectable, name).toBe(true);
      expect(r.output, name).toBeUndefined();
    }
  }, 120_000);
});

describe("plazo del hilo", () => {
  it("vale 4 s, o el entero de PDF_INSPECT_TIMEOUT_MS entre 1.000 y 10.000; cualquier otra cosa se ignora (no se puede apagar)", () => {
    expect(PDF_INSPECT_TIMEOUT_MS).toBe(4_000);
    expect(pdfInspectTimeoutMs({})).toBe(4_000);
    expect(pdfInspectTimeoutMs({ PDF_INSPECT_TIMEOUT_MS: "8000" })).toBe(8_000);
    expect(pdfInspectTimeoutMs({ PDF_INSPECT_TIMEOUT_MS: "10000" })).toBe(10_000);
    for (const bad of ["0", "999", "10001", "12000", "30000", "-5", "abc", "1e4", "", " 5000", "5000 ", "0x1000", "99999999"]) expect(pdfInspectTimeoutMs({ PDF_INSPECT_TIMEOUT_MS: bad }), bad).toBe(4_000);
  });
});

/** Como `rewrite`, pero cuenta las llamadas a `save()` del documento nuevo (el escritor reserva el búfer de golpe). */
async function rewriteCountingSaves(b: Uint8Array | Buffer, limits = PDF_REWRITE_LIMITS as { maxPages: number; maxInputBytes: number; maxOutputBytes: number }): Promise<{ r: PdfRewriteResult; saves: number }> {
  let saves = 0;
  const Spy = Object.assign(Object.create(lib.PDFDocument), {
    create: async (o: never) => {
      const d = await lib.PDFDocument.create(o);
      const save = d.save.bind(d);
      d.save = ((...a: Parameters<typeof save>) => {
        saves++;
        return save(...a);
      }) as typeof d.save;
      return d;
    },
  });
  const r = await rewritePdf(new Uint8Array(b), { lib: { ...lib, PDFDocument: Spy } as never, guard: { tripped: () => false }, scan: scanPdf, zlib, limits });
  return { r, saves };
}

describe("amplación por objetos directos compartidos (H1): se rechaza antes de reservar el búfer de save()", () => {
  it("500 páginas heredan un /Resources directo de 200 KB (entrada de 200 KB): sale UNA copia (el recurso se registra una vez), no 100 MB", async () => {
    const pdf = buildResourcesAmplification(500, 200_000);
    expect(pdf.byteLength).toBeLessThan(400_000);
    const { r, saves } = await rewriteCountingSaves(pdf);
    expect(r).toMatchObject(CLEAN);
    expect(saves).toBe(1);
    expect(r.output!.byteLength).toBeLessThan(400_000);
  });
  it("el tamaño de lo que se va a escribir se calcula ANTES de save(): por encima del tope, output_too_large sin llamarlo", async () => {
    const { r, saves } = await rewriteCountingSaves(buildResourcesAmplification(50, 200_000), { ...PDF_REWRITE_LIMITS, maxOutputBytes: 100_000 });
    expect(r).toMatchObject({ uninspectable: true, detail: "output_too_large" });
    expect(r.output).toBeUndefined();
    expect(saves).toBe(0);
  });
  it("una página con /Resources propio listada 500 veces en /Kids: se rechaza (páginas repetidas) y save() no se llama", async () => {
    const { r, saves } = await rewriteCountingSaves(buildDuplicateKids(500, 200_000));
    expect(r).toMatchObject({ uninspectable: true, detail: "duplicate_pages" });
    expect(saves).toBe(0);
  });
  it("el /Resources directo heredado se escribe UNA vez (objeto indirecto compartido), no una por página", async () => {
    const r = await rewrite(buildResourcesAmplification(50, 1000));
    expect(r).toMatchObject(CLEAN);
    expect(r.output!.byteLength).toBeLessThan(20_000);
    expect(text(r.output!).split("/Pad").length - 1).toBe(1);
    expect((await pageBoxes(r.output!)).length).toBe(50);
  });
  it("por el hilo real también: sin plazo agotado y con una salida pequeña", async () => {
    const r = await runPdfWorker(new Uint8Array(buildResourcesAmplification(500, 200_000)), { scanInput: false });
    expect(r.reason).toBeUndefined();
    expect(r).toMatchObject(CLEAN);
    expect(r.output!.byteLength).toBeLessThan(400_000);
  });
});

describe("contenedores directos compartidos (L-a): rechazo barato, sin cálculo exponencial", () => {
  it.each([12, 22, 34])("cadena exponencial de %i niveles: shared_direct en menos de 500 ms, sin llamar a save()", async (levels) => {
    const pdf = buildExpDag(levels, 1000);
    expect(pdf.byteLength).toBeLessThan(20_000);
    const t0 = Date.now();
    const { r, saves } = await rewriteCountingSaves(pdf);
    const ms = Date.now() - t0;
    expect(r).toMatchObject({ uninspectable: true, detail: "shared_direct" });
    expect(saves).toBe(0);
    expect(ms).toBeLessThan(500);
  });
  it("lo legítimo no comparte contenedores directos: las fixtures y el /Resources heredado siguen limpios", async () => {
    for (const f of FIXTURES) expect((await rewrite(fixture(f))).detail, f).toBeUndefined();
    expect(await rewrite(buildResourcesAmplification(20, 500))).toMatchObject(CLEAN);
    expect(await rewrite(buildInherited())).toMatchObject(CLEAN);
  });
});

describe("topes", () => {
  it("más de 500 páginas: se rechaza; 500 se aceptan", async () => {
    const big = await rewrite(buildPages(501));
    expect(big).toMatchObject({ uninspectable: true, detail: "too_many_pages" });
    expect(big.output).toBeUndefined();
    const ok = await rewrite(buildPages(500));
    expect(ok).toMatchObject(CLEAN);
    expect((await pageBoxes(ok.output!)).length).toBe(500);
  }, 30_000);
  it("sin páginas, sin raíz o sin cabecera %PDF-: se rechaza", async () => {
    expect(await rewrite(Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n"))).toMatchObject({ uninspectable: true });
    expect(await rewrite(Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n"))).toMatchObject({ uninspectable: true });
    expect(await rewrite(Buffer.from("hola\n" + text(buildPages(1)).replace("%PDF-", "%PDX-"), "latin1"))).toMatchObject({ uninspectable: true, detail: "no_header" });
    // La cabecera puede ir precedida de basura dentro del primer kilobyte: la reescritura la tira.
    expect(await rewrite(Buffer.from("hola\n" + text(buildPages(1)), "latin1"))).toMatchObject(CLEAN);
    expect(await rewrite(Buffer.concat([Buffer.alloc(1100, 0x20), Buffer.from(buildPages(1))]))).toMatchObject({ uninspectable: true, detail: "no_header" });
  });
  it("cifrado: se marca como cifrado", async () => {
    const enc = Buffer.from(text(buildPages(1)).replace("/Root 1 0 R", "/Root 1 0 R /Encrypt << /Filter /Standard /V 1 /R 2 /O (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) /U (aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa) /P -4 >>"), "latin1");
    const r = await rewrite(enc);
    expect(r.encrypted || r.uninspectable).toBe(true);
    expect(r.output).toBeUndefined();
  });
  it("rendimiento: ~10.000 objetos pequeños en bastante menos que el plazo", async () => {
    const pdf = buildManyObjects(10_000);
    const t0 = Date.now();
    const r = await rewrite(pdf);
    const ms = Date.now() - t0;
    expect(r).toMatchObject(CLEAN);
    expect(ms).toBeLessThan(2500);
    const t1 = Date.now();
    const viaWorker = await inspectPdf(new Uint8Array(pdf));
    expect(viaWorker.reason, `sin plazo agotado (${Date.now() - t1} ms)`).toBeUndefined();
  }, 30_000);
});

describe("tope de descompresión (installDecodeGuard)", () => {
  /** Un DecodeStream de mentira con la misma forma que el de la biblioteca (ensureBuffer duplica hasta cubrir lo pedido). */
  const fake = () => {
    class DecodeStream {
      buffer = new Uint8Array(0);
      minBufferLength = 512;
      ensureBuffer(requested: number): Uint8Array {
        let size = this.minBufferLength;
        while (size < requested) size *= 2;
        this.buffer = new Uint8Array(size);
        return this.buffer;
      }
    }
    class Flate extends DecodeStream {}
    return { DecodeStream, Flate };
  };
  const lim = { maxDecodedPerStream: 1024, maxDecodedTotal: 1800 };
  it("deja pasar lo pequeño, corta lo que supera el tope por flujo y el total, y lo marca aunque alguien se trague el error", () => {
    const { DecodeStream, Flate } = fake();
    const g = installDecodeGuard(DecodeStream as never, [Flate as never], lim);
    expect(new Flate().ensureBuffer(600).byteLength).toBe(1024);
    expect(g.tripped()).toBe(false);
    expect(() => new Flate().ensureBuffer(1025)).toThrow("decode_limit");
    expect(g.tripped()).toBe(true);
  });
  it("el total cuenta lo reservado entre todos los flujos", () => {
    const { DecodeStream, Flate } = fake();
    const g = installDecodeGuard(DecodeStream as never, [Flate as never], lim);
    new Flate().ensureBuffer(1000); // 1024
    expect(() => new Flate().ensureBuffer(1000)).toThrow("decode_limit"); // 2048 > 1800
    expect(g.tripped()).toBe(true);
  });
  it("NaN e Infinity no se cuelan", () => {
    const { DecodeStream, Flate } = fake();
    installDecodeGuard(DecodeStream as never, [Flate as never], lim);
    expect(() => new Flate().ensureBuffer(Number.NaN)).toThrow("decode_limit");
    expect(() => new Flate().ensureBuffer(Number.POSITIVE_INFINITY)).toThrow("decode_limit");
  });
  it("falla cerrado: sin ensureBuffer, o con una subclase que lo redefine (una actualización de la biblioteca), lanza", () => {
    expect(() => installDecodeGuard({ prototype: {} } as never, [], lim)).toThrow("guard_unavailable");
    const { DecodeStream } = fake();
    class Sneaky extends DecodeStream {
      override ensureBuffer(n: number) {
        return super.ensureBuffer(n);
      }
    }
    expect(() => installDecodeGuard(DecodeStream as never, [Sneaky as never], lim)).toThrow("guard_bypassed");
  });
  it("es idempotente: instalarlo dos veces no lo envuelve dos veces", () => {
    const { DecodeStream, Flate } = fake();
    const a = installDecodeGuard(DecodeStream as never, [Flate as never], lim);
    const b = installDecodeGuard(DecodeStream as never, [Flate as never], lim);
    expect(b).toBe(a);
  });
});

describe("bomba de descompresión: el tope está instalado en la biblioteca que carga el hilo", () => {
  // Calienta la caché de archivos y de módulos: lo que se mide es el rechazo, no el primer arranque en frío.
  beforeAll(async () => {
    await runPdfWorker(new Uint8Array(buildPages(1)), { scanInput: false });
  }, 30_000);
  const bombs: Array<[string, () => Buffer]> = [
    ["flujo de objetos + flujo de referencias, 300 MiB", () => buildObjStmBomb(300)],
    ["flujo de objetos con tabla clásica, 300 MiB", () => buildClassicObjStmBomb(300)],
    ["el propio flujo de referencias, 300 MiB", () => buildXRefStreamBomb(300)],
    ["justo por encima del tope por flujo (65 MiB)", () => buildObjStmBomb(65)],
  ];
  it.each(bombs)("%s: se rechaza en menos de 1,5 s por el tope, no por el plazo", async (_n, make) => {
    const pdf = new Uint8Array(make());
    expect(pdf.byteLength).toBeLessThan(2 * 1024 * 1024);
    // Sin el tope, un archivo así tarda más de un segundo de más (o llena la memoria con las bombas de varios GB). El reloj de pared se
    // estropea con otros procesos compitiendo por el procesador (la suite corre en paralelo), así que se acepta una de dos: menos de
    // 1,5 s en términos absolutos (máquina libre) o menos de 0,7 s por encima de lo que tarda en el mismo momento un hilo con un PDF
    // trivial (el arranque del hilo y la carga de la biblioteca, que son lo que se inflama con la carga). Mejor de tres intentos, y cada
    // uno tiene que rechazar por el tope.
    let ok = false;
    let seen = "";
    for (let i = 0; i < 3 && !ok; i++) {
      const t0 = Date.now();
      const r = await runPdfWorker(pdf, { scanInput: false });
      const ms = Date.now() - t0;
      expect(r.reason, "no es un plazo agotado").toBeUndefined();
      expect(r).toMatchObject({ uninspectable: true, detail: "decode_limit" });
      expect(r.output).toBeUndefined();
      if (ms < 1500) ok = true;
      else {
        const b0 = Date.now();
        await runPdfWorker(new Uint8Array(buildPages(1)), { scanInput: false });
        const baseline = Date.now() - b0;
        seen = `${ms} ms con un hilo trivial en ${baseline} ms`;
        ok = ms - baseline < 700;
      }
    }
    expect(ok, seen).toBe(true);
  }, 90_000);
  it("un flujo de objetos legítimo de 1 MiB descomprimido NO salta el tope (la bomba de prueba, a escala)", async () => {
    const r = await runPdfWorker(new Uint8Array(buildObjStmBomb(1)), { scanInput: false });
    expect(r.detail).not.toBe("decode_limit");
  });
  it("la revisión de entrada rechaza las bombas antes de que la biblioteca las toque", async () => {
    for (const [, make] of bombs) expect((await inspectPdf(new Uint8Array(make()))).uninspectable).toBe(true);
  }, 30_000);
});
