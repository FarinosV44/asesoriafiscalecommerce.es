import type { Metadata } from "next";
import { headers } from "next/headers";
import { AccountCard } from "@/components/app/AccountCard";
import { AppNav, MobileMenu } from "@/components/app/AppNav";
import { Logo } from "@/components/brand/logo";
import { authCopy } from "@/content/platform/auth-copy";
import { appCopy } from "@/content/platform/app-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppSession } from "@/server/app/guard";
import { queueSessionEmails } from "@/server/email/account-emails";

export const metadata: Metadata = { robots: { index: false, follow: false, nocache: true } };

// La raíz de la plataforma ya renderiza por petición (`connection()`); lo dinámico aquí es la sesión.
export const dynamic = "force-dynamic";

/**
 * Marco del área privada: barra lateral en escritorio, menú desplegable en móvil, enlace para saltar al contenido y `<main>`.
 * Sesión, segundo factor y condiciones aceptadas se comprueban en el servidor (`requireAppSession`). El layout NO redirige a la
 * incorporación (no conoce la ruta y perdería el destino) y no se vuelve a ejecutar al navegar entre pestañas: cada página llama a
 * su propia guarda, que además exige los datos de empresa. La incorporación (`/app/bienvenida/`) queda fuera de este marco a
 * propósito, para que esa guarda no entre en bucle.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const lang = await platformLang();
  const { user, amr, sessionId, profile } = await requireAppSession("/app/");
  // Bienvenida (cuenta nueva) y aviso de inicio de sesión (sesión nueva), tras responder y sin IP: docs/EMAIL.md.
  queueSessionEmails({ lang, user, sessionId, amr, userAgent: (await headers()).get("user-agent") });
  const home = lang === "en" ? "/en/" : "/";
  const shell = appCopy(lang).shell;
  const account = <AccountCard lang={lang} email={user.email ?? ""} company={profile?.company_name ?? null} />;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
      <a href="#contenido" className="bg-ink-900 text-cream-50 sr-only z-[60] rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {authCopy(lang).common.skipToContent}
      </a>
      <header className="border-sand-300 bg-cream-50 sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b px-4 lg:hidden">
        {/* Enlace normal, no <Link>: sale de la raíz de la plataforma a la de la web pública (carga completa). */}
        <a href={home} aria-label={shell.homeLink} className="rounded-md">
          <Logo className="h-8" />
        </a>
        <MobileMenu lang={lang}>
          <AppNav lang={lang} />
          <div className="mt-6">{account}</div>
        </MobileMenu>
      </header>
      <aside className="border-sand-300 bg-cream-50 hidden border-r lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:overflow-y-auto">
        <div className="flex h-20 shrink-0 items-center px-6">
          <a href={home} aria-label={shell.homeLink} className="rounded-md">
            <Logo className="h-9" />
          </a>
        </div>
        <div className="flex-1 px-3 pt-2">
          <AppNav lang={lang} />
        </div>
        <div className="p-3">{account}</div>
      </aside>
      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl min-w-0 px-4 py-6 outline-none sm:px-8 sm:py-8 lg:px-10 lg:py-10">
        {children}
      </main>
    </div>
  );
}
