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
import { applyAccountFill, loadProfileChecked, type AccountFillClient, type ProfileCheckedReadClient } from "@/server/app/account-fill";
import { profileLabels } from "@/server/app/compliance-profile";
import { listMyEntities, type MembershipClient } from "@/server/app/entity";
import { accountFillPlan } from "@/server/app/entity-core";
import { isProfileComplete, markOnboardingDone, ONBOARDING_DONE, ONBOARDING_PATH, type ProfileWriteClient } from "@/server/app/profile";
import { requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: entityCopy(await platformLang()).onboarding.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Alta de la primera empresa (D4). `requireEntity` redirige aquí desde cualquier pestaña de /app/ mientras la persona no tenga
 * ninguna empresa (o le falten los datos de la cuenta). Exige sesión (con el 2FA superado si lo tiene) y condiciones aceptadas.
 * Con empresa propia (owner) ya creada no hay nada que pedir: se completan, si faltaban, los datos de la cuenta (solo los campos
 * vacíos, con escritura condicional) y se sigue al destino (`next`, validado con safeNext y nunca esta misma página). Una
 * pertenencia de otra clase (visor, miembro o admin de una empresa ajena) no aporta los datos de la cuenta: si faltan, se piden. Quien se registró con correo trae empresa, país y NIF-IVA: el formulario sale
 * rellenado y solo falta confirmarlo y contestar el perfil (que se puede saltar).
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const lang = await platformLang();
  const sp = await searchParams;
  const requested = safeNext(Array.isArray(sp.next) ? sp.next[0] : sp.next);
  const next = requested.startsWith(ONBOARDING_PATH) ? "/app/" : requested;
  // requireSessionUser exige también la aceptación vigente de las condiciones (LEGAL-2): la incorporación es parte de /app.
  const { supabase, user } = await requireSessionUser(`${ONBOARDING_PATH}${next === "/app/" ? "" : `?next=${encodeURIComponent(next)}`}`);
  // Un error de lectura no es «cuenta sin datos»: se propaga (error.tsx) en lugar de sobrescribir o de entrar en bucle.
  const read = async () => {
    const r = await loadProfileChecked(supabase as unknown as ProfileCheckedReadClient, user.id);
    if (!r.ok) throw new Error("profile_unavailable");
    return r.profile;
  };
  let profile = await read();
  if (!isProfileComplete(profile) && (await syncProfileFromSignup(supabase as unknown as ProfileSyncClient, user)) === "updated") {
    profile = await read();
  }
  // Un error de lectura no es «sin empresas»: se propaga (error.tsx) en lugar de ofrecer crear una duplicada.
  const entities = await listMyEntities(supabase as unknown as MembershipClient, user.id);
  if (isProfileComplete(profile)) {
    // Con cuenta completa y alguna empresa (la que sea) no hay nada que pedir.
    if (entities.length > 0) {
      if (profile?.onboarding_step !== ONBOARDING_DONE) await markOnboardingDone(supabase as unknown as ProfileWriteClient, user.id);
      redirect(next);
    }
  } else {
    // Los datos de la cuenta solo salen de una empresa propia: la pertenencia más antigua puede ser un asiento de visor en otra.
    const own = entities.find((e) => e.role === "owner");
    if (own) {
      const plan = accountFillPlan(profile, { name: own.legalName, country: own.country, vat: own.vatNumber });
      // Sin fila actualizada la guarda de /app/ volvería a mandar aquí: mejor un error que un bucle.
      if (!plan || !(await applyAccountFill(supabase as unknown as AccountFillClient, user.id, plan))) throw new Error("profile_unavailable");
      redirect(next);
    }
  }

  const c = entityCopy(lang);
  const viaGoogle = Array.isArray(user.app_metadata?.providers) && user.app_metadata.providers.includes("google");
  return (
    <AuthShell lang={lang} title={c.onboarding.title} lead={c.onboarding.lead} testId="onboarding">
      <SignedInAs lang={lang} email={user.email} note={viaGoogle ? appCopy(lang).onboarding.googleNote : undefined} />
      <div className="space-y-6">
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
