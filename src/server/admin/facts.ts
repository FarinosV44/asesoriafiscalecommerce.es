import type { SupabaseClient } from "@supabase/supabase-js";
import { totpFresh } from "@/lib/mfa-gate";
import type { SessionMfaState } from "@/lib/supabase/mfa-session";
import { ADMIN_STRONG_AUTH_MAX_AGE_S, mfaRequired, parseAdminEmails, type AdminAccessFacts } from "./access";
import { verifyBackupCookie } from "./backup";

/**
 * Hechos de acceso al backoffice a partir de la sesión de Supabase (sin Next y sin `server-only`, para que los use tanto la
 * guarda de /admin, guard.ts, como el proxy, src/lib/supabase/proxy.ts: los dos deciden con los MISMOS hechos y la misma
 * función pura decideAdminAccess, así que no pueden discrepar).
 *
 * Lee solo con el cliente de SESIÓN del propio usuario: su fila de staff por RLS (staff_self). Nunca toca service_role.
 */
export async function loadAdminFacts(
  session: SupabaseClient,
  state: SessionMfaState | null,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  nowSec: number = Math.floor(Date.now() / 1000),
  /** Valor de la cookie de la contraseña de emergencia (D-085). Solo la guarda y el proxy la pasan, porque la cookie solo viaja a /admin. */
  backupCookie?: string | null,
  /** `quiet`: no registra el fallo de lectura de staff (lo usa isAdminViewer, que pasa por cada página del área privada). */
  opts?: { quiet?: boolean },
): Promise<AdminAccessFacts> {
  const allowEmails = parseAdminEmails(env.ADMIN_EMAILS);
  const requireMfa = mfaRequired(env);
  if (!state) return { user: null, staff: null, aal: null, totpFresh: false, verifiedTotpFactorIds: [], backupCookieValid: false, allowEmails, requireMfa };

  // RLS (staff_self): un usuario solo ve su propia fila (y staff no lleva la política restrictiva de MFA).
  const { data: staff, error } = await session.from("staff").select("role, active, totp_factor_id").eq("user_id", state.user.id).maybeSingle();
  // Un fallo de PostgREST (esquema sin migrar, RLS, red) NO es «no es personal»: se cierra igual (staff = null → 404/deniega),
  // pero se registra aparte para que un administrador legítimo sin acceso no se confunda con un cliente. Solo el código de error: sin ids ni correos.
  if (error && !opts?.quiet) console.error(`[admin] lectura de staff fallida (se deniega): ${String(error.code ?? "sin-codigo").slice(0, 16)}`);
  return {
    user: { id: state.user.id, email: state.user.email ?? null, emailConfirmed: Boolean(state.user.email_confirmed_at) },
    staff: staff && !error ? { role: String(staff.role), active: staff.active === true, totpFactorId: typeof staff.totp_factor_id === "string" && staff.totp_factor_id ? staff.totp_factor_id : null } : null,
    aal: state.aal,
    totpFresh: totpFresh(state.amr, nowSec, ADMIN_STRONG_AUTH_MAX_AGE_S),
    verifiedTotpFactorIds: (state.user.factors ?? []).filter((f) => f.factor_type === "totp" && f.status === "verified").map((f) => f.id),
    // Ligada al user_id y al session_id (claims verificadas) de ESTA sesión: la de otra persona o sesión, caducada o de otra contraseña no cuenta.
    backupCookieValid: verifyBackupCookie(backupCookie, state.user.id, state.sessionId, env, nowSec),
    allowEmails,
    requireMfa,
  };
}
