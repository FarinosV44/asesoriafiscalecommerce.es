import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/auth/AuthShell";
import { NewPasswordForm } from "@/components/auth/PasswordForms";
import { SignedInAs } from "@/components/auth/SignedInAs";
import { authCopy } from "@/content/platform/auth-copy";
import { platformLang } from "@/lib/platform-i18n";
import { recentLinkSession } from "@/server/email/amr";
import { requireSessionUser } from "@/server/session";

export async function generateMetadata(): Promise<Metadata> {
  const c = authCopy(await platformLang());
  return { title: c.newPassword.title, robots: { index: false, follow: false } };
}

// Dinámica: lleva nonce de CSP por petición (src/proxy.ts) y lee la sesión.
export const dynamic = "force-dynamic";

/**
 * Destino del enlace de recuperación (`next` de /auth/confirm/ y de /auth/callback/): la sesión nace del enlace de un solo
 * uso. Sin sesión → /acceso/; con segundo factor pendiente → desafío y vuelta aquí; con una sesión que NO nació hace poco de un
 * enlace del correo (p. ej. de contraseña o de Google) → /recuperar/ (S2). Muestra con qué cuenta se ha entrado. El cambio lo
 * hace la acción de servidor (que vuelve a comprobar la sesión).
 */
export default async function Page() {
  const lang = await platformLang();
  // Recuperar la contraseña no entra en la plataforma: no exige la aceptación de las condiciones (la pide /app/ al entrar después).
  const { user, amr } = await requireSessionUser("/recuperar/nueva/", { allowPendingTerms: true });
  if (!recentLinkSession(amr, Date.now())) redirect("/recuperar/");
  const c = authCopy(lang).newPassword;
  return (
    <AuthShell lang={lang} title={c.title} lead={c.lead}>
      <SignedInAs lang={lang} email={user.email} />
      <NewPasswordForm lang={lang} />
    </AuthShell>
  );
}
