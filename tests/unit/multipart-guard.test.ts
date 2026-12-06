import { describe, expect, it, vi } from "vitest";
import { countMultipartParts, MAX_MULTIPART_PARTS, multipartBoundary, tooManyParts } from "@/lib/http/multipart-guard";

const B = "----ECCBoundary7MA4YWxkTrZu0gW";
const CT = `multipart/form-data; boundary=${B}`;
const enc = (s: string) => new TextEncoder().encode(s);

/** Cuerpo multipart con `n` partes de texto de un byte. */
function manyParts(n: number, boundary = B): Uint8Array {
  const chunks: Buffer[] = [];
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="a"\r\n\r\nx\r\n`, "latin1");
  for (let i = 0; i < n; i += 1) chunks.push(head);
  chunks.push(Buffer.from(`--${boundary}--\r\n`, "latin1"));
  return new Uint8Array(Buffer.concat(chunks));
}

/** Lo que manda un navegador: file + title + category + expiresOn. */
async function realForm(extra = 0): Promise<{ bytes: Uint8Array; contentType: string }> {
  const fd = new FormData();
  fd.set("file", new File([new Uint8Array(64)], "a.pdf", { type: "application/pdf" }));
  fd.set("title", "t");
  fd.set("category", "contract");
  fd.set("expiresOn", "");
  for (let i = 0; i < extra; i += 1) fd.set(`extra${i}`, "x");
  const res = new Response(fd);
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: res.headers.get("content-type")! };
}

describe("multipartBoundary", () => {
  it("lee el boundary sin comillas y con comillas", () => {
    expect(multipartBoundary(`multipart/form-data; boundary=${B}`)).toBe(B);
    expect(multipartBoundary('multipart/form-data; boundary="a b:c"')).toBe("a b:c");
    expect(multipartBoundary("multipart/form-data; charset=utf-8; boundary=xyz; foo=bar")).toBe("xyz");
  });
  it("sin boundary utilizable da null", () => {
    expect(multipartBoundary("multipart/form-data")).toBeNull();
    expect(multipartBoundary("multipart/form-data; boundary=")).toBeNull();
    expect(multipartBoundary('multipart/form-data; boundary=""')).toBeNull();
    expect(multipartBoundary(`multipart/form-data; boundary=${"a".repeat(71)}`)).toBeNull();
    expect(multipartBoundary(`multipart/form-data; boundary="${"a".repeat(71)}"`)).toBeNull();
    expect(multipartBoundary(`multipart/form-data; boundary=${"a".repeat(2000)}`)).toBeNull();
  });
});

describe("countMultipartParts / tooManyParts", () => {
  it("el formulario real (4 partes) pasa; con una más, no", async () => {
    const ok = await realForm();
    expect(countMultipartParts(ok.bytes, ok.contentType)).toBe(4);
    expect(tooManyParts(ok.bytes, ok.contentType)).toBe(false);
    const extra = await realForm(1);
    expect(countMultipartParts(extra.bytes, extra.contentType)).toBe(5);
    expect(tooManyParts(extra.bytes, extra.contentType)).toBe(true);
    expect(MAX_MULTIPART_PARTS).toBe(4);
  });

  it("el delimitador de cierre no cuenta como parte", () => {
    expect(countMultipartParts(manyParts(1), CT)).toBe(1);
    expect(countMultipartParts(manyParts(0), CT)).toBe(0);
    expect(tooManyParts(manyParts(4), CT)).toBe(false);
    expect(tooManyParts(manyParts(5), CT)).toBe(true);
  });

  it("un --boundary que no está al principio de línea es contenido, no una parte", () => {
    const body = enc(`--${B}\r\nContent-Disposition: form-data; name="a"\r\n\r\nhola --${B} adios\r\n--${B}--\r\n`);
    expect(countMultipartParts(body, CT)).toBe(1);
  });

  it("también cuenta con saltos de línea sueltos (LF)", () => {
    const body = enc(`--${B}\nContent-Disposition: form-data; name="a"\n\nx\n`.repeat(6) + `--${B}--\n`);
    expect(tooManyParts(body, CT)).toBe(true);
  });

  it("sin boundary utilizable se cierra el paso (null y tooManyParts true)", () => {
    expect(countMultipartParts(manyParts(2), "multipart/form-data")).toBeNull();
    expect(tooManyParts(manyParts(2), "multipart/form-data")).toBe(true);
    expect(tooManyParts(manyParts(2), "multipart/form-data; boundary=" + "a".repeat(71))).toBe(true);
  });

  it("10 MB de partes de un byte (unas 140.000): rechazo rápido, sin construir nada por parte", () => {
    const body = manyParts(140_000);
    expect(body.byteLength).toBeGreaterThan(7_000_000);
    const t0 = performance.now();
    expect(tooManyParts(body, CT)).toBe(true);
    // La búsqueda se corta al pasar el tope: el coste no depende de cuántas partes mande el cliente.
    expect(countMultipartParts(body, CT)).toBe(MAX_MULTIPART_PARTS + 1);
    expect(performance.now() - t0).toBeLessThan(100);
  });

  it("sin tope de corte cuenta todas (para medir) y trabaja sobre una vista con desplazamiento", () => {
    expect(countMultipartParts(manyParts(1_000), CT, Infinity)).toBe(1_000);
    const inner = manyParts(3);
    const padded = new Uint8Array(inner.byteLength + 10);
    padded.set(inner, 5);
    expect(countMultipartParts(padded.subarray(5, 5 + inner.byteLength), CT)).toBe(3);
  });

  it("no hace falta formData() para decidirlo", () => {
    const spy = vi.spyOn(Response.prototype, "formData");
    try {
      tooManyParts(manyParts(50), CT);
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});
