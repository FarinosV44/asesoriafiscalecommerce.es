import type { Metadata } from "next";
import { AUTH_LINK, AuthShell } from "@/components/auth/AuthShell";
import { RequestResetForm } from "@/components/auth/PasswordForms";
import { authCopy } from "@/content/platform/auth-copy";
import { platformLang } from "@/lib/platform-i18n";
import { accessEmailMode } from "@/server/auth/access-live";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.reset.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts); una página estática no puede llevarlo.
export const dynamic = "force-dynamic";

export default async function Page() {
  const lang = await platformLang();
  const c = authCopy(lang).reset;
  return (
    <AuthShell
      lang={lang}
      title={c.title}
      lead={c.lead}
      footer={
        <>
          {c.footer[0]}{" "}
          <a className={AUTH_LINK} href="/acceso/">
            {c.footer[1]}
          </a>
        </>
      }
    >
      <RequestResetForm lang={lang} emailDelivery={accessEmailMode()} />
    </AuthShell>
  );
}
