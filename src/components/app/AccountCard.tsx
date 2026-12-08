import { signOut } from "@/app/(plataforma)/actions";
import { LanguageSwitcher } from "@/components/auth/LanguageSwitcher";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { accountInitial } from "./initial";
import { AppLink } from "./ui/app-link";
import { AppIcon } from "./ui/icons";

/** Plan efectivo de la cuenta para la píldora: nombre ya traducido, título para el nombre accesible y si es el gratuito. */
export interface AccountPlan {
  label: string;
  title: string;
  free: boolean;
}

/**
 * Bloque de cuenta del menú: avatar con la inicial, empresa, correo y plan efectivo (la píldora lleva a «Plan y facturas»),
 * selector de idioma y «Cerrar sesión» (formulario con acción de servidor: funciona sin JavaScript). Se pinta al pie de la barra
 * lateral y en el panel del menú móvil. Sin foto de Google: la CSP no admite imágenes de otros orígenes (img-src 'self' data: blob:)
 * y abrirla sería una decisión de seguridad del propietario; la inicial es siempre la imagen de la cuenta.
 *
 * `variant`: «sidebar» (barra lateral de 17 rem, con poco alto: idioma y salir en una sola fila, salir solo con icono y nombre
 * accesible) o «drawer» (panel del menú móvil, con sitio de sobra: salir con texto visible).
 */
export function AccountCard({ lang, email, company, plan = null, variant = "sidebar" }: { lang: PlatformLang; email: string; company: string | null; plan?: AccountPlan | null; variant?: "sidebar" | "drawer" }) {
  const compact = variant === "sidebar";
  const initial = accountInitial(company, email);
  const c = authCopy(lang);
  return (
    <div data-testid="account-card" className="space-y-2">
      <div className="flex items-start gap-3 px-1 pt-1">
        <span aria-hidden className="bg-coral-50 text-coral-700 border-coral-100 grid size-10 shrink-0 place-items-center rounded-full border text-base font-semibold">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          {company && (
            <p className="text-ink-900 truncate text-[0.9375rem] leading-5 font-semibold" title={company}>
              {company}
            </p>
          )}
          <p className="text-ink-500 truncate text-[0.8125rem] leading-5" title={email} data-testid="account-email">
            {email}
          </p>
          {plan && (
            <AppLink
              href="/app/plan/"
              data-testid="plan-pill"
              aria-label={`${plan.title}: ${plan.label}`}
              title={plan.label}
              className={`focus-visible:outline-coral-600 mt-1.5 inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-xs leading-4 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${plan.free ? "bg-cream-200 text-ink-700 border-sand-300 hover:bg-cream-100" : "bg-ink-900 text-cream-50 border-ink-900 hover:bg-ink-700"}`}
            >
              <span className="truncate">{plan.label}</span>
            </AppLink>
          )}
        </div>
      </div>
      <div className={compact ? "flex items-center justify-between gap-2" : "space-y-2"}>
        <LanguageSwitcher lang={lang} />
        <form action={signOut} className={compact ? "shrink-0" : undefined}>
          <button
            type="submit"
            title={compact ? c.signOutLabel : undefined}
            className={`text-ink-700 hover:bg-cream-200 hover:text-ink-900 focus-visible:outline-coral-600 flex items-center rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${compact ? "size-11 justify-center" : "min-h-11 w-full gap-2.5 px-3 text-[0.9375rem]"}`}
            data-testid="sign-out"
          >
            <AppIcon name="logout" className="text-ink-500 size-[1.125rem]" />
            <span className={compact ? "sr-only" : undefined}>{c.signOutLabel}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
