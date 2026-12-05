import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { MfaEnrollForm } from "@/components/auth/MfaEnrollForm";
import { authCopy } from "@/content/platform/auth-copy";
import { hasVerifiedTotp, mfaChallengeUrl } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.mfa.enrolTitle, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Activación del segundo factor (TOTP). Exige sesión; si ya hay un factor verificado, lleva al desafío (o al destino si la
 * sesión ya es aal2). El destino (`next`) se valida con safeNext. Quien lo tiene activado desde los ajustes de seguridad
 * (/app/ajustes/seguridad/, unidad del área privada) puede reutilizar `MfaEnrollForm`.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const next = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const supabase = await createSessionClient();
  if (!supabase) redirect("/acceso/");
  const state = await sessionMfaState(supabase);
  if (!state) redirect(`/acceso/?next=${encodeURIComponent(next)}`);
  if (hasVerifiedTotp(state.user.factors)) redirect(state.aal === "aal2" ? next : mfaChallengeUrl(next));
  const c = authCopy(lang).mfa;
  return (
    <AuthShell lang={lang} title={c.enrolTitle} lead={c.enrolLead}>
      <MfaEnrollForm lang={lang} next={next} />
    </AuthShell>
  );
}
