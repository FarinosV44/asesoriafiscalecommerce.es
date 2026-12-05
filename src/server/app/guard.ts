import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";
import { requirePrivacyAccepted, requireSessionUser } from "@/server/session";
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
 * Marco del área privada (layout): sesión y segundo factor (`requireSessionUser`), condiciones aceptadas (`requirePrivacyAccepted`)
 * y perfil cargado. NO redirige a la incorporación: el layout no conoce la ruta pedida y perdería el destino; eso lo hace la guarda
 * de cada página (`requireAppUser`), que sí lo sabe. Tampoco basta con el layout: no se vuelve a ejecutar al navegar entre pestañas.
 */
export async function requireAppSession(next = "/app/"): Promise<AppUser> {
  const { supabase, user, amr, sessionId } = await requireSessionUser(next);
  await requirePrivacyAccepted(supabase, user.id);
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

/** Sesión verificada para una acción de servidor: sin redirigir (la acción devuelve un mensaje). Null sin sesión o con el 2FA pendiente. */
export async function verifiedSession(): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const supabase = await createSessionClient();
  if (!supabase) return null;
  const state = await sessionMfaState(supabase);
  return state && !state.blocked ? { supabase, user: state.user } : null;
}

/**
 * `verifiedSession` y, además, las condiciones aceptadas, como exigen las páginas de /app/ (`requirePrivacyAccepted`): una acción de
 * servidor se puede invocar sin pasar por la página, así que no puede dar por buena una sesión que la página habría desviado a
 * /aceptar-condiciones/. Sin perfil se admite (igual que en la página: la incorporación lo resuelve). Null si no se cumple.
 */
export async function verifiedAcceptedSession(): Promise<{ supabase: SupabaseClient; user: User } | null> {
  const s = await verifiedSession();
  if (!s) return null;
  const { data } = await s.supabase.from("profiles").select("privacy_accepted_at").eq("id", s.user.id).maybeSingle();
  return data && !data.privacy_accepted_at ? null : s;
}
