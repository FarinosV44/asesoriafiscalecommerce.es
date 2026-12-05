/**
 * «Continuar con Google» sobre Supabase Auth (OAuth con PKCE). Sin React ni Next: se prueba con un doble.
 * El navegador redirige a Google y Google a Supabase (`<proyecto>.supabase.co/auth/v1/callback`); Supabase vuelve a
 * `/auth/callback/?code=...&next=...`, donde el servidor canjea el código por la sesión (src/lib/auth/callback.ts).
 * Los mensajes salen del catálogo de la plataforma (src/content/platform/auth-copy.ts), en el idioma de la persona.
 */
import type { AuthCopy } from "@/content/platform/auth-copy";

/** El botón solo se muestra con NEXT_PUBLIC_AUTH_GOOGLE_ENABLED="true" (proveedor ya configurado en Supabase). */
export function googleAuthEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED === "true";
}

/** URL a la que Supabase devuelve al usuario. `next` ya validado con safeNext. Debe estar en las URL de redirección permitidas. */
export function callbackUrl(origin: string, next: string): string {
  return `${origin}/auth/callback/?next=${encodeURIComponent(next)}`;
}

/** Lo mínimo que usamos de `supabase.auth` (el cliente real lo cumple de forma estructural). */
export interface OAuthApi {
  signInWithOAuth(p: {
    provider: "google";
    options: { redirectTo: string; queryParams?: Record<string, string> };
  }): Promise<{ error: { message: string } | null }>;
}

/**
 * Inicia el flujo: el cliente guarda el verificador PKCE en una cookie y redirige el navegador a Google.
 * Devuelve true si no se ha podido empezar (si sale bien, la página ya se está yendo).
 */
export async function startGoogleSignIn(auth: OAuthApi, origin: string, next: string): Promise<{ failed: boolean }> {
  try {
    const { error } = await auth.signInWithOAuth({
      provider: "google",
      // select_account: no entra en silencio con la última cuenta de Google del navegador.
      options: { redirectTo: callbackUrl(origin, next), queryParams: { prompt: "select_account" } },
    });
    return { failed: Boolean(error) };
  } catch {
    return { failed: true };
  }
}

/** Códigos de /acceso/?error=... que escribe el callback. Un código desconocido no muestra nada. */
export const AUTH_ERROR_CODES = ["enlace", "google", "google_cancelado"] as const;

export function authErrorMessage(code: string | null | undefined, copy: Pick<AuthCopy, "urlErrors">): string | null {
  return code && (AUTH_ERROR_CODES as readonly string[]).includes(code) ? copy.urlErrors[code as (typeof AUTH_ERROR_CODES)[number]] : null;
}
