import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcceptTermsForm } from "@/components/auth/AcceptTermsForm";
import { AuthShell } from "@/components/auth/AuthShell";
import { authCopy } from "@/content/platform/auth-copy";
import { site } from "@/content/site";
import { acceptanceDestination, hasCurrentAcceptance } from "@/lib/auth/terms";
import { firstNext } from "@/lib/auth/next";
import { platformLang } from "@/lib/platform-i18n";
import { readLegalProfile, requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.accept.title, robots: { index: false, follow: false }, alternates: { canonical: "/aceptar-condiciones/" } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Fuera del layout de /app (que redirige aquí): exige sesión y, si ya consta la aceptación vigente, vuelve a la app (o a la ruta de
 * /app a la que iba, `?next=`, revalidada). Quien no ha aceptado la versión vigente de las condiciones (alta con Google, inicio de
 * sesión o subida de TERMS_VERSION) la acepta aquí; sin perfil legible se muestra el formulario (no hay bucle: la acción lo rechaza).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const { supabase, user } = await requireSessionUser("/aceptar-condiciones/", { allowPendingTerms: true });
  const next = acceptanceDestination(firstNext((await searchParams).next));
  const profile = await readLegalProfile(supabase, user.id);
  if (hasCurrentAcceptance(profile)) redirect(next);
  const c = authCopy(lang).accept;
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead}>
      <AcceptTermsForm lang={lang} email={user.email ?? null} contactEmail={site.email} needsPrivacy={!profile?.privacy_accepted_at} next={next} />
    </AuthShell>
  );
}
