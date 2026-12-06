import type { ReactNode } from "react";
import { Logo } from "@/components/brand/logo";
import { Icon } from "@/components/ui/icon";
import { authCopy } from "@/content/platform/auth-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Marco de las pantallas de acceso: panel de confianza (solo escritorio) y tarjeta con el formulario. Paleta de marca
 * (coral, crema y tinta; D-066). El h1 es el título de la tarjeta; el panel lateral no lleva encabezados. El título se equilibra
 * (`text-balance`: sin huérfanas de una palabra) y con `spacious` (páginas públicas de la invitación) deja 24 px hasta el párrafo (N6).
 * La marca de agua del panel va ANCLADA abajo y recortada en su propio hueco (N8): ocupa solo el espacio que sobra bajo el texto, así que
 * en una tarjeta corta queda recortada o fuera y nunca pisa los puntos.
 */
export function AuthShell({ lang, title, lead, children, footer, testId, spacious = false }: { lang: PlatformLang; title: string; lead?: string; children: ReactNode; footer?: ReactNode; testId?: string; spacious?: boolean }) {
  const c = authCopy(lang).shell;
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-stretch lg:gap-0 lg:py-16">
      <aside className="bg-ink-900 text-cream-100 relative hidden flex-col rounded-l-[1.5rem] p-10 lg:flex" aria-label={c.asideLabel}>
        <div className="sticky top-8">
          <p className="text-coral-500 text-sm font-semibold tracking-[0.14em] uppercase">{c.kicker}</p>
          <p className="font-display mt-4 text-3xl leading-tight font-semibold">{c.headline}</p>
          <ul className="mt-8 space-y-4">
            {c.points.map((p) => (
              <li key={p} className="text-cream-100/90 flex gap-3">
                <span aria-hidden className="bg-cream-100/10 text-coral-500 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full">
                  <Icon name="check" className="size-4" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        {/* El recorte de la marca de agua va en su capa (no en el panel: con `overflow-hidden` el contenido sticky no seguiría la página): el hueco que
            sobra bajo el texto, hasta los bordes del panel. Con `min-h-0` y sin hueco no se ve nada. */}
        <div aria-hidden className="pointer-events-none relative -mx-10 -mb-10 mt-8 min-h-0 flex-1 overflow-hidden rounded-bl-[1.5rem]">
          <Logo variant="mark" tone="negative" className="absolute -right-16 -bottom-10 h-52 opacity-[0.08]" title="" />
        </div>
      </aside>
      <div data-testid={testId} className="border-sand-300 bg-cream-50 shadow-card rounded-card border p-6 sm:p-8 lg:rounded-l-none lg:rounded-r-[1.5rem]">
        <h1 className="font-display text-3xl font-semibold text-balance">{title}</h1>
        {lead && <p className={spacious ? "text-ink-700 mt-6" : "text-ink-700 mt-2"}>{lead}</p>}
        <div className="mt-7">{children}</div>
        {footer && <div className="border-sand-300 text-ink-700 mt-6 border-t pt-5 text-sm">{footer}</div>}
      </div>
    </div>
  );
}

/** Enlace de pie y de texto de las pantallas de acceso: subrayado, coral oscuro sobre crema (4,88:1). `inline-block py-1`: objetivo táctil de al menos 24 px (WCAG 2.2, 2.5.8). */
export const AUTH_LINK = "inline-block py-1 text-coral-600 hover:text-coral-700 font-semibold underline underline-offset-2";
