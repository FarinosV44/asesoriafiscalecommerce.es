import { NextResponse } from "next/server";
import { site } from "@/content/site";
import { DEFAULT_NEXT, landAfterSession, type CallbackSupabase } from "@/lib/auth/callback";
import { safeNext } from "@/lib/safe-next";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";

// Nunca estática ni cacheable: lee la sesión recién creada y puede escribir en el perfil del titular.
export const dynamic = "force-dynamic";

/**
 * Destino tras confirmar el correo con nuestro enlace (/auth/confirm/ verifica en el navegador y deja la sesión en cookies):
 * aquí el servidor ya la ve. Pasa el segundo factor si falta, copia al perfil los datos de empresa del alta y lleva a la
 * bienvenida (o a `next`, validado con safeNext). Solo toca la fila del propio usuario y solo columnas que siguen vacías: es
 * idempotente. Sin sesión → /acceso/?error=enlace.
 */
export async function GET(req: Request) {
  const next = safeNext(new URL(req.url).searchParams.get("next"), DEFAULT_NEXT);
  const supabase = await createSessionClient();
  const to = supabase
    ? await landAfterSession(next, {
        supabase: supabase as unknown as CallbackSupabase,
        sessionState: () => sessionMfaState(supabase),
        syncProfile: async (user) => void (await syncProfileFromSignup(supabase as unknown as ProfileSyncClient, user)),
      })
    : "/acceso/?error=enlace";
  const res = NextResponse.redirect(new URL(to, site.url));
  res.headers.set("Cache-Control", "no-store");
  return res;
}
