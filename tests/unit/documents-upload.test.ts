import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { EntityRole } from "@/server/app/entity-core";
import { checkFile, handleDocumentUpload, MAX_UPLOADS_IN_FLIGHT, MAX_UPLOADS_PER_USER, readBytesCapped, uploadsInFlight, uploadsInFlightFor, type UploadDeps } from "@/server/documents/upload";
import { MAX_FILE_BYTES, MAX_REQUEST_BYTES } from "@/lib/documents/rules";
import { accessFor, ENTITY, fakeDocs, OTHER_ENTITY, USER, type FakeOptions } from "./helpers/fake-docs";

const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3, 4]);
const NEW_ID = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";

interface Setup {
  role?: EntityRole | null;
  opts?: FakeOptions;
  origin?: boolean;
  allow?: boolean;
  plan?: { enforced: boolean; limitMb: number | null };
  lang?: "en" | "es";
  noWriter?: boolean;
  userId?: string;
}
function setup(s: Setup = {}) {
  const f = fakeDocs(s.opts);
  const deps: UploadDeps = {
    lang: async () => s.lang ?? "en",
    sameOrigin: () => s.origin ?? true,
    access: accessFor(f.supabase, s.role === undefined ? "member" : s.role, s.userId),
    allow: () => s.allow ?? true,
    storageLimit: async () => s.plan ?? { enforced: false, limitMb: null },
    newId: () => NEW_ID.toUpperCase(),
    writer: s.noWriter ? null : f.writer,
  };
  return { f, deps };
}

function form(file: { bytes: Uint8Array; name?: string; type?: string } | null, fields: Record<string, string> = { category: "vat_certificate" }) {
  const fd = new FormData();
  if (file) fd.set("file", new File([file.bytes as BlobPart], file.name ?? "certificado.pdf", { type: file.type ?? "application/pdf" }));
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}
const post = (fd: BodyInit | null, query = `entity=${ENTITY}`, headers: Record<string, string> = {}) => new Request(`https://ecc.test/api/app/upload/documentos/?${query}`, { method: "POST", body: fd, headers });
async function json(res: Response) {
  return (await res.json()) as Record<string, unknown>;
}

afterEach(() => expect(uploadsInFlight()).toBe(0));

describe("subida: camino feliz", () => {
  it("sube un PDF: el servidor escribe el objeto y después da de alta la fila; ruta de la empresa con uuid y extensión del tipo real, MIME verificado, hash y 201 sin caché", async () => {
    const { f, deps } = setup();
    const res = await handleDocumentUpload(post(form({ bytes: PDF }, { category: "vat_certificate", title: "Certificado de IVA", expiresOn: "2027-01-31" })), deps);
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await json(res)).toMatchObject({ ok: true, id: "11111111-1111-4111-8111-111111111111", title: "Certificado de IVA" });
    expect(f.calls.filter((c) => c.startsWith("rpc") || c === "upload")).toEqual(["upload", "rpc:document_register"]);
    expect(f.registered[0]).toMatchObject({
      p_entity: ENTITY,
      p_user: USER,
      p_path: `${ENTITY}/${NEW_ID}.pdf`,
      p_title: "Certificado de IVA",
      p_category: "vat_certificate",
      p_mime: "application/pdf",
      p_size: PDF.byteLength,
      p_sha256: createHash("sha256").update(PDF).digest("hex"),
      p_expires_on: "2027-01-31",
    });
    expect(f.uploaded).toEqual([{ path: `${ENTITY}/${NEW_ID}.pdf`, contentType: "application/pdf", size: PDF.byteLength, upsert: false }]);
  });
  it("sin título se usa el nombre del archivo sin extensión", async () => {
    const { f, deps } = setup();
    await handleDocumentUpload(post(form({ bytes: PDF, name: "Carta de alta.pdf" })), deps);
    expect(f.registered[0]).toMatchObject({ p_title: "Carta de alta" });
  });
});

describe("subida: el tipo sale de los bytes", () => {
  it("un HTML o un SVG con extensión y MIME de PDF se rechaza (415) sin registrar nada", async () => {
    for (const body of ['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', "<!doctype html><script>alert(1)</script>"]) {
      const { f, deps } = setup();
      const res = await handleDocumentUpload(post(form({ bytes: new TextEncoder().encode(body.padEnd(40, " ")), name: "factura.pdf", type: "application/pdf" })), deps);
      expect(res.status).toBe(415);
      expect((await json(res)).code).toBe("bad_type");
      expect(f.calls.filter((c) => c.startsWith("rpc") || c === "upload")).toEqual([]);
    }
  });
  it("un PNG con nombre .pdf se guarda como PNG: extensión y MIME salen del contenido", async () => {
    const { f, deps } = setup();
    const res = await handleDocumentUpload(post(form({ bytes: PNG, name: "trampa.pdf", type: "application/pdf" })), deps);
    expect(res.status).toBe(201);
    expect(f.registered[0]).toMatchObject({ p_mime: "image/png", p_path: `${ENTITY}/${NEW_ID}.png` });
    expect(f.uploaded[0]).toMatchObject({ contentType: "image/png" });
  });
  it("un PDF con JavaScript, cifrado o que no se puede revisar se rechaza con su motivo (422)", async () => {
    const cases: Array<[string, string]> = [
      ["%PDF-1.7\n<< /OpenAction << /S /JavaScript /JS (x) >> >>\n", "pdf_active"],
      ["%PDF-1.7\ntrailer << /Encrypt 3 0 R >>\n", "pdf_encrypted"],
      ["%PDF-1.7\n<< /Filter /FlateDecode >>\nstream\nno es zlib\nendstream\n", "pdf_uninspectable"],
    ];
    for (const [body, code] of cases) {
      const { f, deps } = setup();
      const res = await handleDocumentUpload(post(form({ bytes: new TextEncoder().encode(body) })), deps);
      expect(res.status).toBe(422);
      expect((await json(res)).code).toBe(code);
      expect(f.registered).toEqual([]);
    }
  });
  it("archivo vacío o ausente: 422", async () => {
    const a = setup();
    expect((await handleDocumentUpload(post(form({ bytes: new Uint8Array(0) })), a.deps)).status).toBe(422);
    const b = setup();
    expect((await handleDocumentUpload(post(form(null)), b.deps)).status).toBe(422);
    const c = setup();
    const fd = form(null);
    fd.set("file", "no soy un archivo");
    expect((await handleDocumentUpload(post(fd), c.deps)).status).toBe(422);
  });
  it("checkFile aplica el tope de 10 MB sobre los bytes reales", async () => {
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(PDF);
    expect(await checkFile(big)).toEqual({ ok: false, code: "too_large" });
    const edge = new Uint8Array(MAX_FILE_BYTES);
    edge.set(PDF);
    expect(await checkFile(edge)).toMatchObject({ ok: true, kind: "pdf" });
  });
  it("checkFile: si la revisión del PDF revienta, el archivo se rechaza (falla cerrado)", async () => {
    expect(await checkFile(PDF, async () => { throw new Error("hilo caído"); })).toEqual({ ok: false, code: "pdf_uninspectable" });
    expect(await checkFile(PDF, async () => ({ encrypted: false, active: false, uninspectable: false }))).toMatchObject({ ok: true });
  });
});

describe("subida: autorización y abuso", () => {
  it("otro origen: 403 sin tocar la sesión", async () => {
    const { f, deps } = setup({ origin: false });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(403);
    expect(f.calls).toEqual([]);
  });
  it.each([
    ["sin sesión ni pertenencia", { role: null }],
    ["un lector", { role: "viewer" as const }],
  ])("%s: 403 y nada se registra", async (_n, s) => {
    const { f, deps } = setup(s);
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(403);
    expect(f.registered).toEqual([]);
  });
  it("empresa ajena, ausente o con forma de inyección: 403", async () => {
    for (const q of [`entity=${OTHER_ENTITY}`, "", "entity=1", `entity=${ENTITY}'%20or%201=1`, "entity[]=x"]) {
      const { f, deps } = setup();
      expect((await handleDocumentUpload(post(form({ bytes: PDF }), q), deps)).status).toBe(403);
      expect(f.registered).toEqual([]);
    }
  });
  it("la ruta del objeto la construye el servidor: un campo `path` o `entity` del formulario no cuenta", async () => {
    const { f, deps } = setup();
    await handleDocumentUpload(post(form({ bytes: PDF }, { category: "contract", path: `${OTHER_ENTITY}/x.pdf`, entity: OTHER_ENTITY, storage_path: "../../x" })), deps);
    expect(f.registered[0]).toMatchObject({ p_entity: ENTITY, p_path: `${ENTITY}/${NEW_ID}.pdf` });
  });
  it("límite por titular: 429 con Retry-After", async () => {
    const { deps } = setup({ allow: false });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
  });
  it("sin multipart: 415", async () => {
    const { deps } = setup();
    expect((await handleDocumentUpload(post("{}", `entity=${ENTITY}`, { "content-type": "application/json" }), deps)).status).toBe(415);
  });
  it("Content-Length declarado por encima del tope: 413 sin leer el cuerpo", async () => {
    const { deps } = setup();
    const res = await handleDocumentUpload(post(form({ bytes: PDF }), `entity=${ENTITY}`, { "content-length": String(MAX_REQUEST_BYTES + 1) }), deps);
    expect(res.status).toBe(413);
  });
  it("cuerpo real por encima del tope aunque mienta la cabecera: 413", async () => {
    const { f, deps } = setup();
    const big = new Uint8Array(MAX_FILE_BYTES + 300 * 1024);
    big.set(PDF);
    // Cuerpo en trozos como el de una conexión real (con el de FormData de undici, cancelar la lectura deja un aviso interno ajeno al código probado).
    const multipart = new Response(form({ bytes: big }));
    const raw = new Uint8Array(await multipart.arrayBuffer());
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        for (let i = 0; i < raw.length; i += 64 * 1024) c.enqueue(raw.subarray(i, i + 64 * 1024));
        c.close();
      },
    });
    const req = new Request(`https://ecc.test/api/app/upload/documentos/?entity=${ENTITY}`, { method: "POST", body: stream, headers: { "content-type": multipart.headers.get("content-type")! }, duplex: "half" } as RequestInit);
    const res = await handleDocumentUpload(req, deps);
    expect(res.status).toBe(413);
    expect(f.registered).toEqual([]);
  });
  it("readBytesCapped corta en streaming al pasar el tope", async () => {
    const chunks = (n: number) =>
      new ReadableStream<Uint8Array>({
        start(c) {
          for (let i = 0; i < n; i++) c.enqueue(new Uint8Array(100));
          c.close();
        },
      });
    const req = new Request("https://ecc.test/", { method: "POST", body: chunks(10), duplex: "half" } as RequestInit);
    expect(await readBytesCapped(req, 999)).toBeNull();
    const ok = new Request("https://ecc.test/", { method: "POST", body: chunks(10), duplex: "half" } as RequestInit);
    expect((await readBytesCapped(ok, 1000) as Uint8Array).byteLength).toBe(1000);
  });
  it("readBytesCapped: un cliente que deja de enviar agota el plazo de inactividad y se corta (F5)", async () => {
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(c) { ctl = c; c.enqueue(new Uint8Array(10)); } });
    const req = new Request("https://ecc.test/", { method: "POST", body, duplex: "half" } as RequestInit);
    const t0 = Date.now();
    expect(await readBytesCapped(req, 1000, { idleMs: 40, totalMs: 5_000 })).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1_000);
    expect(() => ctl.enqueue(new Uint8Array(1))).toThrow(); // la lectura se canceló: el flujo ya no es de nadie
  });
  it("readBytesCapped: un goteo (un byte cada poco) agota el plazo total aunque nunca esté inactivo (F5)", async () => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const body = new ReadableStream<Uint8Array>({ start(c) { timer = setInterval(() => c.enqueue(new Uint8Array(1)), 10); }, cancel() { clearInterval(timer); } });
    const req = new Request("https://ecc.test/", { method: "POST", body, duplex: "half" } as RequestInit);
    const t0 = Date.now();
    expect(await readBytesCapped(req, 1_000_000, { idleMs: 200, totalMs: 150 })).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1_500);
    clearInterval(timer);
  });
  it("un cuerpo que se queda a medias: 408, y la ranura se libera (nada queda retenido)", async () => {
    let ctl!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({ start(c) { ctl = c; c.enqueue(new TextEncoder().encode("--x\r\n")); } });
    const { f, deps } = setup();
    deps.readLimits = { idleMs: 40, totalMs: 1_000 };
    const res = await handleDocumentUpload(new Request(`https://ecc.test/api/app/upload/documentos/?entity=${ENTITY}`, { method: "POST", body, headers: { "content-type": "multipart/form-data; boundary=x" }, duplex: "half" } as RequestInit), deps);
    expect(res.status).toBe(408);
    expect((await json(res)).code).toBe("upload_failed");
    expect(uploadsInFlight()).toBe(0);
    expect(uploadsInFlightFor(USER)).toBe(0);
    expect(f.calls).toEqual([]);
    expect(() => ctl.enqueue(new Uint8Array(1))).toThrow();
  });
  it("subidas simultáneas por encima del tope del proceso: 503 con Retry-After, y el contador vuelve a cero", async () => {
    const gates: Array<() => void> = [];
    // Una cuenta distinta por subida: así solo se agota el tope del proceso, no el de cada persona.
    const slow = (i: number): { f: ReturnType<typeof fakeDocs>; deps: UploadDeps } => {
      const s = setup({ userId: `f${i}f${i}f${i}f${i}-f${i}f${i}-4f${i}f-8f${i}f-f${i}f${i}f${i}f${i}f${i}f${i}f${i}f${i}f${i}f${i}f${i}f${i}` });
      s.deps.storageLimit = () => new Promise((r) => gates.push(() => r({ enforced: false, limitMb: null })));
      return s;
    };
    const running = Array.from({ length: MAX_UPLOADS_IN_FLIGHT }, (_v, i) => handleDocumentUpload(post(form({ bytes: PDF })), slow(i).deps));
    await vi_waitFor(() => gates.length === MAX_UPLOADS_IN_FLIGHT);
    expect(uploadsInFlight()).toBe(MAX_UPLOADS_IN_FLIGHT);
    const extra = await handleDocumentUpload(post(form({ bytes: PDF })), setup().deps);
    expect(extra.status).toBe(503);
    expect(extra.headers.get("retry-after")).toBe("5");
    gates.forEach((g) => g());
    expect((await Promise.all(running)).map((r) => r.status)).toEqual(Array(MAX_UPLOADS_IN_FLIGHT).fill(201));
  });
  it("por persona: la tercera subida simultánea de la MISMA cuenta recibe 429 aunque queden ranuras del proceso (F5)", async () => {
    expect(MAX_UPLOADS_PER_USER).toBeLessThan(MAX_UPLOADS_IN_FLIGHT);
    const gates: Array<() => void> = [];
    const mk = (userId: string) => {
      const s = setup({ userId });
      s.deps.storageLimit = () => new Promise((r) => gates.push(() => r({ enforced: false, limitMb: null })));
      return s.deps;
    };
    const mine = Array.from({ length: MAX_UPLOADS_PER_USER }, () => handleDocumentUpload(post(form({ bytes: PDF })), mk(USER)));
    await vi_waitFor(() => gates.length === MAX_UPLOADS_PER_USER);
    expect(uploadsInFlightFor(USER)).toBe(MAX_UPLOADS_PER_USER);
    const third = await handleDocumentUpload(post(form({ bytes: PDF })), mk(USER));
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toBe("10");
    expect(uploadsInFlight()).toBe(MAX_UPLOADS_PER_USER); // la rechazada no tomó ranura global
    // Otra cuenta sí puede subir mientras tanto.
    const other = handleDocumentUpload(post(form({ bytes: PDF })), mk("e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1"));
    await vi_waitFor(() => gates.length === MAX_UPLOADS_PER_USER + 1);
    gates.forEach((g) => g());
    expect([...(await Promise.all(mine)), await other].map((r) => r.status)).toEqual(Array(MAX_UPLOADS_PER_USER + 1).fill(201));
    expect(uploadsInFlightFor(USER)).toBe(0);
  });
  it("la ranura de la persona se toma antes que la global: con el proceso lleno, quien ya está en su tope recibe 429, no 503 (F5)", async () => {
    const gates: Array<() => void> = [];
    const others = ["e1e1e1e1-e1e1-4e1e-8e1e-e1e1e1e1e1e1", "e2e2e2e2-e2e2-4e2e-8e2e-e2e2e2e2e2e2"];
    const mk = (userId: string) => {
      const s = setup({ userId });
      s.deps.storageLimit = () => new Promise((r) => gates.push(() => r({ enforced: false, limitMb: null })));
      return s.deps;
    };
    const running = [USER, USER, others[0]!, others[1]!].map((u) => handleDocumentUpload(post(form({ bytes: PDF })), mk(u)));
    await vi_waitFor(() => gates.length === MAX_UPLOADS_IN_FLIGHT);
    const mineAgain = await handleDocumentUpload(post(form({ bytes: PDF })), mk(USER));
    expect(mineAgain.status).toBe(429);
    const stranger = await handleDocumentUpload(post(form({ bytes: PDF })), mk("e3e3e3e3-e3e3-4e3e-8e3e-e3e3e3e3e3e3"));
    expect(stranger.status).toBe(503);
    gates.forEach((g) => g());
    await Promise.all(running);
  });
  it("sin clave de servicio en el servidor (sin escritor): 503, sin leer el cuerpo ni tocar nada", async () => {
    const { f, deps } = setup({ noWriter: true });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(503);
    expect((await json(res)).code).toBe("unavailable");
    expect(f.calls).toEqual([]);
  });
});

async function vi_waitFor(cond: () => boolean) {
  for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
  if (!cond()) throw new Error("condición no cumplida");
}

describe("subida: datos del formulario", () => {
  it("categoría de ECC o inventada, título largo y fecha imposible: 422 con el campo", async () => {
    const cases: Array<[Record<string, string>, string, string]> = [
      [{ category: "engagement_letter" }, "category_invalid", "category"],
      [{ category: "otra" }, "category_invalid", "category"],
      [{}, "category_invalid", "category"],
      [{ category: "contract", title: "x".repeat(161) }, "title_long", "title"],
      [{ category: "contract", expiresOn: "2027-02-30" }, "date_invalid", "expiresOn"],
    ];
    for (const [fields, code, field] of cases) {
      const { f, deps } = setup();
      const res = await handleDocumentUpload(post(form({ bytes: PDF }, fields)), deps);
      expect(res.status).toBe(422);
      expect(await json(res)).toMatchObject({ code, field });
      expect(f.registered).toEqual([]);
    }
  });
  it("el nombre original solo es un título para mostrar: sin caracteres peligrosos", async () => {
    const { f, deps } = setup();
    await handleDocumentUpload(post(form({ bytes: PDF, name: '"<b>fa‮ctura.pdf' })), deps);
    expect(f.registered[0]!.p_title).toBe("bfactura");
  });
});

describe("subida: almacenamiento del plan y topes", () => {
  it("por encima del almacenamiento del plan: 402 antes de subir nada", async () => {
    const used = 100 * 1024 * 1024 - 10;
    const { f, deps } = setup({ plan: { enforced: true, limitMb: 100 }, opts: { rows: [{ id: "a", entity_id: ENTITY, storage_path: "p", title: "t", mime_type: "application/pdf", category: "other", evidence: false, uploaded_by_staff: false, engagement_id: null, size_bytes: used }] } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(402);
    expect((await json(res)).code).toBe("plan_limit");
    expect(f.registered).toEqual([]);
  });
  it("dentro del plan, o sin límite aplicado (planes no activos), sube", async () => {
    expect((await handleDocumentUpload(post(form({ bytes: PDF })), setup({ plan: { enforced: true, limitMb: 100 } }).deps)).status).toBe(201);
    expect((await handleDocumentUpload(post(form({ bytes: PDF })), setup({ plan: { enforced: false, limitMb: 100 } }).deps)).status).toBe(201);
  });
  it.each([
    ["document_duplicate", 409, "duplicate"],
    ["hard_limit:documents", 422, "count_limit"],
    ["plan_limit:storageMb", 402, "plan_limit"],
    ["document_forbidden", 403, "forbidden"],
  ])("la base de datos dice %s: %i %s, sin su texto", async (message, status, code) => {
    const { f, deps } = setup({ opts: { rpcError: { document_register: { message: `${message} detalle interno secret` } } } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(status);
    const body = await json(res);
    expect(body.code).toBe(code);
    expect(JSON.stringify(body)).not.toMatch(/secret|detalle interno/);
    // El objeto se escribió antes del alta; al fallar el alta, el servidor lo retira: no queda nada.
    expect(f.calls.filter((c) => c.startsWith("rpc") || c === "upload" || c === "remove")).toEqual(["upload", "rpc:document_register", "remove"]);
    expect(f.objects.size).toBe(0);
    expect(f.rows).toHaveLength(0);
  });
  it("el mismo contenido que ya está en la empresa: 409 antes de subir diez megas", async () => {
    const sha256 = createHash("sha256").update(PDF).digest("hex");
    const { f, deps } = setup({ opts: { rows: [{ id: "a", entity_id: ENTITY, storage_path: "p", title: "t", mime_type: "application/pdf", category: "other", evidence: false, uploaded_by_staff: false, engagement_id: null, size_bytes: 10, sha256 }] } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(409);
    expect((await json(res)).code).toBe("duplicate");
    expect(f.calls.includes("upload")).toBe(false);
  });
});

describe("subida: consistencia entre objeto y fila", () => {
  it("si el objeto no se guarda, no se registra nada y la respuesta no promete nada (502, sin texto del almacenamiento)", async () => {
    const { f, deps } = setup({ opts: { uploadError: true } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(502);
    const body = await json(res);
    expect(body.code).toBe("upload_failed");
    expect(JSON.stringify(body)).not.toMatch(/secret/);
    expect(f.rows).toHaveLength(0);
    expect(f.calls.filter((c) => c.startsWith("rpc") || c === "upload" || c === "remove")).toEqual(["upload"]);
  });
  it("si falla el alta y además falla retirar el objeto, se reintenta una vez y no se rompe (queda un objeto huérfano para el barrido)", async () => {
    const { f, deps } = setup({ opts: { removeError: true, rpcError: { document_register: { message: "boom secret" } } } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(500);
    expect(f.calls.filter((c) => c === "remove")).toHaveLength(2);
    expect(f.objects.size).toBe(1);
    expect(f.rows).toHaveLength(0);
  });
  it("una respuesta de alta que no es un uuid se trata como fallo y se retira el objeto", async () => {
    const { f, deps } = setup({ opts: { registerReturns: "no-uuid" } });
    const res = await handleDocumentUpload(post(form({ bytes: PDF })), deps);
    expect(res.status).toBe(500);
    expect(f.calls).toContain("remove");
    expect(f.objects.size).toBe(0);
  });
  it("mensajes en español cuando la plataforma está en español", async () => {
    const { deps } = setup({ lang: "es", role: "viewer" });
    const body = await json(await handleDocumentUpload(post(form({ bytes: PDF })), deps));
    expect(body.message).toMatch(/rol/i);
  });
});
