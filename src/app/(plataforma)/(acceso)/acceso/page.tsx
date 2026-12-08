import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AUTH_LINK, AuthShell } from "@/components/auth/AuthShell";
import { authCopy } from "@/content/platform/auth-copy";
import { googleAuthEnabled } from "@/lib/auth/google";
import { firstNext, withNext } from "@/lib/auth/next";
import { platformLang } from "@/lib/platform-i18n";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { offerPrefillEmail } from "@/server/offers/prefill";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.signin.title, robots: { index: false, follow: false }, alternates: { canonical: "/acceso/" } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts); una página estática no puede llevarlo.
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = authCopy(lang).signin;
  const sp = await searchParams;
  const deleted = sp.cuenta === "borrada";
  const next = firstNext(sp.next);
  // Vuelta a una oferta: el correo del destinatario, precargado en el servidor (docs/OFFERS.md, O3).
  const prefill = await offerPrefillEmail(next);
  return (
    <AuthShell
      lang={lang}
      title={c.title}
      lead={c.lead}
      footer={
        <>
          {c.footer[0]}{" "}
          <a className={AUTH_LINK} href={withNext("/registro/", next)}>
            {c.footer[1]}
          </a>
        </>
      }
    >
      {deleted && (
        <p role="status" data-testid="cuenta-borrada" className="border-coral-100 bg-coral-50 text-ink-900 mb-4 rounded-lg border p-4">
          {c.deleted}
        </p>
      )}
      {isSupabaseConfigured() ? (
        <Suspense>
          <AuthForm lang={lang} mode="signin" googleEnabled={googleAuthEnabled()} initialEmail={prefill} />
        </Suspense>
      ) : (
        <p className="border-sand-300 bg-cream-100 text-ink-700 rounded-lg border p-4">{c.unavailable}</p>
      )}
    </AuthShell>
  );
}
