import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/(plataforma)/actions";
import { AuthShell } from "@/components/auth/AuthShell";
import { MfaChallengeForm } from "@/components/auth/MfaChallengeForm";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { buttonClasses } from "@/components/ui/button";
import { authCopy } from "@/content/platform/auth-copy";
import { mfaEnrolUrl } from "@/lib/auth/mfa-urls";
import { hasVerifiedTotp, totpFresh } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { isAdminAreaPath } from "@/lib/security/private-paths";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { ADMIN_STRONG_AUTH_MAX_AGE_S } from "@/server/admin/access";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.mfa.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Segundo paso tras la contraseña. El destino (`next`) se valida aquí con safeNext: solo rutas internas, así que no hay
 * redirección abierta. Sin sesión → /acceso/; sin factor activado → pantalla de activación; ya verificada → directa al
 * destino. «Verificada» es aal2 y, si el destino es /admin, además con un TOTP de hace ≤ 12 h (la misma regla que
 * requireAdmin()): sin esa condición, un administrador aal2 con el código caducado rebotaría para siempre entre la guarda y
 * esta pantalla. Al verificar de nuevo, Supabase añade un `totp` con marca de tiempo nueva al amr y la guarda lo acepta.
 * No se porta la contraseña de emergencia de AFD (docs/PLATFORM-PORT.md, U8).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const next = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const supabase = await createSessionClient();
  if (!supabase) redirect("/acceso/");
  const state = await sessionMfaState(supabase);
  if (!state) redirect(`/acceso/?next=${encodeURIComponent(next)}`);
  if (!hasVerifiedTotp(state.user.factors)) redirect(mfaEnrolUrl(next));
  const toAdmin = isAdminAreaPath(next);
  const fresh = state.aal === "aal2" && (!toAdmin || totpFresh(state.amr, Math.floor(Date.now() / 1000), ADMIN_STRONG_AUTH_MAX_AGE_S));
  if (fresh) redirect(next);
  const copy = authCopy(lang);
  return (
    <AuthShell
      lang={lang}
      title={copy.mfa.title}
      lead={copy.mfa.lead}
      footer={
        // Quien no tiene el código a mano (o queda bloqueado) puede cerrar la sesión.
        <form action={signOut}>
          <button type="submit" className={buttonClasses({ variant: "ghost" })}>
            {copy.signOutLabel}
          </button>
        </form>
      }
    >
      <SignedInAs lang={lang} email={state.user.email} />
      <MfaChallengeForm lang={lang} next={next} enrolHref={mfaEnrolUrl(next)} />
    </AuthShell>
  );
}
