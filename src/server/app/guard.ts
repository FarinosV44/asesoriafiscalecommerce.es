import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { hasCurrentAcceptance } from "@/lib/auth/terms";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { readLegalProfile } from "@/server/auth/legal-profile";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";
import { requireSessionUser } from "@/server/session";
import { isProfileComplete, loadProfile, onboardingUrl, type ProfileReadClient, type ProfileRow } from "./profile";

/** Perfil del titular, una sola consulta por petición (layout y página lo piden a la vez). */
const profileOf = cache(async (supabase: ProfileReadClient, userId: string) => loadProfile(supabase, userId));

export interface AppUser {
  supabase: SupabaseClient;
  user: User;
  amr: unknown;
  sessionId: string | null;
  profile: ProfileRow | null;
}

/**
 * Marco del área privada (layout): sesión, segundo factor y aceptación vigente de las condiciones (LEGAL-2), todo en `requireSessionUser`
 * (la ÚNICA guarda: versión == TERMS_VERSION, declaración empresarial y política; falla cerrado), y perfil cargado. NO redirige a la incorporación: el layout no conoce la ruta pedida y perdería el destino; eso lo hace la guarda
 * de cada página (`requireAppUser`), que sí lo sabe. Tampoco basta con el layout: no se vuelve a ejecutar al navegar entre pestañas.
 */
export async function requireAppSession(next = "/app/"): Promise<AppUser> {
  const { supabase, user, amr, sessionId } = await requireSessionUser(next);
  const profile = await profileOf(supabase as unknown as ProfileReadClient, user.id);
  return { supabase, user, amr, sessionId, profile };
}

/**
 * Guarda de toda página de `/app/` (salvo la incorporación): lo de `requireAppSession` y datos de empresa completos. Quien entró
 * con Google no los aporta: antes de redirigir se intenta copiar los del alta (`user_metadata`); si siguen faltando, va a
 * `/app/bienvenida/` con el destino. Los datos siguen protegidos por RLS.
 */
export async function requireAppUser(next: string): Promise<AppUser> {
  const s = await requireAppSession(next);
  let { profile } = s;
  if (!isProfileComplete(profile) && (await syncProfileFromSignup(s.supabase as unknown as ProfileSyncClient, s.user)) === "updated") {
    profile = await loadProfile(s.supabase as unknown as ProfileReadClient, s.user.id);
  }
  if (!isProfileComplete(profile)) redirect(onboardingUrl(next));
  return { ...s, profile };
}

declare const acceptedSessionBrand: unique symbol;
/**
 * Sesión verificada (segundo factor) Y con las condiciones vigentes aceptadas. Tipo MARCADO (I1, auditoría TEAM-UI): solo `verifiedAcceptedSession`
 * lo produce, así que una función que lo pida (p. ej. `requireEntityAccessFor`) no puede recibir por error la sesión de `verifiedSession` ni un
 * objeto armado a mano: el compilador lo rechaza. El tipo solo protege en compilación (un `as` lo esquiva), así que además cada sesión que
 * produce `verifiedAcceptedSession` queda en un `WeakSet` PRIVADO y `isAcceptedSession` lo comprueba en EJECUCIÓN (`requireEntityAccessFor`).
 */
export type AcceptedSession = { supabase: SupabaseClient; user: User } & { readonly [acceptedSessionBrand]: true };

const issuedAcceptedSessions = new WeakSet<object>();

/** ¿La produjo `verifiedAcceptedSession` en este proceso? Un objeto forjado con un cast da false. */
export function isAcceptedSession(s: unknown): s is AcceptedSession {
  return typeof s === "object" && s !== null && issuedAcceptedSessions.has(s);
}

/** Sesión verificada para una acción de servidor: sin redirigir (la acción devuelve un mensaje). Null sin sesión o con el 2FA pendiente. */
export async function verifiedSession(): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const supabase = await createSessionClient();
  if (!supabase) return null;
  const state = await sessionMfaState(supabase);
  return state && !state.blocked ? { supabase, user: state.user } : null;
}

/**
 * `verifiedSession` y, además, la aceptación vigente de las condiciones (el mismo criterio que `requireSessionUser`: `hasCurrentAcceptance`):
 * una acción de servidor se puede invocar sin pasar por la página, así que no puede dar por buena una sesión que la página habría
 * desviado a /aceptar-condiciones/. FALLA CERRADO: sin perfil, con un error de lectura o con una versión que no es TERMS_VERSION → null.
 */
export async function verifiedAcceptedSession(): Promise<AcceptedSession | null> {
  const s = await verifiedSession();
  if (!s) return null;
  if (!hasCurrentAcceptance(await readLegalProfile(s.supabase, s.user.id))) return null;
  // Congelada ANTES de marcarla: nadie puede cambiar `user` ni `supabase` de una sesión ya marcada (la identidad con la que una acción lee las pertenencias).
  const accepted = Object.freeze(s) as AcceptedSession;
  issuedAcceptedSessions.add(accepted);
  return accepted;
}
