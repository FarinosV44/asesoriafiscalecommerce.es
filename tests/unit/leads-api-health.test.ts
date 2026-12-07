/**
 * POST /api/leads/ con el almacén en Supabase (D-087) y /api/health/: el contrato de la API no cambia (éxito si AL MENOS un almacén
 * guardó la solicitud; 500 si ninguno) y la comprobación de salud informa de `leadsDb` sin consultar la base.
 */
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./helpers/fake-supabase";

const h: { db: FakeDb | null } = { db: null };
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => h.db }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const root = mkdtempSync(path.join(tmpdir(), "ecc-leads-api-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

let dir = root;
let n = 0;
let errors: unknown[][];
beforeEach(() => {
  dir = mkdtempSync(path.join(root, "d-"));
  process.env.LEADS_DIR = dir;
  h.db = new FakeDb();
  errors = [];
  vi.spyOn(console, "error").mockImplementation((...a: unknown[]) => void errors.push(a));
});
afterEach(() => vi.restoreAllMocks());

const valid = { funnel: "quick", name: "Marta Pérez Ruiz", email: "marta.perez@example.test", message: "Vendo en Amazon", privacy: true, startedAt: Date.now() - 60_000 };
const post = async () => {
  const { POST } = await import("@/app/api/leads/route");
  n += 1;
  return POST(new NextRequest("https://asesoriafiscalecommerce.es/api/leads/", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `203.0.113.${n}` }, body: JSON.stringify(valid) }));
};

describe("/api/leads con Supabase", () => {
  it("guarda en la tabla y en disco, y anota el resultado de los avisos en la fila", async () => {
    const res = await post();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.reference).toMatch(/^ECC-\d{8}-[0-9A-F]{6}$/);
    const rows = h.db!.table("web_leads");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reference).toBe(json.reference);
    expect(rows[0]!.notification).toEqual({ team: expect.any(String), client: expect.any(String) });
    expect(rows[0]!.notification).not.toEqual({ team: "pendiente", client: "pendiente" });
    expect(readdirSync(dir)).toEqual([`${json.reference}.json`]);
  });

  it("si Supabase falla, la solicitud queda en disco y la API responde bien", async () => {
    h.db!.failing.add("web_leads");
    const res = await post();
    expect(res.status).toBe(200);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it("sin Supabase configurado funciona como hasta ahora (disco)", async () => {
    h.db = null;
    expect((await post()).status).toBe(200);
    expect(readdirSync(dir)).toHaveLength(1);
  });

  it("si fallan los dos almacenes responde 500 sin contenido de la solicitud en el cuerpo ni en los registros", async () => {
    h.db!.failing.add("web_leads");
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file;
    const res = await post();
    expect(res.status).toBe(500);
    const body = JSON.stringify(await res.json());
    const logged = JSON.stringify(errors);
    for (const secret of [valid.name, valid.email, valid.message]) {
      expect(body).not.toContain(secret);
      expect(logged).not.toContain(secret);
    }
    expect(logged).toContain("lead_store_failed");
  });
});

describe("/api/health", () => {
  const KEYS = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  const get = async () => (await import("@/app/api/health/route")).GET();

  it("con Supabase configurado: leadsDb true, no pide LEADS_DIR y un disco roto no tumba la comprobación", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://abc.supabase.test";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon-test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file;
    const res = await get();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json).toMatchObject({ ok: true, leadsDb: true, leadsWritable: false });
    expect(json.missing.join(" ")).not.toMatch(/LEADS_DIR/);
    expect(JSON.stringify(json)).not.toContain("service-test"); // nunca valores
  });

  it("sin Supabase: leadsDb false y todo depende del disco, como antes", async () => {
    for (const k of KEYS) delete process.env[k];
    const ok = await (await get()).json();
    expect(ok).toMatchObject({ ok: true, leadsDb: false, leadsWritable: true });
    const file = path.join(dir, "no-es-una-carpeta");
    writeFileSync(file, "x");
    process.env.LEADS_DIR = file;
    const res = await get();
    expect(res.status).toBe(503);
    const bad = await res.json();
    expect(bad).toMatchObject({ ok: false, leadsDb: false, leadsWritable: false });
    expect(bad.missing.join(" ")).toMatch(/LEADS_DIR/);
  });
});
