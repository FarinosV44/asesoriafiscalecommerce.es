import { NextResponse } from "next/server";
import { site } from "@/content/site";
import { resolveAuthCallback, type CallbackSupabase } from "@/lib/auth/callback";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";

// Nunca estática ni cacheable: canjea un código de un solo uso y fija cookies de sesión.
export const dynamic = "force-dynamic";

/**
 * Retorno de Supabase Auth: OAuth de Google y enlaces de correo (PKCE). Canjea el código, valida `next` (solo rutas
 * internas), respeta el segundo factor, copia los datos de empresa del alta al perfil y lleva a la incorporación a quien aún
 * no la ha hecho. No registra la URL ni el código; la respuesta no se cachea (el Referrer-Policy global del sitio ya limita
 * el Referer al origen). La aceptación de las condiciones no se registra aquí: quien no tiene la versión vigente (alta con Google,
 * inicio de sesión, subida de TERMS_VERSION) aterriza en /aceptar-condiciones/ (landAfterSession) y la guarda de servidor de /app
 * (requireSessionUser) lo vuelve a exigir.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const supabase = await createSessionClient();
  const to = await resolveAuthCallback(
    { code: url.searchParams.get("code"), next: url.searchParams.get("next"), error: url.searchParams.get("error"), errorCode: url.searchParams.get("error_code") },
    {
      supabase: supabase as unknown as CallbackSupabase | null,
      sessionState: async () => (supabase ? sessionMfaState(supabase) : null),
      syncProfile: async (user) => {
        if (supabase) await syncProfileFromSignup(supabase as unknown as ProfileSyncClient, user);
      },
    },
  );
  const res = NextResponse.redirect(new URL(to, site.url));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
