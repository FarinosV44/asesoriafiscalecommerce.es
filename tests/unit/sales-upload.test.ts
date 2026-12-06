import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CommitPayload } from "@/lib/import/commit-rows";
import type { EntityRole } from "@/server/app/entity-core";
import type { SalesCommitter } from "@/server/sales/commit";
import { MAX_REQUEST_BYTES, MAX_UPLOADS_IN_FLIGHT, MAX_UPLOADS_PER_USER, READ_LIMITS, handleSalesUpload, readBytesCapped, uploadIpKey, uploadsInFlight, uploadsInFlightFor, uploadsInFlightForIp, type SalesAccess, type SalesUploadDeps } from "@/server/sales/upload";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER = "00000000-0000-4000-8000-0000000000a1";
const IMPORT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const CSV = "month,destination_country,net_amount\n2026-01,DE,100.50\n2026-01,FR,20\n2026-02,DE,5\n";

type Calls = { order: string[]; access: Array<{ entityId: unknown; minRole: EntityRole }>; commit: Array<{ entityId: string; userId: string; payload: CommitPayload }>; csvAllowed: number; committerBuilt: number; log: Array<{ op: string; code?: string }> };

function setup(over: Partial<SalesUploadDeps> & { role?: EntityRole | null; commit?: SalesCommitter["commit"]; country?: string | null } = {}) {
  const calls: Calls = { order: [], access: [], commit: [], csvAllowed: 0, committerBuilt: 0, log: [] };
  const committer: SalesCommitter = {
    commit:
      over.commit ??
      (async (entityId, userId, payload) => {
        calls.commit.push({ entityId, userId, payload });
        return { ok: true, importId: IMPORT_ID, outcome: "created" };
      }),
  };
  const role = over.role === undefined ? "member" : over.role;
  const deps: SalesUploadDeps = {
    lang: async () => "en",
    sameOrigin: () => true,
    // Igual que `requireEntityAccessLimited`: sesión, limitador y solo después la pertenencia.
    access: async (entityId, minRole, allow) => {
      calls.access.push({ entityId, minRole });
      calls.order.push("session");
      if (!allow(USER)) return "rate";
      calls.order.push("membership");
      const ok = role !== null && entityId === ENTITY && (["viewer", "member", "admin", "owner"].indexOf(role) >= ["viewer", "member", "admin", "owner"].indexOf(minRole));
      return ok ? ({ userId: USER, role: role!, country: over.country === undefined ? "ES" : over.country } satisfies SalesAccess) : null;
    },
    allow: () => (calls.order.push("limiter"), true),
    csvAllowed: async () => (calls.csvAllowed++, true),
    committer: () => (calls.committerBuilt++, committer),
    log: (e) => calls.log.push(e),
    ...over,
  };
  return { deps, calls };
}

function form(parts: { file?: string | Uint8Array | null; notice?: string | null; confirmPartial?: string; name?: string } = {}): FormData {
  const f = new FormData();
  if (parts.file !== null) f.set("file", new File([(parts.file ?? CSV) as BlobPart], parts.name ?? "ventas.csv", { type: "text/csv" }));
  if (parts.notice !== null) f.set("notice", parts.notice ?? "accepted");
  if (parts.confirmPartial) f.set("confirmPartial", parts.confirmPartial);
  return f;
}
const post = (body: FormData | ReadableStream | null, entity: string | null = ENTITY, headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/app/upload/ventas/${entity === null ? "" : `?entity=${entity}`}`, { method: "POST", body, headers, ...(body instanceof ReadableStream ? { duplex: "half" } : {}) } as RequestInit);
const json = async (r: Response) => (await r.json()) as Record<string, unknown>;

describe("handleSalesUpload: orden de las comprobaciones", () => {
  it("de otro origen: 403 y no toca ni la sesión", async () => {
    const { deps, calls } = setup({ sameOrigin: () => false });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(403);
    expect(calls.access).toEqual([]);
    expect(calls.commit).toEqual([]);
  });

  it("sin empresa, con una mal formada o ajena, o sin rol de escritura: 403 sin distinguir cuál", async () => {
    for (const [entity, role] of [[null, "member"], ["no-uuid", "member"], [OTHER, "member"], [ENTITY, "viewer"], [ENTITY, null]] as const) {
      const { deps, calls } = setup({ role });
      const r = await handleSalesUpload(post(form(), entity), deps);
      expect(r.status, `${entity}/${role}`).toBe(403);
      expect(await json(r)).toMatchObject({ ok: false, code: "forbidden" });
      expect(calls.commit).toEqual([]);
      expect(calls.csvAllowed).toBe(0);
    }
  });

  it("pide rol member como mínimo y no usa la cookie de empresa (la empresa viene en la dirección)", async () => {
    const { deps, calls } = setup();
    await handleSalesUpload(post(form()), deps);
    expect(calls.access).toEqual([{ entityId: ENTITY, minRole: "member" }]);
  });

  it.each(["member", "admin", "owner"] as const)("%s puede importar", async (role) => {
    const { deps, calls } = setup({ role });
    expect((await handleSalesUpload(post(form()), deps)).status).toBe(201);
    expect(calls.commit).toHaveLength(1);
  });

  it("orden de la guarda (B4): sesión, limitador y solo después la pertenencia", async () => {
    const { deps, calls } = setup();
    await handleSalesUpload(post(form()), deps);
    expect(calls.order).toEqual(["session", "limiter", "membership"]);
  });

  it("quien repite la subida y está frenado por el limitador no gasta lecturas de pertenencia: 429 aunque ni siquiera sea de la empresa", async () => {
    for (const role of ["member", null] as const) {
      const { deps, calls } = setup({ allow: () => false, role });
      const r = await handleSalesUpload(post(form()), deps);
      expect(r.status, String(role)).toBe(429);
      expect(calls.order).toEqual(["session"]);
    }
  });

  it("sobre el límite por titular: 429 con Retry-After, sin leer el cuerpo", async () => {
    const { deps, calls } = setup({ allow: () => false });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("60");
    expect(calls.csvAllowed).toBe(0);
  });

  it("no multipart: 415; Content-Length por encima del tope: 413; ninguno retiene ranuras", async () => {
    const { deps } = setup();
    const noForm = new Request(`http://localhost/api/app/upload/ventas/?entity=${ENTITY}`, { method: "POST", body: CSV, headers: { "content-type": "text/csv" } });
    expect((await handleSalesUpload(noForm, deps)).status).toBe(415);
    const big = post(form(), ENTITY, { "content-length": String(MAX_REQUEST_BYTES + 1) });
    expect((await handleSalesUpload(big, deps)).status).toBe(413);
    expect(uploadsInFlight()).toBe(0);
  });

  it("función del plan: Gratis recibe 402 ANTES de leer el cuerpo y de pedir el escritor de servicio", async () => {
    let read = false;
    const { deps, calls } = setup({ csvAllowed: async () => false });
    // highWaterMark 0: el flujo no se adelanta a leer; solo cuenta una lectura pedida por el manejador.
    const body = new ReadableStream({ pull: (c) => ((read = true), c.close()) }, { highWaterMark: 0 });
    const r = await handleSalesUpload(post(body, ENTITY, { "content-type": "multipart/form-data; boundary=x" }), deps);
    expect(r.status).toBe(402);
    expect(await json(r)).toMatchObject({ ok: false, code: "plan_limit" });
    expect(read).toBe(false);
    expect(calls.committerBuilt).toBe(0);
    expect(calls.commit).toEqual([]);
  });

  it("si no se pueden leer los derechos, falla (no abre la importación)", async () => {
    const { deps, calls } = setup({ csvAllowed: async () => { throw new Error("boom"); } });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(500);
    expect(calls.commit).toEqual([]);
  });

  it("sin escritor de servicio (falta la clave): 503 con Retry-After", async () => {
    const { deps } = setup({ committer: () => null });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(503);
    expect(r.headers.get("retry-after")).toBe("60");
  });
});

describe("handleSalesUpload: aviso de encargado y archivo", () => {
  it("sin el aviso aceptado en el servidor no se lee ni se guarda nada, aunque el archivo sea bueno", async () => {
    for (const notice of [null, "", "true", "on", "1", "ACCEPTED"]) {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(form({ notice })), deps);
      expect(r.status, String(notice)).toBe(422);
      expect(await json(r)).toMatchObject({ ok: false, code: "notice_required", field: "notice" });
      expect(calls.commit).toEqual([]);
    }
  });

  it("sin archivo, vacío o que no es un archivo: 422", async () => {
    for (const f of [form({ file: null }), form({ file: "" })]) {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(f), deps);
      expect(r.status).toBe(422);
      expect(await json(r)).toMatchObject({ code: "empty" });
      expect(calls.commit).toEqual([]);
    }
    const text = new FormData();
    text.set("file", CSV);
    text.set("notice", "accepted");
    const { deps } = setup();
    expect((await handleSalesUpload(post(text), deps)).status).toBe(422);
  });

  it("un archivo que no es la plantilla recibe el código del lector, sin citar su contenido", async () => {
    const { deps, calls } = setup();
    const secret = "FAKEPII_Ana_Perez";
    const r = await handleSalesUpload(post(form({ file: `month,foo\n2026-01,${secret}\n` })), deps);
    expect(r.status).toBe(422);
    const body = await json(r);
    expect(body).toMatchObject({ ok: false, code: "missing_columns" });
    expect(JSON.stringify(body)).not.toContain(secret);
    expect(JSON.stringify(body)).not.toContain("foo");
    expect(calls.commit).toEqual([]);
  });

  it("los límites del lector se aplican (filas) y dan 422 con su código", async () => {
    const { deps } = setup({ readerHooks: { maxRows: 2 } });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(422);
    expect(await json(r)).toMatchObject({ code: "too_many_rows" });
  });

  it("el cuerpo se corta al pasar el tope aunque Content-Length mienta (413)", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        if (sent++ > 40) return c.close();
        c.enqueue(chunk);
      },
    });
    const { deps } = setup();
    const r = await handleSalesUpload(post(body, ENTITY, { "content-type": "multipart/form-data; boundary=x" }), deps);
    expect(r.status).toBe(413);
    expect(sent).toBeLessThan(40);
    expect(uploadsInFlight()).toBe(0);
  });

  it("un cliente que no manda nada acaba en 408 y libera la ranura", async () => {
    const body = new ReadableStream<Uint8Array>({ pull: () => new Promise(() => {}) });
    const { deps } = setup({ readLimits: { idleMs: 30, totalMs: 500 } });
    const r = await handleSalesUpload(post(body, ENTITY, { "content-type": "multipart/form-data; boundary=x" }), deps);
    expect(r.status).toBe(408);
    expect(r.headers.get("connection")).toBe("close");
    expect(uploadsInFlight()).toBe(0);
    expect(uploadsInFlightFor(USER)).toBe(0);
  });
});

describe("handleSalesUpload: guardado", () => {
  it("lee, suma y llama a sales_import_commit con la empresa y el usuario de la SESIÓN (nunca del cuerpo)", async () => {
    const { deps, calls } = setup();
    const f = form();
    f.set("entityId", OTHER);
    f.set("userId", "otro");
    const r = await handleSalesUpload(post(f), deps);
    expect(r.status).toBe(201);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(await json(r)).toEqual({ ok: true, outcome: "created", importId: IMPORT_ID, months: 2, rowsRead: 3, rowsUsed: 3, skipped: {}, warnings: ["b2b_unknown"] });
    expect(calls.commit).toHaveLength(1);
    const c = calls.commit[0];
    expect(c.entityId).toBe(ENTITY);
    expect(c.userId).toBe(USER);
    expect(c.payload).toMatchObject({ source: "csv_generic", parserVersion: "csv-generic-1", periods: ["2026-01", "2026-02"], rowsRead: 3, rowsUsed: 3, fileBytes: Buffer.byteLength(CSV) });
    expect(c.payload.fileSha256).toBe(createHash("sha256").update(CSV).digest("hex"));
    expect(c.payload.rows).toEqual([
      { year: 2026, month: 1, destination_country: "DE", net_amount_cents: 10050 },
      { year: 2026, month: 1, destination_country: "FR", net_amount_cents: 2000 },
      { year: 2026, month: 2, destination_country: "DE", net_amount_cents: 500 },
    ]);
  });

  it("deja fuera el destino igual al país de establecimiento de la empresa y lo cuenta", async () => {
    const { deps, calls } = setup({ country: "DE" });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(201);
    expect(await json(r)).toMatchObject({ rowsRead: 3, rowsUsed: 1, skipped: { own_country: 2 } });
    expect(calls.commit[0].payload.rows.map((x) => x.destination_country)).toEqual(["FR"]);
  });

  it("el mismo archivo otra vez: la base responde «duplicate» y la ruta contesta 200 sin error (reintento seguro)", async () => {
    const { deps } = setup({ commit: async () => ({ ok: true, importId: IMPORT_ID, outcome: "duplicate" }) });
    const r = await handleSalesUpload(post(form()), deps);
    expect(r.status).toBe(200);
    expect(await json(r)).toMatchObject({ ok: true, outcome: "duplicate", importId: IMPORT_ID });
  });

  describe("meses a medias", () => {
    const partial = "month,destination_country,net_amount\n2026-01-10,DE,100\n2026-02-28,DE,20\n";
    it("sin confirmar no se guarda y devuelve los meses (409)", async () => {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(form({ file: partial })), deps);
      expect(r.status).toBe(409);
      expect(await json(r)).toMatchObject({ ok: false, code: "partial_period", periods: ["2026-01"] });
      expect(calls.commit).toEqual([]);
    });
    it("confirmado con confirmPartial=1 se guarda", async () => {
      const { deps, calls } = setup();
      const r = await handleSalesUpload(post(form({ file: partial, confirmPartial: "1" })), deps);
      expect(r.status).toBe(201);
      expect(calls.commit).toHaveLength(1);
      expect(await json(r)).toMatchObject({ warnings: expect.arrayContaining(["partial_period"]) });
    });
    it("solo «1» confirma", async () => {
      const { deps, calls } = setup();
      expect((await handleSalesUpload(post(form({ file: partial, confirmPartial: "true" })), deps)).status).toBe(409);
      expect(calls.commit).toEqual([]);
    });
  });

  describe("errores de la base de datos: clasificados, sin su texto", () => {
    const failing = (error: unknown) => setup({ commit: async () => ({ ok: false, error }) });
    it("plan_limit:csv_generico → 402 plan_limit; plan_limit:importsPerMonth → 402 import_limit", async () => {
      const a = failing({ code: "P0001", message: "plan_limit:csv_generico DETAIL secret-table" });
      const ra = await handleSalesUpload(post(form()), a.deps);
      expect(ra.status).toBe(402);
      const ba = await json(ra);
      expect(ba).toMatchObject({ code: "plan_limit" });
      expect(JSON.stringify(ba)).not.toContain("secret-table");
      const b = failing({ code: "P0001", message: "plan_limit:importsPerMonth" });
      const rb = await handleSalesUpload(post(form()), b.deps);
      expect(rb.status).toBe(402);
      expect(await json(rb)).toMatchObject({ code: "import_limit" });
    });
    it("permiso denegado → 403; cualquier otra cosa → 500 genérico, sin el mensaje de la base", async () => {
      expect((await handleSalesUpload(post(form()), failing({ code: "42501", message: "permission denied for table oss_sales" }).deps)).status).toBe(403);
      const other = failing({ code: "XX000", message: "relation \"public.oss_sales\" exploded for entity aaaaaaaa" });
      const r = await handleSalesUpload(post(form()), other.deps);
      expect(r.status).toBe(500);
      const text = JSON.stringify(await json(r));
      expect(text).not.toContain("oss_sales");
      expect(text).not.toContain("aaaaaaaa");
      expect(other.calls.log).toEqual([{ op: "sales_import_commit", code: "XX000" }]);
    });
    it("el escritor que lanza una excepción no deja la ranura ocupada", async () => {
      const { deps } = setup({ commit: async () => { throw new Error("boom"); } });
      const r = await handleSalesUpload(post(form()), deps);
      expect(r.status).toBe(500);
      expect(uploadsInFlight()).toBe(0);
      expect(uploadsInFlightFor(USER)).toBe(0);
    });
  });
});

describe("handleSalesUpload: subidas simultáneas", () => {
  const hang = () => new ReadableStream<Uint8Array>({ start() {} });
  const mp = { "content-type": "multipart/form-data; boundary=x" };

  it(`una persona solo tiene ${MAX_UPLOADS_PER_USER} importación en curso: la segunda recibe 429 y la ranura se libera al acabar`, async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const slow = new ReadableStream<Uint8Array>({
      async pull(c) {
        await gate;
        c.close();
      },
    });
    const { deps } = setup();
    const first = handleSalesUpload(post(slow, ENTITY, mp), deps);
    await new Promise((r) => setTimeout(r, 20));
    expect(uploadsInFlightFor(USER)).toBe(1);
    const second = await handleSalesUpload(post(form()), deps);
    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBe("10");
    release();
    await first;
    expect(uploadsInFlightFor(USER)).toBe(0);
    expect(uploadsInFlight()).toBe(0);
    expect((await handleSalesUpload(post(form()), deps)).status).toBe(201);
  });

  it("varias cuentas desde una misma IP no se llevan todas las ranuras (tope por IP) y se liberan", async () => {
    const ip = "203.0.113.9";
    const users = ["u1", "u2", "u3"];
    let n = 0;
    const mk = () => setup({ ip: () => ip, access: async () => ({ userId: users[n++ % users.length], role: "member", country: "ES" }) }).deps;
    const deps = mk();
    const open: Array<Promise<Response>> = [];
    open.push(handleSalesUpload(post(hang(), ENTITY, mp), { ...deps, readLimits: { idleMs: 80, totalMs: 200 } }));
    open.push(handleSalesUpload(post(hang(), ENTITY, mp), { ...deps, readLimits: { idleMs: 80, totalMs: 200 } }));
    await new Promise((r) => setTimeout(r, 20));
    expect(uploadsInFlightForIp(ip)).toBe(2);
    const third = await handleSalesUpload(post(form()), deps);
    expect(third.status).toBe(429);
    await Promise.all(open);
    expect(uploadsInFlightForIp(ip)).toBe(0);
    expect(uploadsInFlight()).toBe(0);
  });
});

describe("tope global de subidas simultáneas", () => {
  it(`con ${MAX_UPLOADS_IN_FLIGHT} importaciones en curso de personas y direcciones distintas, la siguiente recibe 503 con Retry-After y no lee el cuerpo`, async () => {
    const mp = { "content-type": "multipart/form-data; boundary=x" };
    let n = 0;
    const mk = (idle: number) => setup({ readLimits: { idleMs: idle, totalMs: 400 }, access: async () => ({ userId: `user-${n++}`, role: "member", country: "ES" }) }).deps;
    const open: Array<Promise<Response>> = [];
    for (let i = 0; i < MAX_UPLOADS_IN_FLIGHT; i += 1) open.push(handleSalesUpload(post(new ReadableStream<Uint8Array>({ start() {} }), ENTITY, mp), mk(150)));
    await new Promise((r) => setTimeout(r, 30));
    expect(uploadsInFlight()).toBe(MAX_UPLOADS_IN_FLIGHT);
    let read = false;
    const body = new ReadableStream({ pull: (c) => ((read = true), c.close()) }, { highWaterMark: 0 });
    const over = await handleSalesUpload(post(body, ENTITY, mp), mk(150));
    expect(over.status).toBe(503);
    expect(over.headers.get("retry-after")).toBe("5");
    expect(await json(over)).toMatchObject({ ok: false, code: "unavailable" });
    expect(read).toBe(false);
    await Promise.all(open);
    expect(uploadsInFlight()).toBe(0);
  });
});

describe("uploadIpKey: IPv6 agrupada por /56 (B2)", () => {
  it("dos /64 del mismo /56 comparten clave; otro /56 no; IPv4 e inexistente quedan como están", () => {
    expect(uploadIpKey("2001:db8:1:2a00::/64")).toBe(uploadIpKey("2001:db8:1:2aff::/64"));
    expect(uploadIpKey("2001:db8:1:2a00::/64")).not.toBe(uploadIpKey("2001:db8:1:2b00::/64"));
    expect(uploadIpKey("203.0.113.9")).toBe("203.0.113.9");
    expect(uploadIpKey(null)).toBeNull();
  });
});

describe("readBytesCapped: caudal mínimo (B2)", () => {
  const trickle = (bytesPerTick: number, everyMs: number) => {
    let timer: ReturnType<typeof setInterval> | undefined;
    return new ReadableStream<Uint8Array>({
      start(c) {
        timer = setInterval(() => c.enqueue(new Uint8Array(bytesPerTick)), everyMs);
      },
      cancel() {
        clearInterval(timer);
      },
    });
  };
  const req = (body: ReadableStream) => new Request("http://x/", { method: "POST", body, duplex: "half" } as RequestInit);

  it("un cliente que gotea (por debajo del mínimo, aunque nunca se quede callado) se corta pasado el margen", async () => {
    const t0 = Date.now();
    const out = await readBytesCapped(req(trickle(10, 15)), 1_000_000, { idleMs: 1000, totalMs: 5000, graceMs: 100, minBytesPerSec: 50_000 });
    expect(out).toBe("timeout");
    expect(Date.now() - t0).toBeLessThan(1000);
  });

  it("sin caudal mínimo ese mismo goteo seguiría hasta el plazo total", async () => {
    const out = await readBytesCapped(req(trickle(10, 15)), 1_000_000, { idleMs: 1000, totalMs: 300 });
    expect(out).toBe("timeout");
  });

  it("un cliente que sube con normalidad no se corta", async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(new Uint8Array(64 * 1024));
      },
    });
    const out = await readBytesCapped(req(body), 400_000, { idleMs: 1000, totalMs: 5000, graceMs: 0, minBytesPerSec: 50_000 });
    expect(out).toBeNull();
  });

  it("los plazos por defecto: total de 60 s o menos y caudal mínimo exigido", () => {
    expect(READ_LIMITS.totalMs).toBeLessThanOrEqual(60_000);
    expect(READ_LIMITS.minBytesPerSec).toBeGreaterThan(0);
    expect(READ_LIMITS.graceMs).toBeGreaterThan(0);
  });
});

describe("readBytesCapped", () => {
  it("devuelve los bytes, null al pasar el tope y vacío sin cuerpo", async () => {
    expect(await readBytesCapped(new Request("http://x/", { method: "POST", body: "hola" }), 10)).toEqual(new TextEncoder().encode("hola"));
    expect(await readBytesCapped(new Request("http://x/", { method: "POST", body: "hola mundo largo" }), 5)).toBeNull();
    expect(await readBytesCapped(new Request("http://x/", { method: "POST" }), 5)).toEqual(new Uint8Array(0));
  });
});
