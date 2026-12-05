import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signOut } from "@/app/(plataforma)/actions";
import { AuthShell } from "@/components/auth/AuthShell";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { EntityForm } from "@/components/app/EntityForm";
import { appCopy } from "@/content/platform/app-copy";
import { entityCopy } from "@/content/platform/entity-copy";
import { plansHref } from "@/lib/platform";
import { platformLang } from "@/lib/platform-i18n";
import { safeNext } from "@/lib/safe-next";
import { syncProfileFromSignup, type ProfileSyncClient } from "@/server/auth/profile-sync";
import { profileLabels } from "@/server/app/compliance-profile";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { accountPatchFromCompany } from "@/server/app/entity-core";
import { isProfileComplete, loadProfile, markOnboardingDone, ONBOARDING_DONE, ONBOARDING_PATH, type ProfileReadClient, type ProfileWriteClient } from "@/server/app/profile";
import { requirePrivacyAccepted, requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: entityCopy(await platformLang()).onboarding.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Alta de la primera empresa (D4). `requireEntity` redirige aquí desde cualquier pestaña de /app/ mientras la persona no tenga
 * ninguna empresa (o le falten los datos de la cuenta). Exige sesión (con el 2FA superado si lo tiene) y condiciones aceptadas.
 * Con empresa ya creada no hay nada que pedir: se completan, si faltaban, los datos de la cuenta y se sigue al destino (`next`,
 * validado con safeNext y nunca esta misma página). Quien se registró con correo trae empresa, país y NIF-IVA: el formulario sale
 * rellenado y solo falta confirmarlo y contestar el perfil (que se puede saltar).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const requested = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const next = requested.startsWith(ONBOARDING_PATH) ? "/app/" : requested;
  const { supabase, user } = await requireSessionUser(`${ONBOARDING_PATH}${next === "/app/" ? "" : `?next=${encodeURIComponent(next)}`}`);
  await requirePrivacyAccepted(supabase, user.id);
  let profile = await loadProfile(supabase as unknown as ProfileReadClient, user.id);
  if (!isProfileComplete(profile) && (await syncProfileFromSignup(supabase as unknown as ProfileSyncClient, user)) === "updated") {
    profile = await loadProfile(supabase as unknown as ProfileReadClient, user.id);
  }
  // Un error de lectura no es «sin empresas»: se propaga (error.tsx) en lugar de ofrecer crear una duplicada.
  const entities = await listMyEntities(supabase as unknown as MembershipClient, user.id);
  const first = entities[0];
  if (first) {
    if (!isProfileComplete(profile)) {
      const { data, error } = await supabase.from("profiles").update(accountPatchFromCompany({ name: first.legalName, country: first.country, vat: first.vatNumber })).eq("id", user.id).select("id");
      // Sin fila actualizada la guarda de /app/ volvería a mandar aquí: mejor un error que un bucle.
      if (error || !data?.length) throw new Error("profile_unavailable");
    } else if (profile?.onboarding_step !== ONBOARDING_DONE) {
      await markOnboardingDone(supabase as unknown as ProfileWriteClient, user.id);
    }
    redirect(next);
  }

  const c = entityCopy(lang);
  const viaGoogle = Array.isArray(user.app_metadata?.providers) && user.app_metadata.providers.includes("google");
  return (
    <AuthShell lang={lang} title={c.onboarding.title} lead={c.onboarding.lead} testId="onboarding">
      <SignedInAs lang={lang} email={user.email} />
      <div className="space-y-6">
        {viaGoogle && <p className="text-ink-700 text-sm">{appCopy(lang).onboarding.googleNote}</p>}
        <EntityForm
          lang={lang}
          mode="onboarding"
          next={next}
          initial={{ legalName: profile?.company_name ?? null, country: profile?.country_of_establishment ?? null, vatNumber: profile?.vat_number ?? null }}
          labels={profileLabels(lang)}
          plansHref={plansHref(lang)}
        />
      </div>
      <form action={signOut} className="border-sand-300 mt-6 border-t pt-5 text-sm">
        <button type="submit" className="text-coral-600 hover:text-coral-700 min-h-11 font-semibold underline underline-offset-2">
          {appCopy(lang).onboarding.signOut}
        </button>
      </form>
    </AuthShell>
  );
}
