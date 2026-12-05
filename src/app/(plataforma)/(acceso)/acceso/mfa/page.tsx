import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { MfaChallengeForm } from "@/components/auth/MfaChallengeForm";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { authCopy } from "@/content/platform/auth-copy";
import { mfaEnrolUrl } from "@/lib/auth/mfa-urls";
import { hasVerifiedTotp } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.mfa.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";


/**
 * Segundo paso tras la contraseña. El destino (`next`) se valida aquí con safeNext: solo rutas internas, así que no hay
 * redirección abierta. Sin sesión → /acceso/; sin factor activado → pantalla de activación; ya verificada (aal2) → directa al
 * destino. La contraseña de emergencia del backoffice y el requisito de código reciente hacia /admin llegan con la unidad del
 * superadmin (U8): aquí solo el desafío normal.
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
  if (state.aal === "aal2") redirect(next);
  const c = authCopy(lang).mfa;
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead}>
      <SignedInAs lang={lang} email={state.user.email} />
      <MfaChallengeForm lang={lang} next={next} enrolHref={mfaEnrolUrl(next)} />
    </AuthShell>
  );
}
