import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcceptTermsForm } from "@/components/auth/AcceptTermsForm";
import { AuthShell } from "@/components/auth/AuthShell";
import { authCopy } from "@/content/platform/auth-copy";
import { site } from "@/content/site";
import { platformLang } from "@/lib/platform-i18n";
import { requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.accept.title, robots: { index: false, follow: false }, alternates: { canonical: "/aceptar-condiciones/" } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/** Fuera del layout de /app (que redirige aquí): exige sesión y, si ya consta la aceptación, vuelve a la app. */
export default async function Page() {
  const lang = await platformLang();
  const { supabase, user } = await requireSessionUser("/aceptar-condiciones/");
  const { data } = await supabase.from("profiles").select("privacy_accepted_at").eq("id", user.id).maybeSingle();
  if (!data || data.privacy_accepted_at) redirect("/app/");
  const c = authCopy(lang).accept;
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead}>
      <AcceptTermsForm lang={lang} email={user.email ?? null} contactEmail={site.email} />
    </AuthShell>
  );
}
