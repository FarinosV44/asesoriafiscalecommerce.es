import { describe, expect, it } from "vitest";
import { ADMIN_STRONG_AUTH_MAX_AGE_S, decideAdminAccess, factorBoundExclusively, mfaRequired, parseAdminEmails, pendingStrongAuth, type AdminAccessFacts } from "@/server/admin/access";

const ok: AdminAccessFacts = {
  user: { id: "u", email: "admin@example.test", emailConfirmed: true },
  staff: { role: "admin", active: true, totpFactorId: "f1" },
  aal: "aal2",
  totpFresh: true,
  verifiedTotpFactorIds: ["f1"],
  backupCookieValid: false,
  allowEmails: null,
  requireMfa: true,
};
const decide = (over: Partial<AdminAccessFacts>) => decideAdminAccess({ ...ok, ...over });

describe("decideAdminAccess (guarda de /admin)", () => {
  it("admite solo al administrador activo cuyo único factor TOTP verificado es el vinculado a su fila, con TOTP reciente en una sesión aal2", () => {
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

  it("con MFA exigido: aal1 o TOTP caducado deniegan con mfa-required", () => {
    expect(decide({ aal: "aal1" })).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ aal: null })).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ totpFresh: false })).toEqual({ ok: false, reason: "mfa-required" });
  });

  it("con MFA exigido: sin factor, factor ajeno al vinculado, factor de más o fila sin vincular deniegan con mfa-bootstrap", () => {
    expect(decide({ verifiedTotpFactorIds: [] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    // Otro factor en lugar del vinculado (el vinculado se eliminó y se inscribió uno nuevo).
    expect(decide({ verifiedTotpFactorIds: ["f2"] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    // Factor EXTRA inscrito después (p. ej. por quien tiene la contraseña): el vinculado sigue, pero ya no es el único.
    expect(decide({ verifiedTotpFactorIds: ["f1", "f2"] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    expect(decide({ verifiedTotpFactorIds: ["f2", "f1"] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    expect(decide({ verifiedTotpFactorIds: ["f1", "f1"] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    // Fila de staff sin factor vinculado (alta antigua o sin el procedimiento): nunca entra.
    expect(decide({ staff: { ...ok.staff!, totpFactorId: null } })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    expect(decide({ staff: { ...ok.staff!, totpFactorId: "" } })).toEqual({ ok: false, reason: "mfa-bootstrap" });
    expect(decide({ staff: { ...ok.staff!, totpFactorId: null }, verifiedTotpFactorIds: [] })).toEqual({ ok: false, reason: "mfa-bootstrap" });
  });

  it("sin MFA exigido (solo desarrollo local) entra con aal1", () => {
    expect(decide({ requireMfa: false, aal: "aal1", totpFresh: false, verifiedTotpFactorIds: [], staff: { ...ok.staff!, totpFactorId: null } })).toEqual({ ok: true });
  });

  it("el segundo factor vale 12 horas", () => {
    expect(ADMIN_STRONG_AUTH_MAX_AGE_S).toBe(43_200);
  });
});

describe("contraseña de emergencia (D-085): la cookie válida sustituye SOLO el paso del TOTP", () => {
  const cookie = { backupCookieValid: true };
  const aal1 = { aal: "aal1", totpFresh: false };

  it("un administrador verificado con aal1 entra con la cookie, y sin ella pide el segundo factor", () => {
    expect(decide(aal1)).toEqual({ ok: false, reason: "mfa-required" });
    expect(decide({ ...aal1, ...cookie })).toEqual({ ok: true });
  });

  it("D-071: vale también sin factor vinculado, con un factor de más o con uno distinto (la contraseña de emergencia no es un factor de la cuenta)", () => {
    for (const over of [{ verifiedTotpFactorIds: [] }, { verifiedTotpFactorIds: ["f2"] }, { verifiedTotpFactorIds: ["f1", "f2"] }, { staff: { ...ok.staff!, totpFactorId: null } }, { verifiedTotpFactorIds: [], staff: { ...ok.staff!, totpFactorId: null } }]) {
      expect(decide({ ...aal1, ...over }), JSON.stringify(over)).toEqual({ ok: false, reason: "mfa-bootstrap" });
      expect(decide({ ...aal1, ...over, ...cookie }), JSON.stringify(over)).toEqual({ ok: true });
    }
  });

  it("nunca sustituye al inicio de sesión, al rol, al alta ni a la lista de correos: lo demás se decide antes", () => {
    expect(decide({ ...cookie, user: null })).toEqual({ ok: false, reason: "anonymous" });
    expect(decide({ ...cookie, user: { ...ok.user!, emailConfirmed: false } })).toEqual({ ok: false, reason: "unconfirmed" });
    expect(decide({ ...cookie, staff: null })).toEqual({ ok: false, reason: "not-staff" });
    for (const role of ["professional", "support", "", "ADMIN"]) expect(decide({ ...cookie, ...aal1, staff: { ...ok.staff!, role } }), role).toEqual({ ok: false, reason: "not-admin-role" });
    expect(decide({ ...cookie, ...aal1, staff: { ...ok.staff!, active: false } })).toEqual({ ok: false, reason: "inactive" });
    expect(decide({ ...cookie, ...aal1, allowEmails: ["otro@example.test"] })).toEqual({ ok: false, reason: "not-allowlisted" });
    expect(decide({ ...cookie, ...aal1, allowEmails: [] })).toEqual({ ok: false, reason: "not-allowlisted" });
    expect(decide({ ...cookie, ...aal1, allowEmails: ["admin@example.test"] })).toEqual({ ok: true });
  });

  it("pendingStrongAuth: solo un administrador al que únicamente le falta el segundo factor (vinculado o no); ignora la cookie", () => {
    expect(pendingStrongAuth({ ...ok, ...aal1 })).toBe(true);
    expect(pendingStrongAuth({ ...ok, ...aal1, ...cookie })).toBe(true);
    expect(pendingStrongAuth({ ...ok, ...aal1, verifiedTotpFactorIds: [], staff: { ...ok.staff!, totpFactorId: null } })).toBe(true);
    expect(pendingStrongAuth({ ...ok, totpFresh: false })).toBe(true);
    // Ya entra: nada que ofrecer.
    expect(pendingStrongAuth(ok)).toBe(false);
    expect(pendingStrongAuth({ ...ok, requireMfa: false, aal: "aal1" })).toBe(false);
    // Cualquier otra persona: nunca.
    expect(pendingStrongAuth({ ...ok, ...aal1, user: null })).toBe(false);
    expect(pendingStrongAuth({ ...ok, ...aal1, user: { ...ok.user!, emailConfirmed: false } })).toBe(false);
    expect(pendingStrongAuth({ ...ok, ...aal1, staff: null })).toBe(false);
    expect(pendingStrongAuth({ ...ok, ...aal1, staff: { ...ok.staff!, role: "support" } })).toBe(false);
    expect(pendingStrongAuth({ ...ok, ...aal1, staff: { ...ok.staff!, active: false } })).toBe(false);
    expect(pendingStrongAuth({ ...ok, ...aal1, allowEmails: ["otro@example.test"] })).toBe(false);
  });
});

describe("factorBoundExclusively", () => {
  it("solo si el conjunto de factores verificados es exactamente el vinculado", () => {
    expect(factorBoundExclusively(["f1"], "f1")).toBe(true);
    expect(factorBoundExclusively([], "f1")).toBe(false);
    expect(factorBoundExclusively(["f2"], "f1")).toBe(false);
    expect(factorBoundExclusively(["f1", "f2"], "f1")).toBe(false);
    expect(factorBoundExclusively(["f1"], null)).toBe(false);
    expect(factorBoundExclusively([], null)).toBe(false);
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
