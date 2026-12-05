/**
 * Lógica del retorno de Supabase Auth (`/auth/callback/`): canje del código PKCE (OAuth de Google y enlaces de correo),
 * destino validado, segundo factor y alta nueva. Devuelve la ruta interna a la que redirigir; la ruta (route.ts) solo
 * la convierte en respuesta sin caché. Sin Next: se prueba con un doble de Supabase.
 */
import { acceptTermsUrl, hasCurrentAcceptance, isAppPath, LEGAL_PROFILE_COLUMNS, type LegalAcceptanceProfile } from "@/lib/auth/terms";
import { mfaChallengeUrl } from "@/lib/mfa-gate";
import { safeNext } from "@/lib/safe-next";
import { ONBOARDING_DONE, ONBOARDING_PATH } from "./onboarding";
import type { SessionMfaState } from "@/lib/supabase/mfa-session";

export interface ProfileProbe extends LegalAcceptanceProfile {
  onboarding_step: string | null;
}

export interface CallbackSupabase {
  auth: { exchangeCodeForSession(code: string): Promise<{ error: { message: string } | null }> };
  from(table: "profiles"): {
    select(cols: string): { eq(col: string, v: string): { maybeSingle(): PromiseLike<{ data: ProfileProbe | null; error?: unknown }> } };
  };
}

export interface CallbackDeps {
  /** Cliente de sesión del servidor; null si Supabase no está configurado. */
  supabase: CallbackSupabase | null;
  /** Usuario y aal del JWT verificado (sessionMfaState). */
  sessionState(): Promise<Pick<SessionMfaState, "user" | "blocked"> | null>;
  /** Copia los datos de empresa del alta al perfil (src/server/auth/profile-sync.ts). Nunca debe romper el acceso. */
  syncProfile?(user: SessionMfaState["user"]): Promise<void>;
}

export interface CallbackParams {
  code: string | null;
  next: string | null;
  /** Parámetros `error` y `error_code` que añade Supabase si el proveedor falló o el usuario canceló. */
  error: string | null;
  errorCode: string | null;
}

export const DEFAULT_NEXT = "/app/";
export const ONBOARDING = ONBOARDING_PATH;

/** Solo la entrada «normal» a la app se desvía a la bienvenida; cualquier otro destino (p. ej. /recuperar/nueva/ de una recuperación) se respeta. */
const isAppHome = (p: string) => p === "/app" || p === DEFAULT_NEXT || p === ONBOARDING;

export async function resolveAuthCallback(p: CallbackParams, deps: CallbackDeps): Promise<string> {
  const next = safeNext(p.next, DEFAULT_NEXT);
  // «Cancelado» solo cuando el proveedor dice access_denied sin más código; cualquier otro error es un fallo.
  if (p.error) return /^access_denied$/i.test(p.error) && !p.errorCode ? "/acceso/?error=google_cancelado" : "/acceso/?error=google";
  if (!p.code || !deps.supabase) return "/acceso/?error=enlace";

  let exchange: { error: { message: string } | null };
  try {
    exchange = await deps.supabase.auth.exchangeCodeForSession(p.code);
  } catch {
    return "/acceso/?error=enlace";
  }
  if (exchange.error) return "/acceso/?error=enlace";

  return landAfterSession(next, { supabase: deps.supabase, sessionState: deps.sessionState, syncProfile: deps.syncProfile });
}

/**
 * Destino tras crear la sesión (canje del código aquí, verifyOtp en /auth/confirm/ y después /auth/continue/): segundo
 * factor, datos de empresa del alta, incorporación y `next` (ya validado con safeNext).
 */
export async function landAfterSession(next: string, deps: { supabase: Pick<CallbackSupabase, "from">; sessionState: CallbackDeps["sessionState"]; syncProfile?: CallbackDeps["syncProfile"] }): Promise<string> {
  const state = await deps.sessionState();
  // Sin usuario verificable tras el canje o la verificación, no se da por iniciada la sesión.
  if (!state) return "/acceso/?error=enlace";

  // Con un factor TOTP verificado la sesión nace en aal1: falta el desafío antes de ir al destino. La RLS exige aal2
  // para leer el perfil, así que ni se consulta (quien tiene 2FA ya tiene cuenta; /app/ lo llevará a la bienvenida si falta).
  if (state.blocked) return mfaChallengeUrl(next);

  // Los datos de empresa del formulario de alta viajan en los metadatos del usuario: se copian al perfil con la sesión del
  // propio titular (RLS). Es un trámite de cortesía: si falla, la bienvenida los vuelve a pedir.
  try {
    await deps.syncProfile?.(state.user);
  } catch {
    // silencioso
  }

  // Fuera de /app (p. ej. /recuperar/nueva/ de una recuperación) se respeta el destino: no entra en la plataforma.
  if (!isAppHome(next) && !isAppPath(next)) return next;
  // Perfil: lo crea el trigger de alta (también para Google). La aceptación de las condiciones (LEGAL-2) va ANTES que la
  // incorporación y que cualquier destino de /app: sin aceptación vigente (alta con Google, inicio de sesión, subida de
  // TERMS_VERSION) → /aceptar-condiciones/, que luego devuelve a este destino. Sin perfil legible, también (falla cerrado). Es una
  // comodidad del retorno: la guarda real está en requireSessionUser.
  const { data: profile } = await deps.supabase.from("profiles").select(`onboarding_step, ${LEGAL_PROFILE_COLUMNS}`).eq("id", state.user.id).maybeSingle();
  if (!hasCurrentAcceptance(profile)) return acceptTermsUrl(next);
  if (!isAppHome(next)) return next;
  return !profile || profile.onboarding_step !== ONBOARDING_DONE ? ONBOARDING : next;
}
