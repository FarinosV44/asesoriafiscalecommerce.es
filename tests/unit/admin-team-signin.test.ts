/**
 * Acceso del equipo en un solo paso (D-084): el flujo de decisión con dobles. Todo fallo deja la misma respuesta, cierra la
 * sesión local y no llama a ningún código si la persona no es administradora con su factor vinculado.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { teamSignInCopy } from "@/content/platform/team-signin-copy";
import { type AdminAccessFacts } from "@/server/admin/access";
import { TEAM_SIGNIN_MIN_FAIL_MS, teamSignInCore, type TeamSignInDeps } from "@/server/auth/team-signin";
import { scopePolicy } from "@/lib/leads/rate-limit";
import { allowTeamSignIn } from "@/server/auth/limiters";

const FACTOR = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const EMAIL = "owner@example.test";
const PASSWORD = "correct horse battery staple";
const CODE = "123456";
const GOOD = { email: EMAIL, password: PASSWORD, code: CODE };

const adminFacts = (o: Partial<AdminAccessFacts> = {}): AdminAccessFacts => ({
  user: { id: "u1", email: EMAIL, emailConfirmed: true },
  staff: { role: "admin", active: true, totpFactorId: FACTOR },
  aal: "aal1",
  totpFresh: false,
  verifiedTotpFactorIds: [FACTOR],
  allowEmails: null,
  requireMfa: true,
  ...o,
});

interface World {
  password?: "ok" | "bad";
  code?: "ok" | "bad";
  /** Hechos con la sesión aal1 (tras la contraseña). */
  aal1?: AdminAccessFacts | (() => never);
  /** Hechos tras el código (aal2 fresco). Por defecto, los de aal1 con aal2. */
  aal2?: AdminAccessFacts;
  allow?: (scope: "ip" | "noip" | "email", key: string) => boolean;
  ip?: string | null;
  signOutThrows?: boolean;
}

function setup(w: World = {}) {
  let clock = 1_000_000;
  let verified = false;
  const calls: string[] = [];
  const logs: { event: string; data: Record<string, string> }[] = [];
  const first = typeof w.aal1 === "function" ? w.aal1 : (w.aal1 ?? adminFacts());
  const signInWithPassword = vi.fn(async (_c: { email: string; password: string }) => {
    calls.push("signIn");
    return { error: w.password === "bad" ? { message: "Invalid login credentials" } : null };
  });
  const challengeAndVerify = vi.fn(async (p: { factorId: string; code: string }) => {
    calls.push(`challenge:${p.factorId}`);
    if (w.code === "bad") return { error: { message: "Invalid TOTP code entered" } };
    verified = true;
    return { error: null };
  });
  const signOut = vi.fn(async (_o: { scope: "local" }) => {
    calls.push("signOut");
    if (w.signOutThrows) throw new Error("network");
    return { error: null };
  });
  const deps: TeamSignInDeps = {
    auth: { signInWithPassword, signOut, mfa: { challengeAndVerify } },
    loadFacts: async () => {
      calls.push("facts");
      if (typeof first === "function") return first();
      if (verified) return w.aal2 ?? { ...first, aal: "aal2", totpFresh: true };
      return first;
    },
    allow: (scope, key) => (w.allow ? w.allow(scope, key) : true),
    ip: w.ip === undefined ? "203.0.113.7" : w.ip,
    now: () => clock,
    sleep: async (ms) => {
      calls.push(`sleep:${ms}`);
      clock += ms;
    },
    log: (event, data) => logs.push({ event, data }),
  };
  return { deps, calls, logs, signInWithPassword, challengeAndVerify, signOut };
}

/** Un fallo: misma respuesta, sesión local cerrada y espera hasta el mínimo. */
function expectGenericDenial(r: { ok: boolean }, s: ReturnType<typeof setup>) {
  expect(r).toEqual({ ok: false });
  expect(s.signOut).toHaveBeenCalledTimes(1);
  expect(s.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(s.calls.at(-1)).toMatch(/^sleep:/);
  expect(s.calls.filter((c) => c.startsWith("sleep:")).reduce((n, c) => n + Number(c.slice(6)), 0)).toBe(TEAM_SIGNIN_MIN_FAIL_MS);
}

describe("teamSignInCore: acceso del equipo en un paso", () => {
  it("administrador con contraseña y código válidos: entra y no cierra la sesión", async () => {
    const s = setup();
    const r = await teamSignInCore(s.deps, GOOD);
    expect(r).toEqual({ ok: true });
    expect(s.signOut).not.toHaveBeenCalled();
    // El desafío usa el factor vinculado en staff.totp_factor_id, con el código normalizado.
    expect(s.challengeAndVerify).toHaveBeenCalledWith({ factorId: FACTOR, code: CODE });
    expect(s.calls).toEqual(["signIn", "facts", `challenge:${FACTOR}`, "facts"]);
  });

  it("el código con espacios o guion («123 456») se normaliza", async () => {
    const s = setup();
    expect(await teamSignInCore(s.deps, { ...GOOD, code: "123 456" })).toEqual({ ok: true });
    expect(s.challengeAndVerify).toHaveBeenCalledWith({ factorId: FACTOR, code: "123456" });
  });

  it("contraseña incorrecta: error genérico, sesión cerrada y ningún código probado", async () => {
    const s = setup({ password: "bad" });
    const r = await teamSignInCore(s.deps, GOOD);
    expectGenericDenial(r, s);
    expect(s.challengeAndVerify).not.toHaveBeenCalled();
    expect(s.logs).toEqual([{ event: "team_signin_denied", data: { step: "credentials" } }]);
  });

  it("código incorrecto: error genérico y sesión cerrada (no queda una sesión aal1)", async () => {
    const s = setup({ code: "bad" });
    const r = await teamSignInCore(s.deps, GOOD);
    expectGenericDenial(r, s);
    expect(s.challengeAndVerify).toHaveBeenCalledTimes(1);
    expect(s.logs[0]?.data.step).toBe("code");
  });

  it("contraseña buena y código malo, o decisión final negativa: el registro lleva el id de usuario (rastreable), sin correo ni código", async () => {
    const wrongCode = setup({ code: "bad" });
    await teamSignInCore(wrongCode.deps, GOOD);
    expect(wrongCode.logs).toEqual([{ event: "team_signin_denied", data: { step: "code", user: "u1" } }]);
    const final = setup({ aal2: adminFacts({ aal: "aal1", totpFresh: false }) });
    await teamSignInCore(final.deps, GOOD);
    expect(final.logs).toEqual([{ event: "team_signin_denied", data: { step: "final-mfa-required", user: "u1" } }]);
  });

  it("los fallos anteriores a identificar a la persona del equipo no llevan id de usuario", async () => {
    for (const w of [{ password: "bad" as const }, { aal1: adminFacts({ staff: null }) }]) {
      const s = setup(w);
      await teamSignInCore(s.deps, GOOD);
      expect(s.logs[0]?.data).not.toHaveProperty("user");
    }
  });

  it("la respuesta es idéntica en contraseña mala, código malo y no administrador", async () => {
    const a = setup({ password: "bad" });
    const b = setup({ code: "bad" });
    const c = setup({ aal1: adminFacts({ staff: null }) });
    const out = await Promise.all([teamSignInCore(a.deps, GOOD), teamSignInCore(b.deps, GOOD), teamSignInCore(c.deps, GOOD)]);
    expect(new Set(out.map((r) => JSON.stringify(r)))).toEqual(new Set(['{"ok":false}']));
  });

  it("persona sin fila de staff (cliente): se deniega SIN probar el código y se cierra la sesión", async () => {
    const s = setup({ aal1: adminFacts({ staff: null, verifiedTotpFactorIds: [OTHER] }) });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.challengeAndVerify).not.toHaveBeenCalled();
    expect(s.logs[0]?.data.step).toBe("pre-not-staff");
  });

  it.each([
    ["rol de soporte", adminFacts({ staff: { role: "support", active: true, totpFactorId: FACTOR } }), "pre-not-admin-role"],
    ["administrador desactivado", adminFacts({ staff: { role: "admin", active: false, totpFactorId: FACTOR } }), "pre-inactive"],
    ["correo sin confirmar", adminFacts({ user: { id: "u1", email: EMAIL, emailConfirmed: false } }), "pre-unconfirmed"],
    ["correo fuera de ADMIN_EMAILS", adminFacts({ allowEmails: ["otra@example.test"] }), "pre-not-allowlisted"],
  ])("%s: se deniega sin probar el código", async (_n, facts, step) => {
    const s = setup({ aal1: facts });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.challengeAndVerify).not.toHaveBeenCalled();
    expect(s.logs[0]?.data.step).toBe(step);
  });

  it("factor sin vincular (totp_factor_id null): se deniega y no se prueba ningún factor", async () => {
    const s = setup({ aal1: adminFacts({ staff: { role: "admin", active: true, totpFactorId: null } }) });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.challengeAndVerify).not.toHaveBeenCalled();
    expect(s.logs[0]?.data.step).toBe("pre-mfa-bootstrap");
  });

  it.each([
    ["con un factor verificado de más", [FACTOR, OTHER]],
    ["con otro factor distinto del vinculado", [OTHER]],
    ["sin ningún factor verificado", []],
  ])("exclusividad del factor D-071, %s: se deniega", async (_n, verified) => {
    const s = setup({ aal1: adminFacts({ verifiedTotpFactorIds: verified }) });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.challengeAndVerify).not.toHaveBeenCalled();
  });

  it("tras el código, si la decisión real no sale (p. ej. no queda aal2), se deniega y se cierra la sesión", async () => {
    const s = setup({ aal2: adminFacts({ aal: "aal1", totpFresh: false }) });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.logs[0]?.data.step).toBe("final-mfa-required");
  });

  it("si tras el código la sesión es de otra persona, se deniega", async () => {
    const s = setup({ aal2: adminFacts({ aal: "aal2", totpFresh: true, user: { id: "u2", email: EMAIL, emailConfirmed: true } }) });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    expect(s.logs[0]?.data.step).toBe("user-changed");
  });

  it("un fallo inesperado al leer los hechos se trata como denegación", async () => {
    const s = setup({
      aal1: () => {
        throw new Error("postgrest down");
      },
    });
    expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
  });

  it("si cerrar la sesión falla, la respuesta sigue siendo la misma", async () => {
    const s = setup({ password: "bad", signOutThrows: true });
    expect(await teamSignInCore(s.deps, GOOD)).toEqual({ ok: false });
  });

  describe("límites", () => {
    it("límite por IP agotado: error genérico, sin llamar a Supabase", async () => {
      const s = setup({ allow: (scope) => scope !== "ip" });
      expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
      expect(s.signInWithPassword).not.toHaveBeenCalled();
      expect(s.logs[0]?.data.step).toBe("rate-ip");
    });

    it("límite por correo agotado: error genérico, sin llamar a Supabase", async () => {
      const s = setup({ allow: (scope) => scope !== "email" });
      expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
      expect(s.signInWithPassword).not.toHaveBeenCalled();
      expect(s.logs[0]?.data.step).toBe("rate-email");
    });

    it("las claves del límite son la IP agrupada y el correo normalizado, nunca la contraseña ni el código", async () => {
      const keys: string[] = [];
      const s = setup({
        ip: "203.0.113.7",
        allow: (scope, key) => {
          keys.push(`${scope}:${key}`);
          return true;
        },
      });
      await teamSignInCore(s.deps, { ...GOOD, email: "Owner+Tag@Example.TEST" });
      expect(keys).toEqual(["ip:203.0.113.7", "email:owner@example.test"]);
      expect(keys.join()).not.toContain(PASSWORD);
      expect(keys.join()).not.toContain(CODE);
    });

    it("sin IP identificable no se salta el cubo por IP: rige un cubo compartido `noip`, además del de correo", async () => {
      const seen: string[] = [];
      const s = setup({
        ip: null,
        allow: (scope) => {
          seen.push(scope);
          return true;
        },
      });
      await teamSignInCore(s.deps, GOOD);
      expect(seen).toEqual(["noip", "email"]);
    });

    it("sin IP identificable y con el cubo `noip` agotado: error genérico sin llamar a Supabase", async () => {
      const s = setup({ ip: null, allow: (scope) => scope !== "noip" });
      expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
      expect(s.signInWithPassword).not.toHaveBeenCalled();
      expect(s.logs[0]?.data.step).toBe("rate-ip");
    });

    it("el cubo `noip` real es uno solo y estrecho (20 cada 15 min), con la clave fija", () => {
      const T = 9_000_000;
      for (let i = 0; i < 20; i++) expect(allowTeamSignIn("noip", `da-igual-${i}`, T + i)).toBe(true);
      expect(allowTeamSignIn("noip", "otra-clave", T + 30)).toBe(false);
      expect(allowTeamSignIn("noip", "x", T + 15 * 60_000 + 31)).toBe(true);
    });

    it("política del mapa lleno: el correo del equipo expulsa la más antigua; por IP y sin IP fallan cerrado", () => {
      expect(scopePolicy("auth-team-email")).toMatchObject({ whenFull: "evict", explicit: true });
      expect(scopePolicy("auth-team-ip")).toMatchObject({ whenFull: "deny", explicit: true });
      expect(scopePolicy("auth-team-noip")).toMatchObject({ whenFull: "deny", explicit: true });
    });

    it("una avalancha de correos inventados no deja fuera a un correo nuevo (expulsa, no deniega)", () => {
      const T = 12_000_000;
      for (let i = 0; i < 50_000; i++) allowTeamSignIn("email", `fake${i}@example.test`, T);
      expect(allowTeamSignIn("email", "admin-real@example.test", T + 1)).toBe(true);
    });

    it("cuenta cada envío con el limitador real: el 7.º en 15 minutos por correo se rechaza", () => {
      const T = 5_000_000;
      const key = "limit-test@example.test";
      for (let i = 0; i < 6; i++) expect(allowTeamSignIn("email", key, T + i)).toBe(true);
      expect(allowTeamSignIn("email", key, T + 10)).toBe(false);
      expect(allowTeamSignIn("email", key, T + 15 * 60_000 + 11)).toBe(true);
      const ip = "198.51.100.77";
      for (let i = 0; i < 10; i++) expect(allowTeamSignIn("ip", ip, T + i)).toBe(true);
      expect(allowTeamSignIn("ip", ip, T + 20)).toBe(false);
    });
  });

  describe("validación del cuerpo en el servidor", () => {
    it.each([
      ["null", null],
      ["cadena", "owner@example.test"],
      ["sin código", { email: EMAIL, password: PASSWORD }],
      ["correo mal formado", { ...GOOD, email: "no-es-un-correo" }],
      ["contraseña vacía", { ...GOOD, password: "" }],
      ["contraseña enorme", { ...GOOD, password: "x".repeat(300) }],
      ["código de 5 dígitos", { ...GOOD, code: "12345" }],
      ["código con letras", { ...GOOD, code: "12345a" }],
      ["tipos erróneos", { email: 1, password: 2, code: 3 }],
      ["correo con carácter no ASCII (İ)", { ...GOOD, email: "owneİ@example.test" }],
      ["correo con ñ", { ...GOOD, email: "dueño@example.test" }],
      ["correo con espacio interior", { ...GOOD, email: "own er@example.test" }],
      ["matriz", [EMAIL, PASSWORD, CODE]],
    ])("%s: error genérico sin llamar a Supabase", async (_n, body) => {
      const s = setup();
      expectGenericDenial(await teamSignInCore(s.deps, body), s);
      expect(s.signInWithPassword).not.toHaveBeenCalled();
    });
  });

  describe("MFA no exigido (solo el relajo de desarrollo local de mfaRequired)", () => {
    it("entra sin desafío si decideAdminAccess lo permite", async () => {
      const s = setup({ aal1: adminFacts({ requireMfa: false, staff: { role: "admin", active: true, totpFactorId: null }, verifiedTotpFactorIds: [] }) });
      expect(await teamSignInCore(s.deps, GOOD)).toEqual({ ok: true });
      expect(s.challengeAndVerify).not.toHaveBeenCalled();
    });

    it("un cliente sigue sin entrar", async () => {
      const s = setup({ aal1: adminFacts({ requireMfa: false, staff: null }) });
      expectGenericDenial(await teamSignInCore(s.deps, GOOD), s);
    });
  });

  it("nada de lo registrado contiene el correo, la contraseña ni el código", async () => {
    const cases = [setup({ password: "bad" }), setup({ code: "bad" }), setup({ aal1: adminFacts({ staff: null }) }), setup()];
    for (const s of cases) {
      await teamSignInCore(s.deps, GOOD);
      const text = JSON.stringify(s.logs);
      for (const secret of [EMAIL, PASSWORD, CODE, FACTOR]) expect(text).not.toContain(secret);
    }
  });
});

describe("superficie de /acceso/equipo/", () => {
  const root = path.resolve(import.meta.dirname, "../../src");
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = path.join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
    });
  const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");
  const PAGE = "app/(plataforma)/(acceso)/acceso/equipo/page.tsx";
  const ACTIONS = "app/(plataforma)/(acceso)/acceso/equipo/actions.ts";

  it("la página es noindex y nofollow, sin canonical ni alternates", () => {
    const src = read(PAGE);
    expect(src).toMatch(/index:\s*false,\s*follow:\s*false/);
    expect(src).not.toMatch(/canonical|alternates/);
  });

  it("vive bajo /acceso/, no bajo /admin/ (que conserva su 404 fija)", () => {
    expect(PAGE).toContain("(acceso)/acceso/equipo");
    expect(PAGE).not.toContain("admin");
  });

  it("ningún archivo enlaza a /acceso/equipo/ como destino (menús, páginas, sitemap)", () => {
    const linking = walk(root).filter((f) => /["'`]\/acceso\/equipo\/?["'`]/.test(readFileSync(f, "utf8")));
    expect(linking.map((f) => path.relative(root, f))).toEqual([]);
    expect(read("app/sitemap.ts")).not.toMatch(/equipo/);
  });

  it("la acción redirige solo a /admin/ (destino fijo, sin `next` del cliente) y no usa el cliente de servicio", () => {
    const src = read(ACTIONS);
    expect(src).toMatch(/redirect\("\/admin\/"\)/);
    // El origen se comprueba lo primero (antes de leer sesión o límites).
    expect(src).toMatch(/export async function teamSignIn\([^)]*\)[^\n]*\{\s*await assertSameOrigin\(\);/);
    expect(src).not.toMatch(/searchParams|safeNext/);
    expect(src).not.toMatch(/createServiceClient/);
  });

  it("el formulario usa los atributos de autocompletado del gestor de contraseñas y del código de un solo uso", () => {
    const src = read("components/auth/TeamSignInForm.tsx");
    expect(src).toContain('autoComplete="username"');
    expect(src).toContain('autoComplete="current-password"');
    expect(src).toContain('autoComplete="one-time-code"');
    expect(src).toContain('inputMode="numeric"');
  });

  it("el texto existe en inglés y español, con el mismo conjunto de claves y un solo mensaje de error", () => {
    const en = teamSignInCopy("en");
    const es = teamSignInCopy("es");
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    expect(en.error).toBe("Credentials or code not valid.");
    expect(es.error).not.toBe(en.error);
    expect(en.shell.points).toHaveLength(es.shell.points.length);
  });
});
