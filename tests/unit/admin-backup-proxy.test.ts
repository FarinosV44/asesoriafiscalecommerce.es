/**
 * Contraseña de emergencia (D-085) en el proxy: la cookie `ecc_admin_bk` solo cambia el resultado para un administrador al que le falta
 * el segundo factor. Para cualquier otra persona o cookie, el proxy responde lo de siempre: la 404 fija (nunca una pista de que /admin
 * existe) o la redirección con destino fijo al desafío. Misma sesión simulada que tests/unit/proxy.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { BACKUP_COOKIE, signBackupCookie, type BackupEnv } from "@/server/admin/backup";

const session: {
  user: null | { id: string; email?: string; email_confirmed_at?: string; factors?: { id?: string; factor_type: string; status: string }[] };
  aal: string | null;
  amr?: unknown;
  staff: { role: string; active: boolean; totp_factor_id: string | null } | null;
} = { user: null, aal: null, staff: null };
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: session.user } }),
      getClaims: async () => ({ data: session.user ? { claims: { aal: session.aal, amr: session.amr, session_id: "s1" } } : null }),
    },
    from: (table: string) => {
      if (table !== "staff") throw new Error(`el proxy solo debe leer staff, no ${table}`);
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: session.staff, error: null }) }) }) };
    },
  }),
}));

const { proxy } = await import("@/proxy");
vi.spyOn(console, "warn").mockImplementation(() => {});

const USER = "00000000-0000-4000-8000-0000000000aa";
const OTHER = "00000000-0000-4000-8000-0000000000bb";
const PASSWORD = "contraseña-de-emergencia-larga";
const KEY = "k".repeat(40);
const benv: BackupEnv = { ADMIN_BACKUP_PASSWORD: PASSWORD, ADMIN_BACKUP_HMAC_KEY: KEY };
const basic = `Basic ${Buffer.from("adm:a:pw").toString("base64")}`;
const nowS = () => Math.floor(Date.now() / 1000);
const confirmed = { email: "admin@example.test", email_confirmed_at: "2026-01-01T00:00:00Z" };
const factor = { id: "f1", factor_type: "totp", status: "verified" };
const req = (path: string, cookie?: string) => new NextRequest(`https://ecc.test${path}`, { headers: { authorization: basic, ...(cookie !== undefined ? { cookie: `${BACKUP_COOKIE}=${cookie}` } : {}) } });
const rewriteOf = (res: Response) => res.headers.get("x-middleware-rewrite");
const sign = (user = USER, ttl?: number, at = nowS(), e: BackupEnv = benv, sid = "s1") => signBackupCookie(user, sid, e, at, ttl)!;

/** Administrador al que solo le falta el segundo factor (aal1). */
const asPendingAdmin = (over: { factors?: typeof factor[]; totp_factor_id?: string | null; id?: string } = {}) => {
  session.user = { id: over.id ?? USER, ...confirmed, factors: over.factors ?? [factor] };
  session.staff = { role: "admin", active: true, totp_factor_id: over.totp_factor_id === undefined ? "f1" : over.totp_factor_id };
  session.aal = "aal1";
  session.amr = [];
};
type Outcome = "pass" | "challenge" | "404";
const outcome = (res: Response): Outcome => {
  if (res.headers.get("x-middleware-next") === "1") return "pass";
  if (res.status === 307) return "challenge";
  if (rewriteOf(res) && new URL(rewriteOf(res)!).pathname === "/nf-404/") return "404";
  throw new Error(`respuesta inesperada ${res.status}`);
};

beforeEach(() => {
  vi.stubEnv("ADMIN_USER", "adm");
  vi.stubEnv("ADMIN_PASSWORD", "a:pw");
  vi.stubEnv("STAGING_USER", "");
  vi.stubEnv("STAGING_PASSWORD", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://proyecto.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-publica-de-prueba");
  vi.stubEnv("ADMIN_EMAILS", "");
  vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD);
  vi.stubEnv("ADMIN_BACKUP_HMAC_KEY", KEY);
  session.user = null;
  session.aal = null;
  session.amr = undefined;
  session.staff = null;
});
afterEach(() => vi.unstubAllEnvs());

describe("proxy: /admin con la cookie de la contraseña de emergencia", () => {
  it("administrador con aal1: sin cookie, redirección fija al desafío; con la cookie de su sesión, pasa a la guarda del servidor", async () => {
    asPendingAdmin();
    for (const p of ["/admin/", "/admin/usuarios/", "/admin/zzz/"]) {
      expect(outcome(await proxy(req(p))), p).toBe("challenge");
      const ok = await proxy(req(p, sign()));
      expect(outcome(ok), p).toBe("pass");
      expect(ok.headers.get("cache-control")).toBe("private, no-store");
      expect(ok.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    }
  });

  it("D-071: con la cookie pasa también el administrador sin factor vinculado o con uno de más; sin ella, el desafío (D-086)", async () => {
    for (const over of [{ totp_factor_id: null }, { factors: [] as (typeof factor)[], totp_factor_id: null }, { factors: [factor, { id: "f2", factor_type: "totp", status: "verified" }] }]) {
      asPendingAdmin(over);
      expect(outcome(await proxy(req("/admin/usuarios/"))), JSON.stringify(over)).toBe("challenge");
      expect(outcome(await proxy(req("/admin/usuarios/", sign()))), JSON.stringify(over)).toBe("pass");
    }
  });

  it("cookie de otra persona, caducada, manipulada, de otra contraseña o con la opción desactivada: como sin cookie", async () => {
    asPendingAdmin();
    const valid = sign();
    const [v, uid, sid, exp, sig] = valid.split(".");
    const bad = [
      sign(OTHER),
      sign(USER, 4 * 3600, nowS() - 5 * 3600),
      sign(USER, undefined, nowS(), benv, "otra-sesion"), // otro inicio de sesión de la misma persona
      [v, uid, sid, String(Number(exp) + 60), sig].join("."),
      [v, uid, sid, exp, sig.slice(0, -2) + "AA"].join("."),
      sign(USER, undefined, nowS(), { ...benv, ADMIN_BACKUP_PASSWORD: "una-contraseña-anterior-distinta" }),
      "basura",
    ];
    for (const c of bad) expect(outcome(await proxy(req("/admin/", c))), c).toBe("challenge");
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", "");
    expect(outcome(await proxy(req("/admin/", valid)))).toBe("challenge");
    vi.stubEnv("ADMIN_BACKUP_PASSWORD", PASSWORD + "-nueva");
    expect(outcome(await proxy(req("/admin/", valid)))).toBe("challenge");
  });

  it("cookie de otra persona sobre una sesión sin factor vinculado: como sin cookie, el desafío (D-086)", async () => {
    asPendingAdmin({ totp_factor_id: null });
    expect(outcome(await proxy(req("/admin/", sign(OTHER))))).toBe("challenge");
  });

  it("quien no es administrador activo, confirmado y autorizado recibe la MISMA 404 fija aunque lleve una cookie válida de su propio id", async () => {
    const cases: [string, () => void][] = [
      ["cliente sin fila de staff", () => { session.user = { id: USER, ...confirmed, factors: [] }; session.staff = null; }],
      ["soporte", () => { session.user = { id: USER, ...confirmed, factors: [factor] }; session.staff = { role: "support", active: true, totp_factor_id: "f1" }; }],
      ["profesional", () => { session.user = { id: USER, ...confirmed, factors: [factor] }; session.staff = { role: "professional", active: true, totp_factor_id: "f1" }; }],
      ["administrador de baja", () => { session.user = { id: USER, ...confirmed, factors: [factor] }; session.staff = { role: "admin", active: false, totp_factor_id: "f1" }; }],
      ["administrador con correo sin confirmar", () => { session.user = { id: USER, email: "admin@example.test", factors: [factor] }; session.staff = { role: "admin", active: true, totp_factor_id: "f1" }; }],
    ];
    const anonymous = await proxy(req("/admin/usuarios/"));
    expect(outcome(anonymous)).toBe("404");
    for (const [name, setup] of cases) {
      session.aal = "aal1";
      session.amr = [];
      setup();
      for (const p of ["/admin/", "/admin/usuarios/"]) {
        const res = await proxy(req(p, sign()));
        expect(outcome(res), `${name} ${p}`).toBe("404");
        expect(new URL(rewriteOf(res)!).search).toBe("");
        expect(res.headers.get("cache-control")).toBe(anonymous.headers.get("cache-control"));
        expect(res.headers.get("x-robots-tag")).toBe(anonymous.headers.get("x-robots-tag"));
      }
    }
    // Un anónimo con la cookie de alguien: nada.
    session.user = null;
    expect(outcome(await proxy(req("/admin/", sign())))).toBe("404");
  });

  it("ADMIN_EMAILS manda: con la lista sin su correo, 404 aunque la cookie sea válida", async () => {
    asPendingAdmin();
    vi.stubEnv("ADMIN_EMAILS", "otro@example.test");
    expect(outcome(await proxy(req("/admin/", sign())))).toBe("404");
    vi.stubEnv("ADMIN_EMAILS", "admin@example.test");
    expect(outcome(await proxy(req("/admin/", sign())))).toBe("pass");
  });

  it("la cookie no altera /app ni el resto: solo se lee en el ramal de /admin", async () => {
    asPendingAdmin();
    session.user = { id: USER, ...confirmed, factors: [factor] };
    const res = await proxy(new NextRequest("https://ecc.test/app/", { headers: { cookie: `${BACKUP_COOKIE}=${sign()}` } }));
    expect(res.status).toBe(307); // aal1 con TOTP: al desafío, como siempre
    expect(new URL(res.headers.get("location")!).pathname).toBe("/acceso/mfa/");
  });
});
