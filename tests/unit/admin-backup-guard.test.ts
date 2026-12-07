/**
 * Contraseña de emergencia (D-085) en la guarda de /admin y en la pantalla /acceso/mfa/, con la sesión de Supabase simulada del arnés:
 *  - un administrador al que solo le falta el segundo factor entra en /admin con la cookie firmada de su sesión (con o sin TOTP
 *    vinculado: con la cookie válida se relaja la exclusividad de D-071), y sin ella sigue yendo al desafío;
 *  - la cookie NO abre nada a quien no es un administrador activo con correo confirmado y en la lista, ni sirve a otra persona, ni
 *    caducada, ni tras cambiar la contraseña, ni manipulada: en esos casos todo sigue como sin cookie (404 o desafío);
 *  - la pantalla ofrece la opción solo a un administrador pendiente y, para cualquier otra persona, es byte a byte la de siempre.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BACKUP_COOKIE, signBackupCookie, type BackupEnv } from "@/server/admin/backup";
import { BOUND_FACTOR, DENIED, harness, type Harness, type Scenario } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
let cookieValue: string | undefined;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "ecc.test", "accept-language": "es" }),
  cookies: async () => ({ get: (name: string) => (name === BACKUP_COOKIE && cookieValue !== undefined ? { name, value: cookieValue } : undefined), getAll: () => [], set: () => {} }),
}));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const USER = "00000000-0000-4000-8000-0000000000aa";
const OTHER = "00000000-0000-4000-8000-0000000000bb";
const PASSWORD = "contraseña-de-emergencia-larga";
const KEY = "k".repeat(40);
const benv: BackupEnv = { ADMIN_BACKUP_PASSWORD: PASSWORD, ADMIN_BACKUP_HMAC_KEY: KEY };
const nowS = () => Math.floor(Date.now() / 1000);
const sign = (user = USER, ttl?: number, at = nowS(), e: BackupEnv = benv, sid = "s1") => signBackupCookie(user, sid, e, at, ttl)!;

const admin = (over: Partial<Scenario> = {}): Scenario => ({ name: "admin", staff: { role: "admin", active: true, totp_factor_id: BOUND_FACTOR }, ...over });
const PENDING = admin({ name: "admin aal1", aal: "aal1", totpAgeS: null });
const NO_TOTP = admin({ name: "admin sin TOTP vinculado", aal: "aal1", totpAgeS: null, factorIds: null, staff: { role: "admin", active: true, totp_factor_id: null } });
const EXTRA_FACTOR = admin({ name: "factor de más", aal: "aal1", totpAgeS: null, factorIds: [BOUND_FACTOR, "f0000000-0000-4000-8000-0000000000e1"] });
const STALE_TOTP = admin({ name: "TOTP de hace 13 h", totpAgeS: 13 * 3600 });

const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const isNotFound = (d: string) => d.startsWith("NEXT_HTTP_ERROR_FALLBACK;404");
const redirectTarget = (d: string) => decodeURIComponent(d.split(";")[2] ?? "");

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
  cookieValue = undefined;
  vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD);
  vi.stubEnv("ADMIN_BACKUP_HMAC_KEY", KEY);
  vi.stubEnv("ADMIN_EMAILS", "");
});

async function guard(s: Scenario, cookie?: string) {
  h = harness(s);
  cookieValue = cookie;
  const { requireAdmin } = await import("@/server/admin/guard");
  return digestOf(requireAdmin());
}

describe("requireAdmin con la cookie de la contraseña de emergencia", () => {
  it("admin con aal1: sin cookie, al desafío; con la cookie de su sesión, entra y el cliente de servicio solo se crea entonces", async () => {
    expect(redirectTarget(await guard(PENDING))).toBe("/acceso/mfa/?next=/admin/");
    expect(h.serviceTouched()).toBe(false);
    expect(await guard(PENDING, sign())).toBe("ok");
  });

  it("D-071: el administrador sin TOTP vinculado (el caso del propietario) y el que tiene un factor de más también entran con la cookie; sin ella, el desafío (D-086)", async () => {
    for (const s of [NO_TOTP, EXTRA_FACTOR]) {
      expect(redirectTarget(await guard(s)), `${s.name} sin cookie`).toBe("/acceso/mfa/?next=/admin/");
      expect(await guard(s, sign()), `${s.name} con cookie`).toBe("ok");
    }
  });

  it("un TOTP caducado (aal2 de hace 13 h) también se sustituye con la cookie", async () => {
    expect(redirectTarget(await guard(STALE_TOTP))).toBe("/acceso/mfa/?next=/admin/");
    expect(await guard(STALE_TOTP, sign())).toBe("ok");
  });

  it("cookie de otra persona: no vale (sigue el desafío o la 404 de siempre)", async () => {
    expect(redirectTarget(await guard(PENDING, sign(OTHER)))).toBe("/acceso/mfa/?next=/admin/");
    expect(redirectTarget(await guard(NO_TOTP, sign(OTHER)))).toBe("/acceso/mfa/?next=/admin/");
  });

  it("cookie caducada, manipulada, con caducidad excesiva o de una contraseña anterior: no vale", async () => {
    const t = nowS();
    const valid = sign();
    const [v, uid, sid, exp, sig] = valid.split(".");
    const bad = [
      sign(USER, 4 * 3600, t - 5 * 3600), // caducó hace una hora
      sign(USER, undefined, nowS(), benv, "otra-sesion"), // otro inicio de sesión de la misma persona
      [v, uid, sid, String(Number(exp) + 60), sig].join("."), // caducidad alterada
      [v, uid, sid, exp, sig.slice(0, -2) + "AA"].join("."), // firma alterada
      sign(USER, 10 * 365 * 86400, t + 3 * 3600), // emitida para dentro de 3 h + 12 h: pasa del tope de 12 h por delante del reloj
      sign(USER, undefined, t, { ...benv, ADMIN_BACKUP_PASSWORD: "una-contraseña-anterior-distinta" }), // se cambió la contraseña
      sign(USER, undefined, t, { ...benv, ADMIN_BACKUP_HMAC_KEY: "z".repeat(40) }),
      "", "basura", valid + ".x",
    ];
    for (const c of bad) expect(redirectTarget(await guard(PENDING, c)), c).toBe("/acceso/mfa/?next=/admin/");
    expect(await guard(PENDING, valid)).toBe("ok");
  });

  it("tras cambiar ADMIN_BACKUP_PASSWORD las cookies emitidas dejan de valer; sin la opción configurada, tampoco", async () => {
    const c = sign();
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD + "-nueva");
    expect(redirectTarget(await guard(PENDING, c))).toBe("/acceso/mfa/?next=/admin/");
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "");
    expect(redirectTarget(await guard(PENDING, c))).toBe("/acceso/mfa/?next=/admin/");
  });

  it("no abre nada a quien no es administrador activo, confirmado y autorizado: 404 con cookie válida de su propio id", async () => {
    const stillNeedsMfa = new Set(["administrador con un segundo factor TOTP inscrito después del rol", "administrador cuyo único factor no es el vinculado", "administrador con la fila de staff sin factor vinculado", "administrador sin ningún factor", "administrador con sesión aal1 (sin segundo factor)", "administrador aal2 con el TOTP de hace 13 horas", "administrador aal2 sin marca de tiempo del TOTP"]);
    for (const s of DENIED) {
      const d = await guard(s, sign());
      if (stillNeedsMfa.has(s.name)) expect(d, s.name).toBe("ok"); // es administrador: la cookie sustituye el TOTP
      else {
        expect(isNotFound(d), `${s.name} → ${d}`).toBe(true);
        expect(h.serviceTouched(), `${s.name}: no debe tocar el cliente de servicio`).toBe(false);
      }
    }
  });

  it("cliente, soporte, profesional y administrador de baja con aal1: la cookie tampoco les sirve", async () => {
    for (const staff of [null, { role: "support", active: true, totp_factor_id: null }, { role: "professional", active: true, totp_factor_id: null }, { role: "admin", active: false, totp_factor_id: BOUND_FACTOR }]) {
      const d = await guard({ name: "x", staff, aal: "aal1", totpAgeS: null }, sign());
      expect(isNotFound(d), JSON.stringify(staff)).toBe(true);
      expect(h.serviceTouched()).toBe(false);
    }
  });

  it("ADMIN_EMAILS sigue mandando: con la lista sin su correo, 404 aunque la cookie sea válida", async () => {
    vi.stubEnv("ADMIN_EMAILS", "otro@example.test");
    expect(isNotFound(await guard(PENDING, sign()))).toBe(true);
    vi.stubEnv("ADMIN_EMAILS", "admin@example.test");
    expect(await guard(PENDING, sign())).toBe("ok");
  });
});

describe("/acceso/mfa/ y la contraseña de emergencia", () => {
  const page = async (s: Scenario, next = "/admin/", extra: Record<string, string> = {}) => {
    h = harness(s);
    const mfaPage = (await import("@/app/(plataforma)/(acceso)/acceso/mfa/page")).default;
    try {
      return { kind: "ok" as const, json: JSON.stringify(await mfaPage({ searchParams: Promise.resolve({ next, ...extra }) })) };
    } catch (e) {
      return { kind: "throw" as const, digest: String((e as { digest?: string }).digest ?? e) };
    }
  };

  it("a un administrador pendiente le ofrece el enlace (con TOTP) y, con ?backup=1, el formulario", async () => {
    const link = await page(PENDING);
    expect(link.kind).toBe("ok");
    expect(link.kind === "ok" && link.json).toContain("backup=1");
    expect(link.kind === "ok" && link.json).toContain("Usar la contraseña de emergencia");
    const form = await page(PENDING, "/admin/", { backup: "1" });
    expect(form.kind === "ok" && form.json).toContain("Contraseña de emergencia");
  });

  it("al administrador sin TOTP (el propietario hoy) le enseña la contraseña de emergencia en vez de mandarlo a la activación", async () => {
    const r = await page(NO_TOTP);
    expect(r.kind).toBe("ok");
    expect(r.kind === "ok" && r.json).toContain("Contraseña de emergencia");
    expect(r.kind === "ok" && r.json).toContain("/acceso/mfa/activar/?next=%2Fadmin%2F");
  });

  it("solo si el destino es /admin: hacia otra ruta, ni enlace ni formulario (sin TOTP, a la activación como siempre)", async () => {
    const a = await page(PENDING, "/app/");
    expect(a.kind === "ok" && a.json).not.toContain("backup");
    const b = await page(NO_TOTP, "/app/");
    expect(b.kind).toBe("throw");
    expect(b.kind === "throw" && redirectTarget(b.digest)).toContain("/acceso/mfa/activar/");
  });

  it("sin la opción configurada, la pantalla es la de siempre para todos y no se lee ni la fila de staff", async () => {
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "");
    for (const s of [PENDING, NO_TOTP]) {
      const r = await page(s, "/admin/", { backup: "1" });
      if (s === NO_TOTP) expect(r.kind === "throw" && redirectTarget(r.digest)).toContain("/acceso/mfa/activar/");
      else expect(r.kind === "ok" && r.json).not.toMatch(/backup|BackupPasswordForm|emergencia/i);
    }
  });

  it("para cualquier otra persona la pantalla es EXACTAMENTE la de antes de la opción (con la opción configurada o no)", async () => {
    const aal1 = { aal: "aal1", totpAgeS: null } as const;
    const row = (role: string, active = true) => ({ role, active, totp_factor_id: BOUND_FACTOR });
    const others: Scenario[] = [
      { name: "cliente", staff: null, ...aal1 },
      { name: "soporte", staff: row("support"), ...aal1 },
      { name: "profesional", staff: row("professional"), ...aal1 },
      { name: "administrador de baja", staff: row("admin", false), ...aal1 },
      { name: "administrador con correo sin confirmar", staff: row("admin"), emailConfirmed: false, ...aal1 },
    ];
    for (const s of others) {
      const withOption = await page(s, "/admin/", { backup: "1" });
      vi.stubEnv("ADMIN_BACKUP_PASSWORD", "");
      const without = await page(s, "/admin/", { backup: "1" });
      vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD);
      expect(withOption, s.name).toEqual(without);
      if (withOption.kind === "ok") expect(withOption.json, s.name).not.toMatch(/backup|BackupPasswordForm|emergencia/i);
    }
  });

  it("un administrador de ADMIN_EMAILS ajeno tampoco ve la opción", async () => {
    vi.stubEnv("ADMIN_EMAILS", "otro@example.test");
    const r = await page(PENDING, "/admin/", { backup: "1" });
    expect(r.kind === "ok" && r.json).not.toMatch(/backup|BackupPasswordForm|emergencia/i);
  });
});
