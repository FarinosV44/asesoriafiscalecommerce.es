import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { ACCEPT_TERMS_PATH, acceptTermsUrl, hasCurrentAcceptance, LEGAL_PROFILE_COLUMNS, type LegalAcceptanceProfile } from "@/lib/auth/terms";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { createSessionClient } from "@/lib/supabase/server";
import { sessionMfaState } from "@/lib/supabase/mfa-session";

export { ACCEPT_TERMS_PATH };

export interface SessionOptions {
  /**
   * SOLO para lo que existe para aceptar (la pantalla /aceptar-condiciones/ y su acción) y para recuperar la contraseña: deja pasar
   * a quien aún no tiene aceptación vigente. Todo lo demás (layouts y acciones de /app, cobro, ofertas) NO lo usa nunca; una prueba
   * (tests/unit/terms-coverage.test.ts) lo vigila.
   */
  allowPendingTerms?: boolean;
}

/**
 * Usuario de la sesión para el área privada (/app) y para cada acción de servidor de /app: sin sesión → /acceso/; con segundo
 * factor verificado y sesión aún aal1 → /acceso/mfa/ (el proxy ya lo hace; esto cubre layout, acciones y cualquier ruta que lo
 * salte); y SIN aceptación vigente de las condiciones (LEGAL-2: versión == TERMS_VERSION, declaración empresarial, política de
 * privacidad) → /aceptar-condiciones/. Es la guarda del servidor: ninguna ruta ni acción de /app depende de la interfaz. Un
 * error al leer el perfil tampoco deja pasar. Este es el único ayudante de sesión del área privada; las ofertas (aceptar y pagar)
 * lo reutilizan tal cual.
 */
export async function requireSessionUser(next: string, opts: SessionOptions = {}): Promise<{ supabase: SupabaseClient; user: User; amr: unknown; sessionId: string | null }> {
  const supabase = await createSessionClient();
  if (!supabase) redirect("/acceso/");
  const state = await sessionMfaState(supabase);
  if (!state) redirect(`/acceso/?next=${encodeURIComponent(next)}`);
  if (state.blocked) redirect(mfaChallengeUrl(next));
  if (!opts.allowPendingTerms) await requireCurrentAcceptance(supabase, state.user.id, next);
  return { supabase, user: state.user, amr: state.amr, sessionId: state.sessionId ?? null };
}

/** Perfil legal del usuario (null si no existe o no se puede leer: la guarda falla cerrado). */
export async function readLegalProfile(supabase: SupabaseClient, userId: string): Promise<LegalAcceptanceProfile | null> {
  try {
    const { data, error } = await supabase.from("profiles").select(LEGAL_PROFILE_COLUMNS).eq("id", userId).maybeSingle();
    return error ? null : (data as LegalAcceptanceProfile | null);
  } catch {
    return null;
  }
}

/**
 * Redirige a /aceptar-condiciones/ si el usuario no tiene aceptación vigente. Para quien ya tiene su cliente de sesión
 * (requireSessionUser lo llama por defecto).
 */
export async function requireCurrentAcceptance(supabase: SupabaseClient, userId: string, next: string): Promise<void> {
  const profile = await readLegalProfile(supabase, userId);
  if (!hasCurrentAcceptance(profile)) redirect(acceptTermsUrl(next));
}
