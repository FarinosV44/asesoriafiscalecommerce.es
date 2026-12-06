import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

const SURFACE = {
  default: "border-sand-300 bg-cream-50",
  tint: "border-sand-300 bg-cream-200/70",
  accent: "border-coral-100 bg-coral-50/70",
  muted: "border-sand-300 bg-cream-100",
} as const;

export type CardSurface = keyof typeof SURFACE;

/**
 * Tarjeta: superficie con borde y sombra suave. Con `title` es una sección con su encabezado y acciones. Con `fill` ocupa toda la altura
 * de su celda de la rejilla (tarjetas en fila, misma altura) y el cuerpo es una columna que se estira: lo que lleve `mt-auto` (acciones)
 * queda pegado al borde inferior en todas las tarjetas de la fila.
 */
export function Card({ title, description, actions, children, surface = "default", padded = true, fill = false, className, actionsClassName, id, testId, headingLevel = 2 }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; surface?: CardSurface; padded?: boolean; fill?: boolean; className?: string; id?: string; testId?: string; headingLevel?: 2 | 3; /** Clases del contenedor de acciones (por defecto, auto-ancho); p. ej. `w-full sm:w-auto` para ocupar la fila en móvil. */ actionsClassName?: string }) {
  const H = `h${headingLevel}` as "h2" | "h3";
  const hid = id ? `${id}-h` : undefined;
  const hasHead = Boolean(title || actions);
  return (
    <section id={id} aria-labelledby={title && hid ? hid : undefined} data-testid={testId} className={cn("shadow-soft min-w-0 rounded-card border", fill && "flex h-full flex-col", SURFACE[surface], className)}>
      {hasHead && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            {title && (
              <H id={hid} className="text-lg leading-snug font-semibold sm:text-xl">
                {title}
              </H>
            )}
            {description && <p className="text-ink-700 mt-1 max-w-none sm:max-w-2xl">{description}</p>}
          </div>
          {actions && <div className={cn("flex flex-wrap gap-2", actionsClassName)}>{actions}</div>}
        </div>
      )}
      <div className={cn(fill && "flex flex-1 flex-col", padded ? cn("px-5 pb-5 sm:px-6 sm:pb-6", hasHead ? "pt-4" : "pt-5 sm:pt-6") : hasHead ? "pt-4" : undefined)}>{children}</div>
    </section>
  );
}
