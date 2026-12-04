import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "./app-link";
import { AppIcon } from "./icons";

export interface FilterChip {
  /** «Tipo: Servicios». */
  label: string;
  /** Enlace que quita solo este filtro. */
  removeHref: string;
}

/**
 * Barra de filtros: un formulario GET (funciona sin scripts, se puede enlazar y el botón Atrás lo respeta) con los
 * campos que se le pasen (PremiumSelect con `submitOnChange`, búsqueda…), el botón «Aplicar» y, debajo, un chip por
 * filtro activo con su enlace para quitarlo y «Quitar todos».
 */
export function FilterBar({ action, label, children, chips = [], resetHref, submitLabel = "Aplicar", hideSubmit = false }: { action: string; label: string; children: ReactNode; chips?: readonly FilterChip[]; resetHref?: string; submitLabel?: string; hideSubmit?: boolean }) {
  return (
    <div className="border-sand-300 bg-cream-50 shadow-soft rounded-card border p-4 sm:p-5">
      <form method="get" action={action} role="search" aria-label={label} className="grid gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end">
        {children}
        {!hideSubmit && (
          <button type="submit" className={buttonClasses({ variant: "ghost", className: "min-h-12 sm:col-span-2 lg:col-span-1" })}>
            <AppIcon name="filter" className="size-4" />
            {submitLabel}
          </button>
        )}
      </form>
      {chips.length > 0 && (
        <ul className="mt-4 flex flex-wrap items-center gap-2" aria-label="Filtros activos">
          {chips.map((c) => (
            <li key={c.label}>
              <AppLink href={c.removeHref} aria-label={`Quitar el filtro ${c.label}`} className="border-sand-300 bg-cream-200 text-ink-900 hover:border-ink-700 inline-flex min-h-9 items-center gap-1.5 rounded-pill border px-3 text-sm font-semibold">
                {c.label}
                <AppIcon name="close" className="size-3.5" strokeWidth={2.4} />
              </AppLink>
            </li>
          ))}
          {resetHref && (
            <li>
              <AppLink href={resetHref} className="text-ink-700 hover:text-ink-900 inline-flex min-h-9 items-center px-2 text-sm font-medium underline underline-offset-2">
                Quitar todos
              </AppLink>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

/** Campo de búsqueda de texto para una FilterBar. */
export function SearchField({ name, label, defaultValue = "", placeholder }: { name: string; label: string; defaultValue?: string; placeholder?: string }) {
  return (
    <div className="min-w-0 sm:col-span-2 lg:min-w-64 lg:flex-1">
      <label htmlFor={`f-${name}`} className="form-label">
        {label}
      </label>
      <div className="relative">
        <AppIcon name="search" className="text-ink-500 pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2" />
        <input id={`f-${name}`} type="search" name={name} defaultValue={defaultValue} placeholder={placeholder} maxLength={80} autoComplete="off" className="form-input pl-10" />
      </div>
    </div>
  );
}
