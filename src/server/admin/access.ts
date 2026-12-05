/**
 * Decisión de acceso al backoffice (/admin). Función PURA, sin Next ni Supabase, para poder probarla.
 * Quien llama (guard.ts) reúne los hechos; aquí solo se decide. Cualquier duda deniega.
 *
 * Portado de Asesoría Fiscal Digital (D-062). Una persona es administradora si, a la vez:
 *  1. tiene sesión y su correo está confirmado;
 *  2. tiene una fila ACTIVA en public.staff con role = 'admin' (el cliente no puede escribirla: solo service_role);
 *  3. si ADMIN_EMAILS está definida, su correo figura en esa lista (requisito adicional, nunca sustitutivo);
 *  4. (con MFA exigido) su fila de staff lleva el factor TOTP vinculado al concederse el rol (staff.totp_factor_id) y el
 *     conjunto de sus factores TOTP verificados es EXACTAMENTE ese factor: uno de más, o uno distinto, podría haberlo
 *     puesto un atacante con la contraseña (o con una sesión robada) y con él pasaría el segundo factor;
 *  5. (con MFA exigido) segundo factor reciente: sesión aal2 con un TOTP superado hace ≤ 12 h.
 * El personal con otro rol (professional, support) no entra en /admin: trabaja solo sobre sus expedientes asignados,
 * por RLS, desde el área privada.
 */
export type AdminDenyReason = "no-config" | "anonymous" | "unconfirmed" | "not-staff" | "inactive" | "not-admin-role" | "not-allowlisted" | "mfa-bootstrap" | "mfa-required" | "no-service-client";

/** Vigencia máxima del segundo factor para /admin. */
export const ADMIN_STRONG_AUTH_MAX_AGE_S = 12 * 60 * 60;

export interface AdminAccessFacts {
  user: { id: string; email: string | null; emailConfirmed: boolean } | null;
  staff: { role: string; active: boolean; /** staff.totp_factor_id: el factor vinculado al conceder el rol. */ totpFactorId: string | null } | null;
  /** Nivel de aseguramiento del JWT verificado (getClaims): "aal1" | "aal2". */
  aal: string | null;
  /** ¿El último TOTP de esta sesión tiene ≤ 12 h? (amr del JWT verificado). */
  totpFresh: boolean;
  /** Identificadores de los factores TOTP VERIFICADOS del usuario. */
  verifiedTotpFactorIds: string[];
  allowEmails: string[] | null;
  requireMfa: boolean;
}

export type AdminDecision = { ok: true } | { ok: false; reason: AdminDenyReason };

/**
 * ¿El conjunto de factores TOTP verificados es exactamente el factor vinculado a la fila de staff? Sin vínculo (alta antigua
 * o sin el procedimiento), sin factor, con otro distinto o con alguno de más: no. Quien inscribió uno de buena fe lo
 * elimina; nunca se recrea el rol para aprobar un factor que no se sabe de quién es (docs/PLATFORM-PORT.md, U8).
 */
export function factorBoundExclusively(verifiedTotpFactorIds: readonly string[], boundFactorId: string | null): boolean {
  if (!boundFactorId) return false;
  return verifiedTotpFactorIds.length === 1 && verifiedTotpFactorIds[0] === boundFactorId;
}

export function decideAdminAccess(f: AdminAccessFacts): AdminDecision {
  if (!f.user) return { ok: false, reason: "anonymous" };
  if (!f.user.emailConfirmed) return { ok: false, reason: "unconfirmed" };
  if (!f.staff) return { ok: false, reason: "not-staff" };
  if (f.staff.role !== "admin") return { ok: false, reason: "not-admin-role" };
  if (!f.staff.active) return { ok: false, reason: "inactive" };
  if (f.allowEmails !== null) {
    const email = f.user.email?.trim().toLowerCase();
    if (!email || !f.allowEmails.includes(email)) return { ok: false, reason: "not-allowlisted" };
  }
  if (f.requireMfa) {
    if (!factorBoundExclusively(f.verifiedTotpFactorIds, f.staff.totpFactorId)) return { ok: false, reason: "mfa-bootstrap" };
    if (!(f.aal === "aal2" && f.totpFresh)) return { ok: false, reason: "mfa-required" };
  }
  return { ok: true };
}

/**
 * ADMIN_EMAILS="a@x.es, b@y.es" → lista en minúsculas. Sin definir o vacía → null (sin restricción adicional).
 * Si se define pero ningún elemento es un correo válido (p. ej. una errata), la lista queda VACÍA y nadie entra.
 */
export function parseAdminEmails(raw: string | undefined): string[] | null {
  if (raw === undefined || raw.trim() === "") return null;
  return raw
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+$/.test(e));
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * MFA obligatorio. Solo se relaja con ADMIN_REQUIRE_MFA=false si TODO esto es cierto: NODE_ENV es «development»,
 * SITE_ENV no es «production» y el Supabase configurado es local (localhost/127.0.0.1). Con un proyecto real no se
 * puede desactivar ni en desarrollo.
 */
export function mfaRequired(env: { ADMIN_REQUIRE_MFA?: string; SITE_ENV?: string; NODE_ENV?: string; NEXT_PUBLIC_SUPABASE_URL?: string }): boolean {
  if (env.ADMIN_REQUIRE_MFA?.trim().toLowerCase() !== "false") return true;
  if (env.NODE_ENV !== "development" || env.SITE_ENV === "production") return true;
  try {
    return !LOCAL_HOSTS.has(new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname);
  } catch {
    return true;
  }
}
