/**
 * Contraseña de emergencia del segundo factor de /admin (D-085): el módulo puro (configuración, comparación, cookie firmada) y la
 * acción de servidor que la valida. Portado de las pruebas de Asesoría Fiscal Digital y adaptado a ECC (D-071: factor vinculado;
 * la sesión de Supabase simulada es la del arnés de la guarda).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_COOKIE, BACKUP_COOKIE_MAX_S, BACKUP_COOKIE_TTL_S, backupPasswordConfigured, checkBackupPassword, signBackupCookie, verifyBackupCookie, type BackupEnv } from "@/server/admin/backup";
import { BOUND_FACTOR, DENIED, harness, type Harness, type Scenario } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

const PASSWORD = "contraseña-de-emergencia-larga";
const env: BackupEnv = { ADMIN_BACKUP_PASSWORD: PASSWORD, ADMIN_BACKUP_HMAC_KEY: "k".repeat(40) };
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const NOW = 1_800_000_000;
const S1 = "s-1";

describe("configuración de la contraseña de emergencia", () => {
  it("sin variable, o con menos de 16 caracteres, la opción no existe", () => {
    expect(backupPasswordConfigured({ ADMIN_BACKUP_HMAC_KEY: env.ADMIN_BACKUP_HMAC_KEY })).toBe(false);
    expect(backupPasswordConfigured({ ...env, ADMIN_BACKUP_PASSWORD: "corta-15-chars!" })).toBe(false);
    expect(backupPasswordConfigured({ ...env, ADMIN_BACKUP_PASSWORD: "" })).toBe(false);
    expect(backupPasswordConfigured({ ...env, ADMIN_BACKUP_PASSWORD: "a".repeat(16) })).toBe(true);
  });
  it("sin material para la clave HMAC tampoco; se admite derivarla de la clave de servicio", () => {
    expect(backupPasswordConfigured({ ADMIN_BACKUP_PASSWORD: PASSWORD })).toBe(false);
    expect(backupPasswordConfigured({ ADMIN_BACKUP_PASSWORD: PASSWORD, ADMIN_BACKUP_HMAC_KEY: "corta" })).toBe(false);
    expect(backupPasswordConfigured({ ADMIN_BACKUP_PASSWORD: PASSWORD, SUPABASE_SERVICE_ROLE_KEY: "s".repeat(40) })).toBe(true);
    expect(backupPasswordConfigured({ ADMIN_BACKUP_PASSWORD: PASSWORD, SUPABASE_SERVICE_ROLE_KEY: "s".repeat(19) })).toBe(false);
  });
  it("la cookie lleva un nombre propio de ECC", () => {
    expect(BACKUP_COOKIE).toBe("ecc_admin_bk");
  });
});

describe("checkBackupPassword", () => {
  it("acepta la contraseña exacta y rechaza todo lo demás", () => {
    expect(checkBackupPassword(PASSWORD, env)).toBe(true);
    for (const bad of [PASSWORD + " ", " " + PASSWORD, PASSWORD.toUpperCase(), PASSWORD.slice(0, -1), "", "x".repeat(600), null, undefined, 42, ["a"]]) expect(checkBackupPassword(bad, env), String(bad)).toBe(false);
  });
  it("sin configurar nunca acepta (ni siquiera una cadena vacía o la propia variable ausente)", () => {
    expect(checkBackupPassword(PASSWORD, {})).toBe(false);
    expect(checkBackupPassword("", {})).toBe(false);
    expect(checkBackupPassword("undefined", {})).toBe(false);
  });
});

describe("cookie firmada", () => {
  it("emite y verifica para el mismo usuario", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(c).toMatch(/^v2\.[0-9a-f-]{36}\.s-1\.\d+\.[A-Za-z0-9_-]+$/);
    expect(verifyBackupCookie(c, U1, S1, env, NOW + 10)).toBe(true);
    expect(verifyBackupCookie(c, U1.toUpperCase(), S1, env, NOW + 10)).toBe(true); // el id se compara sin distinguir mayúsculas
  });
  it("nunca contiene la contraseña", () => {
    expect(signBackupCookie(U1, S1, env, NOW)).not.toContain(PASSWORD);
  });
  it("otro user_id: no vale (ni cambiando el del texto: la firma lo liga)", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(verifyBackupCookie(c, U2, S1, env, NOW + 10)).toBe(false);
    expect(verifyBackupCookie(c.replace(U1, U2), U2, S1, env, NOW + 10)).toBe(false);
  });
  it("caduca (4 h por defecto) y no se acepta una caducidad exagerada", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(verifyBackupCookie(c, U1, S1, env, NOW + 4 * 3600 - 1)).toBe(true);
    expect(verifyBackupCookie(c, U1, S1, env, NOW + 4 * 3600 + 1)).toBe(false);
    // Emitida con TTL enorme: se recorta a ≤ 12 h.
    const long = signBackupCookie(U1, S1, env, NOW, 10 * 365 * 86400)!;
    expect(Number(long.split(".")[3]) - NOW).toBe(BACKUP_COOKIE_MAX_S);
    // Una cookie firmada válida pero con caducidad > 12 h por delante del reloj tampoco se acepta.
    expect(verifyBackupCookie(long, U1, S1, env, NOW - 3600)).toBe(false);
  });
  it("manipulación: firma alterada, caducidad alterada, formatos raros", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(c).toMatch(/^v2\.[0-9a-f-]{36}\.s-1\.\d+\.[A-Za-z0-9_-]+$/);
    const [v, uid, sid, exp, sig] = c.split(".");
    expect(verifyBackupCookie([v, uid, sid, String(Number(exp) + 3600), sig].join("."), U1, S1, env, NOW)).toBe(false);
    expect(verifyBackupCookie([v, uid, sid, exp, sig.slice(0, -2) + "AA"].join("."), U1, S1, env, NOW)).toBe(false);
    for (const bad of ["", "v2", "v1." + [uid, exp, sig].join("."), "v3." + [uid, sid, exp, sig].join("."), `${c}.extra`, "v2...1.x", "undefined", `v2.${uid}.${sid}.-5.${sig}`, `v2.${uid}.${sid}.1e9.${sig}`]) expect(verifyBackupCookie(bad, U1, S1, env, NOW), bad).toBe(false);
    expect(verifyBackupCookie(undefined, U1, S1, env, NOW)).toBe(false);
    expect(verifyBackupCookie(null, U1, S1, env, NOW)).toBe(false);
  });
  it("ligada a la sesión de Supabase: otra sesión de la misma persona, sin id de sesión o con uno cambiado a mano no valen", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(verifyBackupCookie(c, U1, S1, env, NOW + 10)).toBe(true);
    expect(verifyBackupCookie(c, U1, "s-2", env, NOW + 10)).toBe(false); // otro inicio de sesión de la misma persona
    expect(verifyBackupCookie(c, U1, null, env, NOW + 10)).toBe(false);
    expect(verifyBackupCookie(c, U1, undefined, env, NOW + 10)).toBe(false);
    expect(verifyBackupCookie(c, U1, "", env, NOW + 10)).toBe(false);
    expect(verifyBackupCookie(c.replace(".s-1.", ".s-2."), U1, "s-2", env, NOW + 10)).toBe(false); // la firma lo liga
    expect(signBackupCookie(U1, null, env, NOW)).toBeNull();
    expect(signBackupCookie(U1, "", env, NOW)).toBeNull();
    expect(signBackupCookie(U1, "con.punto", env, NOW)).toBeNull();
    expect(signBackupCookie(U1, "x".repeat(65), env, NOW)).toBeNull();
  });
  it("cambiar la contraseña o la clave invalida las cookies emitidas", () => {
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(verifyBackupCookie(c, U1, S1, { ...env, ADMIN_BACKUP_PASSWORD: PASSWORD + "2" }, NOW)).toBe(false);
    expect(verifyBackupCookie(c, U1, S1, { ...env, ADMIN_BACKUP_HMAC_KEY: "z".repeat(40) }, NOW)).toBe(false);
  });
  it("una cookie firmada con la clave derivada de la clave de servicio no vale con la clave propia, y al revés", () => {
    const derived: BackupEnv = { ADMIN_BACKUP_PASSWORD: PASSWORD, SUPABASE_SERVICE_ROLE_KEY: "s".repeat(40) };
    const c = signBackupCookie(U1, S1, derived, NOW)!;
    expect(verifyBackupCookie(c, U1, S1, derived, NOW)).toBe(true);
    expect(verifyBackupCookie(c, U1, S1, env, NOW)).toBe(false);
    expect(verifyBackupCookie(signBackupCookie(U1, S1, env, NOW), U1, S1, derived, NOW)).toBe(false);
  });
  it("sin la opción configurada no se emite ni se acepta nada", () => {
    expect(signBackupCookie(U1, S1, {}, NOW)).toBeNull();
    expect(signBackupCookie("no-uuid", S1, env, NOW)).toBeNull();
    const c = signBackupCookie(U1, S1, env, NOW)!;
    expect(verifyBackupCookie(c, U1, S1, {}, NOW)).toBe(false);
  });
});

/** La acción de servidor: origen, quién puede usarla, bloqueo, auditoría y cookie. */
describe("submitBackupPassword", () => {
  const set = vi.fn();
  const redirect = vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  });
  let headerMap: Record<string, string>;
  let h: Harness;
  let reserveResult: { data: unknown; error: { message: string } | null };
  let recordError: { message: string } | null;

  /** Administrador al que solo le falta el segundo factor: con su TOTP vinculado pero en aal1. */
  const PENDING: Scenario = { name: "admin aal1", staff: { role: "admin", active: true, totp_factor_id: BOUND_FACTOR }, aal: "aal1", totpAgeS: null };
  /** El propietario hoy: administrador sin ningún factor TOTP (todavía sin vincular). */
  const NO_TOTP: Scenario = { name: "admin sin TOTP", staff: { role: "admin", active: true, totp_factor_id: null }, aal: "aal1", totpAgeS: null, factorIds: null };

  const setup = (s: Scenario) => {
    h = harness(s);
    h.db.on("admin_backup_reserve", () => {
      if (reserveResult.error) throw new Error(reserveResult.error.message);
      return reserveResult.data;
    });
    h.db.on("admin_backup_record", () => {
      if (recordError) throw new Error(recordError.message);
      return null;
    });
  };

  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    set.mockReset();
    redirect.mockClear();
    headerMap = { origin: "https://app.test", host: "app.test" };
    reserveResult = { data: true, error: null };
    recordError = null;
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD);
    vi.stubEnv("ADMIN_BACKUP_HMAC_KEY", env.ADMIN_BACKUP_HMAC_KEY!);
    vi.stubEnv("ADMIN_EMAILS", "");
    vi.doMock("next/headers", () => ({ headers: async () => ({ get: (k: string) => headerMap[k] ?? null }), cookies: async () => ({ set }) }));
    vi.doMock("next/navigation", () => ({ redirect }));
    vi.doMock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
    setup(PENDING);
  });

  const form = (pw: string) => {
    const f = new FormData();
    f.set("password", pw);
    return f;
  };
  async function submit(pw: string) {
    const { submitBackupPassword } = await import("@/app/(plataforma)/(acceso)/acceso/mfa/backup-actions");
    return submitBackupPassword({}, form(pw));
  }
  const rpcs = () => h.db.calls.map((c) => c.rpc);
  const records = () => h.db.calls.filter((c) => c.rpc === "admin_backup_record").map((c) => c.args.p_outcome);
  const USER = "00000000-0000-4000-8000-0000000000aa";

  it("acierto: audita (ok), fija la cookie httpOnly/Secure/Strict en /admin, ligada a la sesión, y redirige", async () => {
    await expect(submit(PASSWORD)).rejects.toThrow("NEXT_REDIRECT:/admin/");
    expect(rpcs()).toEqual(["admin_backup_reserve", "admin_backup_record"]);
    expect(h.db.calls.map((c) => c.args)).toEqual([{ p_user: USER }, { p_user: USER, p_outcome: "ok" }]);
    const [name, value, opts] = set.mock.calls[0];
    expect(name).toBe(BACKUP_COOKIE);
    expect(opts).toMatchObject({ httpOnly: true, secure: true, sameSite: "strict", path: "/admin", maxAge: BACKUP_COOKIE_TTL_S });
    expect(opts.maxAge).toBeLessThanOrEqual(12 * 3600);
    expect(verifyBackupCookie(value, USER, "s1", env, Math.floor(Date.now() / 1000))).toBe(true);
    expect(verifyBackupCookie(value, U2, "s1", env, Math.floor(Date.now() / 1000))).toBe(false);
    expect(value).not.toContain(PASSWORD);
  });

  it("el propietario sin TOTP vinculado también puede usarla (D-085): la opción no depende de ningún factor de la cuenta", async () => {
    setup(NO_TOTP);
    await expect(submit(PASSWORD)).rejects.toThrow("NEXT_REDIRECT:/admin/");
    expect(records()).toEqual(["ok"]);
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("fallo: audita (fail), no pone cookie y responde con el error genérico", async () => {
    expect(await submit("mala")).toEqual({ error: "generic" });
    expect(records()).toEqual(["fail"]);
    expect(set).not.toHaveBeenCalled();
    expect(rpcs()).toEqual(["admin_backup_reserve", "admin_backup_record"]);
  });

  it("bloqueado (5 fallos/15 min): ni siquiera compara la contraseña correcta, y lo audita", async () => {
    reserveResult = { data: false, error: null };
    expect(await submit(PASSWORD)).toEqual({ error: "locked" });
    expect(records()).toEqual(["locked"]);
    expect(set).not.toHaveBeenCalled();
  });

  it("bloqueado y el registro falla: sigue sin conceder nada y no lanza", async () => {
    reserveResult = { data: false, error: null };
    recordError = { message: "x" };
    expect(await submit(PASSWORD)).toEqual({ error: "locked" });
    expect(set).not.toHaveBeenCalled();
  });

  it("falla cerrado si la base no responde al reservar", async () => {
    reserveResult = { data: null, error: { message: "x" } };
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    expect(set).not.toHaveBeenCalled();
    expect(records()).toEqual([]);
  });

  it("si el registro del acierto falla, no se concede la cookie", async () => {
    recordError = { message: "audit" };
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    expect(set).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("quien no es administrador al que solo le falta el segundo factor no llega ni a reservar un intento", async () => {
    const pending = new Set(["administrador con un segundo factor TOTP inscrito después del rol", "administrador cuyo único factor no es el vinculado", "administrador con la fila de staff sin factor vinculado", "administrador sin ningún factor", "administrador con sesión aal1 (sin segundo factor)", "administrador aal2 con el TOTP de hace 13 horas", "administrador aal2 sin marca de tiempo del TOTP"]);
    for (const s of DENIED) {
      vi.resetModules();
      set.mockReset();
      setup(s);
      if (pending.has(s.name)) {
        await expect(submit(PASSWORD), s.name).rejects.toThrow("NEXT_REDIRECT:/admin/");
        expect(records(), s.name).toEqual(["ok"]);
      } else {
        expect(await submit(PASSWORD), s.name).toEqual({ error: "generic" });
        expect(h.serviceTouched(), `${s.name}: no debe tocar el cliente de servicio`).toBe(false);
        expect(set, s.name).not.toHaveBeenCalled();
      }
    }
  });

  it("con ADMIN_EMAILS que no incluye al administrador: nada", async () => {
    vi.stubEnv("ADMIN_EMAILS", "otro@example.test");
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    expect(h.serviceTouched()).toBe(false);
  });

  it("la contraseña se valida ANTES de reservar un intento: vacía, ausente, de otro tipo o enorme no gastan ninguno", async () => {
    const { submitBackupPassword } = await import("@/app/(plataforma)/(acceso)/acceso/mfa/backup-actions");
    const empty = new FormData();
    expect(await submitBackupPassword({}, empty)).toEqual({ error: "generic" });
    expect(await submitBackupPassword({}, form(""))).toEqual({ error: "generic" });
    expect(await submitBackupPassword({}, form("x".repeat(513)))).toEqual({ error: "generic" });
    const file = new FormData();
    file.set("password", new Blob(["a"]), "a.txt");
    expect(await submitBackupPassword({}, file)).toEqual({ error: "generic" });
    expect(h.db.calls).toEqual([]);
    expect(set).not.toHaveBeenCalled();
  });

  it("la cookie queda ligada al session_id verificado de la sesión (no vale en otra sesión de la misma persona)", async () => {
    await expect(submit(PASSWORD)).rejects.toThrow("NEXT_REDIRECT:/admin/");
    const value = set.mock.calls[0][1];
    expect(value.split(".")[2]).toBe("s1");
    expect(verifyBackupCookie(value, USER, "otra-sesion", env, Math.floor(Date.now() / 1000))).toBe(false);
  });

  it("origen distinto o ausente: rechazado antes de tocar nada", async () => {
    headerMap = { origin: "https://evil.example", host: "app.test" };
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    headerMap = { host: "app.test" };
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    expect(h.serviceTouched()).toBe(false);
    // X-Forwarded-Host manda sobre Host (regla de Next): mismo origen con el reenviado.
    headerMap = { origin: "https://ecc.test", host: "interno", "x-forwarded-host": "ecc.test" };
    await expect(submit(PASSWORD)).rejects.toThrow("NEXT_REDIRECT:/admin/");
  });

  it("opción no configurada: rechazada sin tocar nada", async () => {
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "corta");
    expect(await submit("corta")).toEqual({ error: "generic" });
    expect(h.serviceTouched()).toBe(false);
  });

  it("sin cliente de servicio: falla cerrado", async () => {
    vi.doMock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => null }));
    expect(await submit(PASSWORD)).toEqual({ error: "generic" });
    expect(set).not.toHaveBeenCalled();
  });

  it("nunca usa un id del formulario: el usuario sale de la sesión", async () => {
    const f = form(PASSWORD);
    f.set("user_id", U2);
    f.set("p_user", U2);
    const { submitBackupPassword } = await import("@/app/(plataforma)/(acceso)/acceso/mfa/backup-actions");
    await expect(submitBackupPassword({}, f)).rejects.toThrow("NEXT_REDIRECT");
    expect(h.db.calls.every((c) => c.args.p_user === USER)).toBe(true);
  });
});
