import type { ReactNode } from "react";
import { AppLink } from "./app-link";
import { AppIcon } from "./icons";

/** Cabecera de página: enlace de vuelta opcional, título, descripción y acciones. Un solo h1 por pantalla. */
export function PageHeader({ title, description, eyebrow, actions, back }: { title: ReactNode; description?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {back && (
          <p className="mb-2 text-sm">
            <AppLink href={back.href} className="text-ink-700 hover:text-ink-900 inline-flex min-h-8 items-center gap-1">
              <AppIcon name="arrowLeft" className="size-4" />
              {back.label}
            </AppLink>
          </p>
        )}
        {eyebrow && <p className="text-coral-600 mb-1.5 text-sm font-semibold">{eyebrow}</p>}
        <h1 className="wrap-anywhere text-[1.75rem] leading-[1.15] font-semibold tracking-[-0.025em] sm:text-[2rem]">{title}</h1>
        {description && <p className="text-ink-500 mt-2 max-w-2xl leading-relaxed">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3 sm:shrink-0">{actions}</div>}
    </header>
  );
}
