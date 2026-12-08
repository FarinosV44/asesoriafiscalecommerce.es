/**
 * Mantenimiento periódico (unidad CRON): autenticación por secreto, 405 al GET, aislamiento de trabajos, purgas por rpc y que
 * la respuesta no lleve datos personales. La base de datos es un doble en memoria (sin red ni Supabase real).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cronAuthorised, cronSecretConfigured, normalizeCronSecret } from "@/server/cron/auth";
import { CronJobError, DEFAULT_JOB_TIMEOUT_MS, runHousekeeping, type CronJob, type CronRunContext } from "@/server/cron/housekeeping";
import { LEASE_NAME, LEASE_RPC_TIMEOUT_MS, LEASE_TTL_SECONDS } from "@/server/cron/lease";
import { HOUSEKEEPING_JOBS } from "@/server/cron/registry";

// Las pruebas de la ruta y de la concesión ejercitan el marco con las dos purgas originales; cada trabajo que añaden unidades posteriores
// (p. ej. el barrido de invitaciones de TEAM) se prueba en su propio fichero. El registro REAL (con todos) se comprueba aparte con
// `vi.importActual`: su lista exacta, que corren todos con sus llamadas y que la concesión cubre el peor caso.
vi.mock("@/server/cron/registry", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/cron/registry")>();
  return { ...real, HOUSEKEEPING_JOBS: real.HOUSEKEEPING_JOBS.filter((j) => !["team_invitations_expire", "web_leads_purge", "vies_watch", "vies_watch_purge"].includes(j.name)) };
});
const realRegistry = () => vi.importActual<typeof import("@/server/cron/registry")>("@/server/cron/registry").then((m) => m.HOUSEKEEPING_JOBS);

const SECRET = "s3cret-0123456789-abcdefghij-XYZ"; // 32 caracteres, solo de prueba

/**
 * Doble del cliente de Supabase: `rpc` devuelve un constructor con `abortSignal`, como el real, y responde lo que se programe
 * por nombre. La concesión (cron_lease_*) se concede y libera sola salvo que se programe otra cosa. `calls` solo recoge las
 * llamadas de los trabajos; `all` también las de la concesión.
 */
type RpcOutcome = { data: unknown; error: { code?: string; message?: string } | null };
const fakeDb = (outcomes: Record<string, RpcOutcome>) => {
  const calls: string[] = [];
  const all: string[] = [];
  const signals: (AbortSignal | undefined)[] = [];
  /** Todas las llamadas, con argumentos y señal (también las de la concesión). */
  const log: { fn: string; args: unknown; signal: AbortSignal | undefined }[] = [];
  const client = {
    rpc: (fn: string, args?: unknown) => {
      all.push(fn);
      if (!fn.startsWith("cron_lease_")) calls.push(fn);
      const outcome = outcomes[fn] ?? (fn === "cron_lease_acquire" ? { data: true, error: null } : fn === "cron_lease_release" ? { data: null, error: null } : { data: null, error: { code: "PGRST202", message: `sin función ${fn}` } });
      let signal: AbortSignal | undefined;
      const builder = {
        abortSignal(s: AbortSignal) {
          signal = s;
          return builder;
        },
        then: (ok: (v: RpcOutcome) => unknown, ko?: (e: unknown) => unknown) => {
          if (!fn.startsWith("cron_lease_")) signals.push(signal);
          log.push({ fn, args, signal });
          return Promise.resolve(outcome).then(ok, ko);
        },
      };
      return builder;
    },
  };
  return { db: client, calls, all, signals, log };
};

const holder: { db: unknown; throws: Error | null } = { db: null, throws: null };
vi.mock("@/lib/supabase/server", () => ({
  createServiceClient: () => {
    if (holder.throws) throw holder.throws;
    return holder.db;
  },
}));
const { POST, GET } = await import("@/app/api/cron/housekeeping/route");

const URL_ = "https://asesoriafiscalecommerce.es/api/cron/housekeeping/";
const post = (authorization?: string) => POST(new Request(URL_, { method: "POST", headers: authorization ? { authorization } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  holder.db = null;
  holder.throws = null;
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
      expect(res.headers.get("www-authenticate")).toBe("Bearer"); // F6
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
      ["deadline_reminders", "ok", 0], // D6: sin RESEND_API_KEY no envía nada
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
      ["deadline_reminders", "ok", 0, undefined],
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
    expect(body.jobs.map((j) => j.error)).toEqual(["not_configured", "not_configured", "not_configured"]);
  });
  it("un resultado que no es un entero no negativo se rechaza (bad_result)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = fakeDb({ email_log_purge: { data: "5", error: null }, advisory_requests_purge: { data: -1, error: null } }).db;
    const body = (await (await post(`Bearer ${SECRET}`)).json()) as { jobs: { error?: string }[] };
    expect(body.jobs.map((j) => j.error)).toEqual(["bad_result", "bad_result", undefined]); // el tercero (D6) no envía sin Resend
  });
  it("la respuesta solo tiene claves cerradas: nada de texto libre", async () => {
    holder.db = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 2, error: null } }).db;
    const body = (await (await post(`Bearer ${SECRET}`)).json()) as { jobs: Record<string, unknown>[] };
    expect(Object.keys(body).sort()).toEqual(["jobs", "ok"]);
    for (const j of body.jobs) expect(Object.keys(j).sort()).toEqual(["count", "durationMs", "job", "status"]);
  });
});

describe("runHousekeeping (registro de trabajos)", () => {
  const ctx = (now = () => 0): CronRunContext => ({ db: null, now });
  const quiet = () => {};

  it("ejecuta en orden y aísla: un trabajo que lanza, uno que falla con código y uno que se cuelga no frenan al siguiente", async () => {
    const order: string[] = [];
    const jobs: CronJob[] = [
      { name: "boom", run: async () => { order.push("boom"); throw new Error("detalle interno con juan@example.com"); } },
      { name: "coded", run: async () => { order.push("coded"); throw new CronJobError("db_error", { sqlstate: "XX000" }); } },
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
  it("el registro real: purgas de email_log y advisory_requests, purga de solicitudes web (D-087), barrido de invitaciones (TEAM) y recordatorios de plazos (D6) y Vigilancia VIES (D-097: comprobación y purga), con nombres únicos y todos se ejecutan", async () => {
    const REAL = await realRegistry();
    expect(REAL.map((j) => j.name)).toEqual(["email_log_purge", "advisory_requests_purge", "web_leads_purge", "team_invitations_expire", "deadline_reminders", "vies_watch", "vies_watch_purge"]);
    const f = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 2, error: null }, web_leads_purge: { data: 4, error: null }, team_invitations_expire_due: { data: 3, error: null }, deadline_reminder_sources: { data: [], error: null }, vies_watch_due: { data: [], error: null }, vies_watch_purge: { data: 5, error: null } });
    const r = await runHousekeeping(REAL, { db: f.db as never, now: () => 0 }, quiet);
    expect(r.ok).toBe(true);
    expect(f.calls.slice(0, 4)).toEqual(["email_log_purge", "advisory_requests_purge", "web_leads_purge", "team_invitations_expire_due"]);
  });
});

describe("F3/F4: el secreto se recorta y no admite espacios internos", () => {
  it("recorta espacios y saltos de línea de los extremos (el salto al pegar en el panel)", () => {
    expect(normalizeCronSecret(`${SECRET}\n`)).toBe(SECRET);
    expect(normalizeCronSecret(`  ${SECRET} \r\n`)).toBe(SECRET);
    expect(cronAuthorised(`Bearer ${SECRET}`, `${SECRET}\n`)).toBe(true);
  });
  it("rechaza espacios, tabuladores o saltos DENTRO del secreto, aunque llegue idéntico", () => {
    for (const bad of [`${SECRET.slice(0, 12)} ${SECRET.slice(12)}`, `${SECRET.slice(0, 12)}\t${SECRET.slice(12)}`, `${SECRET.slice(0, 12)}\n${SECRET.slice(12)}`]) {
      expect(normalizeCronSecret(bad)).toBeNull();
      expect(cronAuthorised(`Bearer ${bad}`, bad)).toBe(false);
      expect(cronAuthorised(`Bearer ${bad.replace(/\s/g, "")}`, bad)).toBe(false);
    }
  });
  it("el mínimo de 24 se mide tras recortar", () => {
    expect(normalizeCronSecret(`${"x".repeat(23)}   `)).toBeNull();
    expect(normalizeCronSecret(`${"x".repeat(24)}\n`)).toBe("x".repeat(24));
  });
  it("cronSecretConfigured es un booleano: válido o no, nunca el valor", () => {
    expect(cronSecretConfigured(SECRET)).toBe(true);
    expect(cronSecretConfigured(undefined)).toBe(false);
    expect(cronSecretConfigured("corto")).toBe(false);
    expect(cronSecretConfigured(`${SECRET} ${SECRET}`)).toBe(false);
  });
  it("la ruta autoriza con el secreto configurado con salto de línea final y no con espacios internos", async () => {
    holder.db = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null } }).db;
    vi.stubEnv("CRON_SECRET", `${SECRET}\n`);
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    const spaced = `${SECRET.slice(0, 12)} ${SECRET.slice(12)}`;
    vi.stubEnv("CRON_SECRET", spaced);
    expect((await post(`Bearer ${spaced}`)).status).toBe(401);
  });
});

describe("F1: concesión, un solo run a la vez", () => {
  it("reserva la concesión antes de los trabajos y la libera después, con el nombre y un TTL acotado", async () => {
    const f = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null } });
    holder.db = f.db;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    expect(f.all).toEqual(["cron_lease_acquire", "email_log_purge", "advisory_requests_purge", "cron_lease_release"]);
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const acq = f.log[0]!.args as { p_name: string; p_ttl_seconds: number; p_holder: string };
    const rel = f.log[3]!.args as { p_name: string; p_holder: string };
    expect(acq).toEqual({ p_name: "housekeeping", p_ttl_seconds: LEASE_TTL_SECONDS, p_holder: expect.stringMatching(UUID) });
    expect(rel).toEqual({ p_name: "housekeeping", p_holder: acq.p_holder }); // libera con el mismo titular con el que reservó
  });
  it("cada ejecución usa un titular distinto", async () => {
    const holders: string[] = [];
    for (let i = 0; i < 3; i++) {
      const f = fakeDb({ email_log_purge: { data: 0, error: null }, advisory_requests_purge: { data: 0, error: null } });
      holder.db = f.db;
      await post(`Bearer ${SECRET}`);
      holders.push((f.log[0]!.args as { p_holder: string }).p_holder);
    }
    expect(new Set(holders).size).toBe(3);
  });
  it("las dos llamadas de la concesión llevan una señal con tope (AbortSignal.timeout(LEASE_RPC_TIMEOUT_MS)) y no la de un trabajo", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const f = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null } });
    holder.db = f.db;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    expect(LEASE_RPC_TIMEOUT_MS).toBe(10_000);
    expect(timeout.mock.calls.filter(([ms]) => ms === LEASE_RPC_TIMEOUT_MS)).toHaveLength(2);
    for (const i of [0, 3]) expect(f.log[i]!.signal).toBeInstanceOf(AbortSignal);
    expect(timeout.mock.results.map((r) => r.value)).toEqual(expect.arrayContaining([f.log[0]!.signal, f.log[3]!.signal]));
  });
  it("una reserva que se aborta por tiempo falla cerrado: 500 cerrado, sin ejecutar trabajos ni liberar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({});
    const abortError = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
    const rpc = (fn: string, args?: unknown) => {
      f.all.push(fn);
      f.log.push({ fn, args, signal: undefined });
      const builder = {
        abortSignal: () => builder,
        then: (_ok: unknown, ko?: (e: unknown) => unknown) => Promise.reject(abortError).then(undefined, ko),
      };
      return builder;
    };
    holder.db = { rpc };
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(f.all).toEqual(["cron_lease_acquire"]);
  });
  it("si la liberación devuelve false (concesión perdida), lo anota con una línea fija y la respuesta no cambia", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null }, cron_lease_release: { data: false, error: null } }).db;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    expect(err.mock.calls).toEqual([["[cron] housekeeping lease lost"]]);
  });
  it("si la liberación devuelve true, no se anota nada", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 1, error: null }, cron_lease_release: { data: true, error: null } }).db;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    expect(err).not.toHaveBeenCalled();
  });
  it("la etiqueta del fallo de la reserva distingue sqlstate, db_error y bad_result, sin texto libre", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const cases: [RpcOutcome, string][] = [
      [{ data: null, error: { code: "42501", message: "permission denied for maria@example.com" } }, "sqlstate=42501"],
      [{ data: null, error: { code: "juan@example.com", message: "x" } }, "db_error"],
      [{ data: null, error: { message: "sin código" } }, "db_error"],
      [{ data: "true", error: null }, "bad_result"],
      [{ data: null, error: null }, "bad_result"],
    ];
    for (const [out, label] of cases) {
      err.mockClear();
      holder.db = fakeDb({ cron_lease_acquire: out }).db;
      expect((await post(`Bearer ${SECRET}`)).status).toBe(500);
      expect(err.mock.calls, label).toEqual([["[cron] housekeeping lease", label]]);
    }
  });
  it("un createServiceClient que lanza (URL de Supabase mal escrita) da el 500 cerrado de la ruta, con cabeceras, sin texto libre en el registro", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    holder.throws = Object.assign(new Error("Invalid URL maria@example.com"), { name: "TypeError" });
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "Error interno" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(err.mock.calls).toEqual([["[cron] housekeeping", "TypeError"]]);
    // Un nombre de error que no es un identificador no se registra.
    err.mockClear();
    holder.throws = Object.assign(new Error("x"), { name: "juan@example.com" });
    expect((await post(`Bearer ${SECRET}`)).status).toBe(500);
    expect(err.mock.calls).toEqual([["[cron] housekeeping", "error"]]);
    expect(JSON.stringify(err.mock.calls)).not.toContain("maria@example.com");
  });
  it("la concesión cubre el peor caso: topes de todos los trabajos + 2 llamadas de la concesión + 60 s <= TTL", async () => {
    const worst = (await realRegistry()).reduce((n, j) => n + (j.timeoutMs ?? DEFAULT_JOB_TIMEOUT_MS), 0) + 2 * LEASE_RPC_TIMEOUT_MS + 60_000;
    expect(worst).toBeLessThanOrEqual(LEASE_TTL_SECONDS * 1000);
    expect(LEASE_NAME).toBe("housekeeping");
  });
  it("con la concesión ocupada responde 409 busy sin ejecutar ni liberar nada (no es de esta ejecución)", async () => {
    const f = fakeDb({ cron_lease_acquire: { data: false, error: null } });
    holder.db = f.db;
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: "busy" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(f.all).toEqual(["cron_lease_acquire"]);
  });
  it("si la reserva falla o devuelve algo raro, 500 sin ejecutar nada (falla cerrado) y sin texto libre en el registro", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const out of [
      { data: null, error: { code: "42501", message: "permission denied for maria@example.com" } },
      { data: "true", error: null },
      { data: null, error: null },
    ]) {
      const f = fakeDb({ cron_lease_acquire: out });
      holder.db = f.db;
      const res = await post(`Bearer ${SECRET}`);
      expect(res.status).toBe(500);
      expect(f.all).toEqual(["cron_lease_acquire"]);
    }
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("maria@example.com");
  });
  it("libera la concesión aunque los trabajos fallen, y un fallo al liberar no cambia la respuesta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeDb({ email_log_purge: { data: null, error: { code: "42501" } }, advisory_requests_purge: { data: 2, error: null }, cron_lease_release: { data: null, error: { code: "XX000", message: "boom" } } });
    holder.db = f.db;
    const res = await post(`Bearer ${SECRET}`);
    expect(res.status).toBe(500);
    expect(f.all.at(-1)).toBe("cron_lease_release");
  });
  it("una segunda llamada solapada recibe 409 y la primera sigue; al terminar, la concesión vuelve a estar libre", async () => {
    // Doble con estado: la concesión es un booleano compartido, como la fila de app_private.cron_runs.
    let held = false;
    let releaseFirst!: () => void;
    const gate = new Promise<void>((r) => (releaseFirst = r));
    const mk = (fn: string) => {
      const builder = {
        abortSignal: () => builder,
        then: (ok: (v: RpcOutcome) => unknown, ko?: (e: unknown) => unknown) => {
          const run = async (): Promise<RpcOutcome> => {
            if (fn === "cron_lease_acquire") {
              if (held) return { data: false, error: null };
              held = true;
              return { data: true, error: null };
            }
            if (fn === "cron_lease_release") {
              held = false;
              return { data: null, error: null };
            }
            if (fn === "email_log_purge") await gate; // el primero se queda aquí
            return { data: 0, error: null };
          };
          return run().then(ok, ko);
        },
      };
      return builder;
    };
    holder.db = { rpc: mk };
    const first = post(`Bearer ${SECRET}`);
    await new Promise((r) => setTimeout(r, 10));
    expect((await post(`Bearer ${SECRET}`)).status).toBe(409);
    releaseFirst();
    expect((await first).status).toBe(200);
    expect(held).toBe(false);
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
  });
  it("sin cliente de servicio no hay concesión que reservar y los trabajos informan not_configured", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    holder.db = null;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(500);
  });
});

describe("F1: señal de aborto", () => {
  const ctx: CronRunContext = { db: null, now: () => 0 };
  it("el contexto de cada trabajo lleva una señal que se aborta al agotar el tope, y la siguiente tarea recibe una nueva", async () => {
    const seen: AbortSignal[] = [];
    const jobs: CronJob[] = [
      { name: "hung", timeoutMs: 20, run: (c) => { seen.push(c.signal); return new Promise(() => {}); } },
      { name: "next", run: async (c) => { seen.push(c.signal); return { count: 1 }; } },
    ];
    const r = await runHousekeeping(jobs, ctx, () => {});
    expect(r.jobs.map((j) => j.error)).toEqual(["timeout", undefined]);
    expect(seen[0]!.aborted).toBe(true);
    expect(seen[1]!.aborted).toBe(false);
  });
  it("un trabajo que acaba a tiempo no se aborta", async () => {
    let signal!: AbortSignal;
    await runHousekeeping([{ name: "quick", run: async (c) => { signal = c.signal; return {}; } }], ctx, () => {});
    expect(signal.aborted).toBe(false);
  });
  it("las purgas pasan una señal distinta a cada llamada al cliente de Supabase (.abortSignal)", async () => {
    const f = fakeDb({ email_log_purge: { data: 1, error: null }, advisory_requests_purge: { data: 2, error: null } });
    holder.db = f.db;
    expect((await post(`Bearer ${SECRET}`)).status).toBe(200);
    expect(f.signals).toHaveLength(2);
    for (const s of f.signals) expect(s).toBeInstanceOf(AbortSignal);
    expect(f.signals[0]).not.toBe(f.signals[1]);
  });
  it("una purga colgada: al agotar el tope del trabajo, la señal que recibió el cliente se aborta y el siguiente trabajo se ejecuta", async () => {
    const seen: AbortSignal[] = [];
    const db = {
      rpc: (fn: string, _args?: unknown, signal?: AbortSignal) => {
        if (signal) seen.push(signal);
        if (fn === "email_log_purge") return new Promise<never>((_, ko) => signal?.addEventListener("abort", () => ko(new Error("aborted"))));
        return Promise.resolve({ data: 3, error: null });
      },
    };
    const jobs = HOUSEKEEPING_JOBS.map((j) => ({ ...j, timeoutMs: 20 }));
    const r = await runHousekeeping(jobs, { db, now: Date.now }, () => {});
    expect(r.jobs.map((j) => [j.job, j.status, j.error ?? null])).toEqual([["email_log_purge", "error", "timeout"], ["advisory_requests_purge", "ok", null], ["deadline_reminders", "ok", null]]);
    expect(seen[0]!.aborted).toBe(true); // la señal de la purga colgada se abortó con el tope
    expect(seen[1]!.aborted).toBe(false);
  });
});

describe("F2: detalle de error de forma cerrada", () => {
  it("CronJobError solo conserva un sqlstate válido; el texto libre se descarta", () => {
    expect(new CronJobError("db_error", { sqlstate: "42501" }).detail).toEqual({ sqlstate: "42501" });
    expect(new CronJobError("db_error", { sqlstate: "PGRST202" }).detail).toEqual({ sqlstate: "PGRST202" });
    for (const bad of ["juan@example.com", "permission denied", "", "x".repeat(17), "42 501", "a\nb"]) {
      expect(new CronJobError("db_error", { sqlstate: bad }).detail).toBeUndefined();
    }
    // Una cadena libre (la forma antigua) o un objeto con otras claves tampoco pasa.
    expect(new CronJobError("db_error", "sqlstate=XX000" as never).detail).toBeUndefined();
    expect(new CronJobError("db_error", { sqlstate: "XX000", extra: "juan@example.com" } as never).detail).toEqual({ sqlstate: "XX000" });
    expect(new CronJobError("timeout").detail).toBeUndefined();
  });
  it("el ejecutor nunca registra texto libre de un detalle, ni del nombre de un error ajeno", async () => {
    const lines: string[] = [];
    const evil = new Error("detalle");
    evil.name = "juan@example.com";
    await runHousekeeping(
      [
        { name: "a", run: async () => { throw new CronJobError("db_error", { sqlstate: "maria@example.com" }); } },
        { name: "b", run: async () => { throw new CronJobError("db_error", "otra cosa libre" as never); } },
        { name: "c", run: async () => { throw evil; } },
        { name: "d", run: async () => { throw new CronJobError("db_error", { sqlstate: "42501" }); } },
      ],
      { db: null, now: () => 0 },
      (l) => lines.push(l),
    );
    const text = lines.join("\n");
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("libre");
    expect(lines[0]).toBe("[cron] a failed code=db_error");
    expect(lines[3]).toBe("[cron] d failed code=db_error sqlstate=42501");
    expect(lines[2]).toBe("[cron] c failed code=unexpected type=object");
  });
});
