import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Único escritor del bucket (src/server/documents/storage-writer.ts, auditoría F3): solo hace cuatro cosas (guardar, quitar, firmar la descarga y dar de alta la fila), con la clave de servicio,
 * y traduce los comportamientos de storage-js (`remove` que no falla cuando no borra; `exists` que devuelve `data: false` CON error).
 */
const state: { client: unknown; opts: unknown[] } = { client: null, opts: [] };
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: (o?: unknown) => {
    state.opts.push(o);
    return state.client;
  },
}));

import { createDocumentWriter } from "@/server/documents/storage-writer";

type Calls = { upload: unknown[][]; remove: unknown[][]; exists: unknown[][]; sign: unknown[][]; rpc: unknown[][]; from: string[] };
function fakeClient(opts: { upload?: unknown; remove?: unknown; exists?: unknown; sign?: unknown; rpc?: unknown; throws?: "upload" | "remove" | "exists" | "sign" | "rpc" } = {}) {
  const calls: Calls = { upload: [], remove: [], exists: [], sign: [], rpc: [], from: [] };
  const boom = (k: string) => {
    if (opts.throws === k) throw new Error("service key secret");
  };
  state.client = {
    storage: {
      from: (bucket: string) => {
        calls.from.push(bucket);
        return {
          upload: async (...a: unknown[]) => (boom("upload"), calls.upload.push(a), opts.upload ?? { data: { path: "x" }, error: null }),
          remove: async (...a: unknown[]) => (boom("remove"), calls.remove.push(a), opts.remove ?? { data: [{ name: "x" }], error: null }),
          exists: async (...a: unknown[]) => (boom("exists"), calls.exists.push(a), opts.exists ?? { data: true, error: null }),
          createSignedUrl: async (...a: unknown[]) => (boom("sign"), calls.sign.push(a), opts.sign ?? { data: { signedUrl: "https://x.test/storage/v1/object/sign/entity-documents/p?token=t" }, error: null }),
        };
      },
    },
    rpc: async (...a: unknown[]) => (boom("rpc"), calls.rpc.push(a), opts.rpc ?? { data: "11111111-1111-4111-8111-111111111111", error: null }),
  };
  return calls;
}
const PATH = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f.pdf";

beforeEach(() => {
  state.client = null;
  state.opts = [];
});

describe("createDocumentWriter", () => {
  it("el cliente de servicio se pide con un plazo de 30 s por petición (remove y exists no admiten señal propia)", () => {
    fakeClient();
    createDocumentWriter();
    expect(state.opts).toEqual([{ fetchTimeoutMs: 30_000 }]);
  });
  it("sin clave de servicio (sin cliente) no hay escritor", () => {
    expect(createDocumentWriter()).toBeNull();
  });

  it("put: bucket entity-documents, sin sobrescribir, sin caché y con el tipo verificado", async () => {
    const calls = fakeClient();
    const bytes = new Uint8Array([1, 2, 3]);
    expect(await createDocumentWriter()!.put(PATH, bytes, "application/pdf")).toBe(true);
    expect(calls.from).toEqual(["entity-documents"]);
    expect(calls.upload[0]).toEqual([PATH, bytes, { contentType: "application/pdf", upsert: false, cacheControl: "0" }]);
  });
  it("put: un error o una excepción de storage es false, sin propagar su texto", async () => {
    fakeClient({ upload: { data: null, error: { message: "secret" } } });
    expect(await createDocumentWriter()!.put(PATH, new Uint8Array(1), "application/pdf")).toBe(false);
    fakeClient({ throws: "upload" });
    expect(await createDocumentWriter()!.put(PATH, new Uint8Array(1), "application/pdf")).toBe(false);
  });

  it("remove: borra y devuelve true si storage informa del objeto quitado (sin consultar más)", async () => {
    const calls = fakeClient();
    expect(await createDocumentWriter()!.remove(PATH)).toBe(true);
    expect(calls.remove[0]).toEqual([[PATH]]);
    expect(calls.exists).toEqual([]);
  });
  it("remove: si no devuelve nada, solo `exists` con data:false (objeto ya ausente, aunque venga con NoSuchKey) autoriza a seguir", async () => {
    fakeClient({ remove: { data: [], error: null }, exists: { data: false, error: { message: "Object not found", code: "NoSuchKey" } } });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(true);
    // El objeto sigue ahí: no se dice que está quitado.
    fakeClient({ remove: { data: [], error: null }, exists: { data: true, error: null } });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(false);
    // No se sabe: tampoco.
    fakeClient({ remove: { data: [], error: null }, exists: { data: null, error: { message: "exists failed" } } });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(false);
  });
  it("remove: un error de storage o una excepción es false", async () => {
    fakeClient({ remove: { data: null, error: { message: "secret" } } });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(false);
    fakeClient({ throws: "remove" });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(false);
    fakeClient({ remove: { data: [], error: null }, throws: "exists" });
    expect(await createDocumentWriter()!.remove(PATH)).toBe(false);
  });

  it("sign (H3): firma con la clave de servicio, un minuto como mucho y con el nombre de descarga que decide el servidor", async () => {
    const calls = fakeClient();
    expect(await createDocumentWriter()!.sign(PATH, "Certificado.pdf")).toBe("https://x.test/storage/v1/object/sign/entity-documents/p?token=t");
    expect(calls.from).toEqual(["entity-documents"]);
    expect(calls.sign[0]).toEqual([PATH, 60, { download: "Certificado.pdf" }]);
  });
  it("sign: un error, un resultado sin enlace o una excepción es null, sin propagar su texto", async () => {
    fakeClient({ sign: { data: null, error: { message: "secret" } } });
    expect(await createDocumentWriter()!.sign(PATH, "a.pdf")).toBeNull();
    fakeClient({ sign: { data: {}, error: null } });
    expect(await createDocumentWriter()!.sign(PATH, "a.pdf")).toBeNull();
    fakeClient({ throws: "sign" });
    expect(await createDocumentWriter()!.sign(PATH, "a.pdf")).toBeNull();
  });

  it("register: llama a document_register con la persona y los datos comprobados por el servidor, y devuelve el id", async () => {
    const calls = fakeClient();
    const r = await createDocumentWriter()!.register({ entityId: "e", userId: "u", path: PATH, title: "T", category: "contract", mime: "application/pdf", size: 10, sha256: "a".repeat(64), expiresOn: "2027-01-01" });
    expect(r).toEqual({ ok: true, id: "11111111-1111-4111-8111-111111111111" });
    expect(calls.rpc[0]).toEqual([
      "document_register",
      { p_entity: "e", p_user: "u", p_path: PATH, p_title: "T", p_category: "contract", p_mime: "application/pdf", p_size: 10, p_sha256: "a".repeat(64), p_country: null, p_issued_on: null, p_expires_on: "2027-01-01" },
    ]);
  });
  it("register: error de la base de datos, respuesta sin id o excepción: ok:false con el error para clasificarlo", async () => {
    fakeClient({ rpc: { data: null, error: { message: "document_duplicate" } } });
    const reg = { entityId: "e", userId: "u", path: PATH, title: "T", category: "other", mime: "application/pdf", size: 1, sha256: "a".repeat(64), expiresOn: null };
    expect(await createDocumentWriter()!.register(reg)).toEqual({ ok: false, error: { message: "document_duplicate" } });
    fakeClient({ rpc: { data: null, error: null } });
    expect(await createDocumentWriter()!.register(reg)).toMatchObject({ ok: false });
    fakeClient({ throws: "rpc" });
    expect(await createDocumentWriter()!.register(reg)).toMatchObject({ ok: false });
  });
});
