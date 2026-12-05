import { LanguageSwitcher } from "@/components/auth/LanguageSwitcher";
import { Logo } from "@/components/brand/logo";
import { authCopy } from "@/content/platform/auth-copy";
import { platformLang } from "@/lib/platform-i18n";

/**
 * Marco de las pantallas de acceso: enlace para saltar al contenido, logotipo (vuelve a la web) y selector de idioma. Sin menú
 * comercial. La plataforma (/app) pone su propio marco; este solo envuelve acceso, registro, recuperación y confirmación.
 */
export default async function AccessLayout({ children }: { children: React.ReactNode }) {
  const lang = await platformLang();
  const c = authCopy(lang).common;
  return (
    <>
      <a href="#contenido" className="bg-ink-900 text-cream-50 sr-only z-[60] rounded-md px-4 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {c.skipToContent}
      </a>
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-5 sm:gap-4 sm:px-6">
        {/* Enlace normal, no <Link>: sale de la raíz de la plataforma a la de la web pública (carga completa). */}
        <a href={lang === "en" ? "/en/" : "/"} aria-label={c.backToSite} className="min-w-0 shrink rounded-md">
          {/* h-7 por debajo de sm: logotipo (mismo concepto) y selector caben en 320 px sin desbordar. */}
          <Logo className="h-7 sm:h-10" />
        </a>
        <LanguageSwitcher lang={lang} />
      </header>
      <main id="contenido">{children}</main>
    </>
  );
}
