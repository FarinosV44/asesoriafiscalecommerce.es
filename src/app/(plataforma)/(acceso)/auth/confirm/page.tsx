import type { Metadata } from "next";
import { AUTH_LINK, AuthShell } from "@/components/auth/AuthShell";
import { ConfirmLinkButton } from "@/components/auth/ConfirmLinkButton";
import { FormAlert } from "@/components/ui/form";
import { authCopy } from "@/content/platform/auth-copy";
import { parseConfirmParams } from "@/lib/auth/confirm";
import { platformLang } from "@/lib/platform-i18n";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.confirm.pageTitle, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts, ruta estricta) y lee el enlace de la URL.
export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * Página intermedia del enlace de nuestros correos de acceso (`/auth/confirm/?token_hash=…&type=signup|recovery&next=…`).
 * NO verifica nada al cargar: un botón hace verifyOtp desde el navegador (ver src/lib/auth/confirm.ts y docs/EMAIL.md).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = authCopy(lang).confirm;
  const q = await searchParams;
  const p = parseConfirmParams({ tokenHash: first(q.token_hash), type: first(q.type), next: first(q.next) });
  if (!p.ok) {
    return (
      <AuthShell lang={lang} title={c.invalidTitle}>
        <div className="space-y-5">
          <FormAlert>{c.invalidText}</FormAlert>
          <p className="text-ink-700">
            <a className={AUTH_LINK} href="/acceso/">
              {c.signinLink}
            </a>{" "}
            ·{" "}
            <a className={AUTH_LINK} href="/recuperar/">
              {c.resetLink}
            </a>
          </p>
        </div>
      </AuthShell>
    );
  }
  const signup = p.type === "signup";
  return (
    <AuthShell lang={lang} title={signup ? c.signupTitle : c.recoveryTitle} lead={signup ? c.signupLead : c.recoveryLead}>
      <ConfirmLinkButton lang={lang} type={p.type} tokenHash={p.tokenHash} next={p.next} />
    </AuthShell>
  );
}
