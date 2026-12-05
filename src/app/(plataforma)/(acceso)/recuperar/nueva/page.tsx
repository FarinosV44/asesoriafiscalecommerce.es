import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/AuthShell";
import { NewPasswordForm } from "@/components/auth/PasswordForms";
import { authCopy } from "@/content/platform/auth-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.newPassword.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Destino del enlace de recuperación (`next` de /auth/confirm/ y de /auth/callback/): la sesión nace del enlace de un solo
 * uso. Sin sesión → /acceso/; con segundo factor pendiente → desafío y vuelta aquí. El cambio lo hace la acción de servidor
 * (que vuelve a comprobar la sesión).
 */
export default async function Page() {
  const lang = await platformLang();
  await requireSessionUser("/recuperar/nueva/");
  const c = authCopy(lang).newPassword;
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead}>
      <NewPasswordForm lang={lang} />
    </AuthShell>
  );
}
