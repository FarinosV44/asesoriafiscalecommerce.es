/**
 * Mantenimiento periódico (unidad CRON): autenticación por secreto, 405 al GET, aislamiento de trabajos, purgas por rpc y que
 * la respuesta no lleve datos personales. La base de datos es un doble en memoria (sin red ni Supabase real).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cronAuthorised } from "@/server/cron/auth";
import { CronJobError, runHousekeeping, type CronContext, type CronDb, type CronJob } from "@/server/cron/housekeeping";
import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";

const SECRET = "s3cret-0123456789-abcdefghij-XYZ"; // 32 caracteres, solo de prueba

/** Doble de la base: `rpc` devuelve lo que se programe por nombre. */
type RpcOutcome = { data: unknown; error: { code?: string; message?: string } | null };
const fakeDb = (outcomes: Record<string, RpcOutcome>) => {
  const calls: string[] = [];
  const db: CronDb = {
    rpc: async (fn) => {
      calls.push(fn);
      return outcomes[fn] ?? { data: null, error: { code: "PGRST202", message: `sin función ${fn}` } };
    },
  };
  return { db, calls };
};

const holder: { db: CronDb | null } = { db: null };
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => holder.db }));
const { POST, GET } = await import("@/app/api/cron/housekeeping/route");

const URL_ = "https://asesoriafiscalecommerce.es/api/cron/housekeeping/";
const post = (authorization?: string) => POST(new Request(URL_, { method: "POST", headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  holder.db = null;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cronAuthorised", () => {
  it("sin secreto configurado, nunca autoriza (ni con cabecera vacía ni con cualquiera)", () => {
    for (const secret of [undefined, ""]) {
      expect(cronAuthorised("Bearer ", secret)).toBe(false);
      expect(cronAuthorised(null, secret)).toBe(false);
      expect(cronAuthorised("Bearer algo", secret)).toBe(false);
      expect(cronAuthorised(`Bearer ${secret}`, secret)).toBe(false);
    }
  });
  it("con secreto de menos de 24 caracteres, nunca autoriza, aunque coincida", () => {
    const short = "x".repeat(23);
    expect(cronAuthorised(`Bearer ${short}`, short)).toBe(false);
    expect(cronAuthorised(`Bearer ${"x".repeat(24)}`, "x".repeat(24))).toBe(true); // el límite exacto vale
  });
  it("con secreto equivocado o en otro formato, no autoriza", () => {
    expect(cronAuthorised(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(cronAuthorised(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe(false);
    expect(cronAuthorised(`Bearer ${SECRET.toUpperCase()}`, SECRET)).toBe(false);
    expect(cronAuthorised(SECRET, SECRET)).toBe(false); // sin esquema
    expect(cronAuthorised(`Basic ${SECRET}`, SECRET)).toBe(false);
    expect(cronAuthorised(`Bearer ${SECRET} extra`, SECRET)).toBe(false);
    expect(cronAuthorised(null, SECRET)).toBe(false);
    expect(cronAuthorised("", SECRET)).toBe(false);
  });
  it("con el secreto correcto autoriza (esquema sin distinguir mayúsculas)", () => {
    expect(cronAuthorised(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(cronAuthorised(`bearer ${SECRET}`, SECRET)).toBe(true);
  });
});

describe("POST /api/cron/housekeeping/: autenticación", () => {
  it("sin secreto configurado, 401 incluso con una cabecera plausible, y no ejecuta nada", async () => {
    const { db, calls } = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null } });
    holder.db = db;
    delete process.env.CRON_SECRET; // variable ausente
    expect((await post("Bearer undefined")).status).toBe(401);
    expect((await post()).status).toBe(401);
    for (const v of ["", "corto"]) {
      vi.stubEnv("CRON_SECRET", v); // variable vacía o demasiado corta
      expect((await post(`Bearer ${v}`)).status).toBe(401);
      expect((await post()).status).toBe(401);
    }
    expect(calls).toEqual([]);
  });
  it("secreto corto (23) ⇒ 401 aunque se envíe tal cual", async () => {
    vi.stubEnv("CRON_SECRET", "y".repeat(23));
    holder.db = fakeDb({}).db;
    expect((await post(`Bearer ${"y".repeat(23)}`)).status).toBe(401);
  });
  it("secreto equivocado o ausente ⇒ 401 sin ejecutar nada; cuerpo y cabeceras fijos", async () => {
    const { db, calls } = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null } });
    holder.db = db;
    for (const h of [undefined, "Bearer mal", `Bearer ${SECRET}0`, `Basic ${SECRET}`]) {
      const res = await post(h);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "No autorizado" });
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
    expect(calls).toEqual([]);
  });
  it("GET ⇒ 405 con Allow: POST, también con el secreto correcto, y no ejecuta nada", async () => {
    const { db, calls } = fakeDb({});
    holder.db = db;
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(calls).toEqual([]);
  });
  it("con el secreto correcto ejecuta los trabajos y responde 200 con cabeceras noindex y no-store", async () => {
    const { db, calls } = fakeDb({ email_log_purge: { data: 3, error: null }, advisory_requests_purge: { data: 0, error: null } });
    holder.db = db;
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const body = (await res.json()) as { ok: boolean; jobs: { job: string; status: string; count: number | null; durationMs: number }[] };
    expect(body.ok).toBe(true);
    expect(body.jobs.map((j) => [j.job, j.status, j.count])).toEqual([
      ["email_log_purge", "ok", 3],
      ["advisory_requests_purge", "ok", 0],
    ]);
    expect(calls).toEqual(["email_log_purge", "advisory_requests_purge"]);
  });
});

describe("POST /api/cron/housekeeping/: aislamiento y respuesta sin datos personales", () => {
  it("si falla la purga de email_log, la de advisory_requests se ejecuta igualmente; 500 con el estado de cada una", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const PII = "maria.garcia@example.com";
    const { db, calls } = fakeDb({
      email_log_purge: { data: null, error: { code: "42501", message: `permission denied for user ${PII}` } },
      advisory_requests_purge: { data: 7, error: null },
    });
    holder.db = db;
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    const text = await res.text();
    const body = JSON.parse(text) as { ok: boolean; jobs: { job: string; status: string; count: number | null; error?: string }[] };
    expect(body.ok).toBe(false);
    expect(body.jobs.map((j) => [j.job, j.status, j.count, j.error])).toEqual([
      ["email_log_purge", "error", null, "db_error"],
      ["advisory_requests_purge", "ok", 7, undefined],
    ]);
    expect(calls).toEqual(["email_log_purge", "advisory_requests_purge"]);
    // Ni el mensaje de la base de datos ni el dato que traía llegan a la respuesta ni al registro.
    expect(text).not.toContain(PII);
    expect(text).not.toContain("permission denied");
    expect(text).not.toContain(SECRET);
    const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
    expect(logged).not.toContain(PII);
    expect(logged).not.toContain("permission denied");
    expect(logged).toContain("email_log_purge");
    expect(logged).toContain("42501");
  });
  it("sin cliente de servicio (Supabase sin configurar), cada purga falla con not_configured, sin lanzar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = null;
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    const body = (await res.json()) as { jobs: { error?: string }[] };
    expect(body.jobs.map((j) => j.error)).toEqual(["not_configured", "not_configured"]);
  });
  it("un resultado que no es un entero no negativo se rechaza (bad_result)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = fakeDb({ email_log_purge: { data: "5", error: null }, advisory_requests_purge: { data: -1, error: null } }).db;
    const body = (await (await post(`Bearer ${SECRET}`)).json()) as { jobs: { error?: string }[] };
    expect(body.jobs.map((j) => j.error)).toEqual(["bad_result", "bad_result"]);
  });
  it("la respuesta solo tiene claves cerradas: nada de texto libre", async () => {
    holder.db = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 2, error: null } }).db;
    const body = (await (await post(`Bearer ${SECRET}`)).json()) as { jobs: Record<string, unknown>[] };
    expect(Object.keys(body).sort()).toEqual(["jobs", "ok"]);
    for (const j of body.jobs) expect(Object.keys(j).sort()).toEqual(["count", "durationMs", "job", "status"]);
  });
});

describe("runHousekeeping (registro de trabajos)", () => {
  const ctx = (now = () => 0): CronContext => ({ db: null, now });
  const quiet = () => {};

  it("ejecuta en orden y aísla: un trabajo que lanza, uno que falla con código y uno que se cuelga no frenan al siguiente", async () => {
    const order: string[] = [];
    const jobs: CronJob[] = [
      { name: "boom", run: async () => { order.push("boom"); throw new Error("detalle interno con juan@example.com"); } },
      { name: "coded", run: async () => { order.push("coded"); throw new CronJobError("db_error", "sqlstate=XX000"); } },
      { name: "hung", timeoutMs: 20, run: () => { order.push("hung"); return new Promise(() => {}); } },
      { name: "fine", run: async () => { order.push("fine"); return { count: 4 }; } },
      { name: "no_count", run: async () => ({}) },
    ];
    const lines: string[] = [];
    const r = await runHousekeeping(jobs, ctx(), (l) => lines.push(l));
    expect(order).toEqual(["boom", "coded", "hung", "fine"]);
    expect(r.ok).toBe(false);
    expect(r.jobs.map((j) => [j.job, j.status, j.count, j.error])).toEqual([
      ["boom", "error", null, "unexpected"],
      ["coded", "error", null, "db_error"],
      ["hung", "error", null, "timeout"],
      ["fine", "ok", 4, undefined],
      ["no_count", "ok", null, undefined],
    ]);
    expect(JSON.stringify(r)).not.toContain("juan@example.com");
    expect(lines.join("\n")).not.toContain("juan@example.com");
    expect(lines.join("\n")).toContain("type=Error");
  });
  it("mide la duración con el reloj inyectado", async () => {
    let t = 1000;
    const now = () => t;
    const r = await runHousekeeping([{ name: "slow", run: async () => { t += 250; return { count: 1 }; } }], ctx(now), quiet);
    expect(r.jobs[0]!.durationMs).toBe(250);
  });
  it("sin trabajos, ok vacío; con todos bien, ok", async () => {
    expect(await runHousekeeping([], ctx(), quiet)).toEqual({ ok: true, jobs: [] });
    expect((await runHousekeeping([{ name: "a", run: async () => ({ count: 0 }) }], ctx(), quiet)).ok).toBe(true);
  });
  it("rechaza nombres repetidos o con formato incorrecto (error de programación, no de ejecución)", async () => {
    const j = (name: string): CronJob => ({ name, run: async () => ({}) });
    await expect(runHousekeeping([j("a"), j("a")], ctx(), quiet)).rejects.toThrow();
    await expect(runHousekeeping([j("Mal Nombre")], ctx(), quiet)).rejects.toThrow();
  });
  it("el registro real: purgas de email_log y advisory_requests, con nombres únicos", () => {
    expect(HOUSEKEEPING_JOBS.map((j) => j.name)).toEqual(["email_log_purge", "advisory_requests_purge"]);
  });
});
