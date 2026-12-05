import { signOut } from "@/app/(plataforma)/actions";
import { LanguageSwitcher } from "@/components/auth/LanguageSwitcher";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { accountInitial } from "./initial";
import { AppIcon } from "./ui/icons";

/**
 * Bloque de cuenta del menú: empresa y correo, selector de idioma y «Cerrar sesión» (formulario con acción de servidor: funciona
 * sin JavaScript). Se pinta en la barra lateral y en el panel del menú móvil.
 */
export function AccountCard({ lang, email, company }: { lang: PlatformLang; email: string; company: string | null }) {
  const initial = accountInitial(company, email);
  const c = authCopy(lang);
  return (
    <div data-testid="account-card" className="bg-cream-100 border-sand-300 space-y-3 rounded-xl border p-3">
      <div className="flex items-center gap-3">
        <span aria-hidden className="bg-ink-900 text-cream-50 grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          {company && (
            <p className="text-ink-900 truncate text-sm leading-5 font-semibold" title={company}>
              {company}
            </p>
          )}
          <p className="text-ink-700 truncate text-sm leading-5" title={email} data-testid="account-email">
            {email}
          </p>
        </div>
      </div>
      <LanguageSwitcher lang={lang} />
      <form action={signOut} className="border-sand-300 border-t pt-2">
        <button type="submit" className="text-ink-700 hover:bg-cream-200 hover:text-ink-900 focus-visible:outline-coral-600 flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2" data-testid="sign-out">
          <AppIcon name="logout" className="size-4" />
          {c.signOutLabel}
        </button>
      </form>
    </div>
  );
}
