import { describe, expect, it } from "vitest";
import { ADMIN_STRONG_AUTH_MAX_AGE_S, decideAdminAccess, factorPredatesRole, mfaRequired, parseAdminEmails, type AdminAccessFacts } from "@/server/admin/access";

const ok: AdminAccessFacts = {
  user: { id: "u", email: "admin@example.test", emailConfirmed: true },
  staff: { role: "admin", active: true, createdAt: "2026-12-01T00:00:00Z" },
  aal: "aal2",
  totpFresh: true,
  verifiedFactorDates: ["2026-11-01T00:00:00Z"],
  allowEmails: null,
  requireMfa: true,
};
const decide = (over: Partial<AdminAccessFacts>) => decideAdminAccess({ ...ok, ...over });

describe("decideAdminAccess (guarda de /admin)", () => {
  it("admite solo al administrador activo con factor anterior al rol y TOTP reciente en una sesión aal2", () => {
    expect(decide({})).toEqual({ ok: true });
  });

  it("deniega sin sesión, con correo sin confirmar o sin fila de staff", () => {
    expect(decide({ user: null })).toEqual({ ok: false, reason: "anonymous" });
    expect(decide({ user: { ...ok.user!, emailConfirmed: false } })).toEqual({ ok: false, reason: "unconfirmed" });
    expect(decide({ staff: null })).toEqual({ ok: false, reason: "not-staff" });
  });

  it("el personal que no es admin (profesional, soporte) no entra, aunque tenga aal2", () => {
    for (const role of ["professional", "support", "", "ADMIN", "owner"]) expect(decide({ staff: { ...ok.staff!, role } }), role).toEqual({ ok: false, reason: "not-admin-role" });
  });

  it("un administrador desactivado no entra", () => {
    expect(decide({ staff: { ...ok.staff!, active: false } })).toEqual({ ok: false, reason: "inactive" });
  });

  it("ADMIN_EMAILS es un requisito adicional: sin coincidir, o con lista vacía por errata, no entra", () => {
    expect(decide({ allowEmails: ["otro@example.test"] })).toEqual({ ok: false, reason: "not-allowlisted" });
    expect(decide({ allowEmails: [] })).toEqual({ ok: false, reason: "not-allowlisted" });
    expect(decide({ allowEmails: ["admin@example.test"] })).toEqual({ ok: true });
    expect(decide({ allowEmails: ["admin@example.test"], user: { ...ok.user!, email: " ADMIN@Example.test " } })).toEqual({ ok: true });
    expect(decide({ allowEmails: ["admin@example.test"], user: { ...ok.user!, email: null } })).toEqual({ ok: false, reason: "not-allowlisted" });
  });

  it("con MFA exigido: aal1, TOTP caducado o sin factor previo al rol deniegan", () => {
    expect(decide({ aal: "aal1" })).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ aal: null })).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ totpFresh: false })).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ verifiedFactorDates: [] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    // Factor inscrito DESPUÉS de concederse el rol (p. ej. por quien tiene la contraseña).
    expect(decide({ verifiedFactorDates: ["2026-12-02T00:00:00Z"] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    expect(decide({ staff: { ...ok.staff!, createdAt: null } })).toEqual({ ok: false, reason: "mfa-bootstrap" });
  });

  it("sin MFA exigido (solo desarrollo local) entra con aal1", () => {
    expect(decide({ requireMfa: false, aal: "aal1", totpFresh: false, verifiedFactorDates: [] })).toEqual({ ok: true });
  });

  it("el segundo factor vale 12 horas", () => {
    expect(ADMIN_STRONG_AUTH_MAX_AGE_S).toBe(43_200);
  });
});

describe("factorPredatesRole", () => {
  it("compara fechas válidas e ignora las inválidas", () => {
    expect(factorPredatesRole(["2026-11-01T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(true);
    expect(factorPredatesRole(["2026-12-01T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(true);
    expect(factorPredatesRole(["2026-12-02T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(false);
    expect(factorPredatesRole(["no-fecha"], "2026-12-01T00:00:00Z")).toBe(false);
    expect(factorPredatesRole(["2026-11-01T00:00:00Z"], "no-fecha")).toBe(false);
    expect(factorPredatesRole([], "2026-12-01T00:00:00Z")).toBe(false);
    // TODOS los factores verificados deben ser anteriores al rol: uno posterior pudo ponerlo quien tenga la contraseña.
    expect(factorPredatesRole(["2026-11-01T00:00:00Z", "2026-12-02T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(false);
    expect(factorPredatesRole(["2026-12-02T00:00:00Z", "2026-11-01T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(false);
    expect(factorPredatesRole(["2026-11-01T00:00:00Z", "no-fecha"], "2026-12-01T00:00:00Z")).toBe(false);
    expect(factorPredatesRole(["2026-10-01T00:00:00Z", "2026-11-01T00:00:00Z"], "2026-12-01T00:00:00Z")).toBe(true);
  });
});

describe("parseAdminEmails y mfaRequired", () => {
  it("la lista se normaliza y una errata deja la lista vacía, no sin restricción", () => {
    expect(parseAdminEmails(undefined)).toBeNull();
    expect(parseAdminEmails("   ")).toBeNull();
    expect(parseAdminEmails("A@x.es, b@y.es;c@z.es")).toEqual(["a@x.es", "b@y.es", "c@z.es"]);
    expect(parseAdminEmails("sin-arroba")).toEqual([]);
  });

  it("el MFA solo se relaja con ADMIN_REQUIRE_MFA=false en desarrollo, fuera de producción y con Supabase local", () => {
    const dev = { ADMIN_REQUIRE_MFA: "false", NODE_ENV: "development", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" };
    expect(mfaRequired(dev)).toBe(false);
    expect(mfaRequired({ ...dev, NEXT_PUBLIC_SUPABASE_URL: "https://abc.supabase.co" })).toBe(true);
    expect(mfaRequired({ ...dev, SITE_ENV: "production" })).toBe(true);
    expect(mfaRequired({ ...dev, NODE_ENV: "production" })).toBe(true);
    expect(mfaRequired({ ...dev, ADMIN_REQUIRE_MFA: "no" })).toBe(true);
    expect(mfaRequired({ ...dev, NEXT_PUBLIC_SUPABASE_URL: undefined })).toBe(true);
    expect(mfaRequired({})).toBe(true);
  });
});
