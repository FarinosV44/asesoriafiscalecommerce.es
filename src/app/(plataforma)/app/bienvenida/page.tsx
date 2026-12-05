import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/(plataforma)/actions";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { CompanyProfileForm } from "@/components/app/CompanyProfileForm";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";
import { isProfileComplete, loadProfile, markOnboardingDone, ONBOARDING_DONE, ONBOARDING_PATH, type ProfileReadClient, type ProfileWriteClient } from "@/server/app/profile";
import { requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).onboarding.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Incorporación: quien entró con Google no aporta empresa, país ni NIF-IVA (los pide el alta con correo). `requireAppUser` redirige
 * aquí desde cualquier pestaña de /app/ mientras falten. Exige sesión (con el 2FA superado si lo tiene) y condiciones aceptadas;
 * si el perfil ya está completo, sigue al destino (`next`, validado con safeNext y nunca esta misma página).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const requested = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const next = requested.startsWith(ONBOARDING_PATH) ? "/app/" : requested;
  // requireSessionUser exige también la aceptación vigente de las condiciones (LEGAL-2): la incorporación es parte de /app.
  const { supabase, user } = await requireSessionUser(`${ONBOARDING_PATH}${next === "/app/" ? "" : `?next=${encodeURIComponent(next)}`}`);
  let profile = await loadProfile(supabase as unknown as ProfileReadClient, user.id);
  if (!isProfileComplete(profile) && (await syncProfileFromSignup(supabase as unknown as ProfileSyncClient, user)) === "updated") {
    profile = await loadProfile(supabase as unknown as ProfileReadClient, user.id);
  }
  // Con empresa y país (alta con correo: los trae el formulario) no hay nada que pedir: se cierra la incorporación y se sigue.
  if (isProfileComplete(profile)) {
    if (profile?.onboarding_step !== ONBOARDING_DONE) await markOnboardingDone(supabase as unknown as ProfileWriteClient, user.id);
    redirect(next);
  }

  const c = appCopy(lang).onboarding;
  const viaGoogle = Array.isArray(user.app_metadata?.providers) && user.app_metadata.providers.includes("google");
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead} testId="onboarding">
      <SignedInAs lang={lang} email={user.email} />
      <div className="space-y-6">
        {viaGoogle && <p className="text-ink-700 text-sm">{c.googleNote}</p>}
        <CompanyProfileForm lang={lang} mode="onboarding" next={next} initial={{ fullName: profile?.full_name ?? null, companyName: profile?.company_name ?? null, country: profile?.country_of_establishment ?? null, vatNumber: profile?.vat_number ?? null }} />
      </div>
      <form action={signOut} className="border-sand-300 mt-6 border-t pt-5 text-sm">
        <button type="submit" className="text-coral-600 hover:text-coral-700 min-h-11 font-semibold underline underline-offset-2">
          {c.signOut}
        </button>
      </form>
    </AuthShell>
  );
}
