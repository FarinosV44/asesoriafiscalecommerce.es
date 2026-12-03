import { cn } from "@/lib/cn";
import { AppLink } from "./app-link";

export interface TabItem {
  href: string;
  label: string;
  /** Identificador para marcar la pestaña activa. */
  id: string;
}

/**
 * Pestañas de navegación entre páginas hermanas (cada una es su propia ruta: se puede enlazar y funciona sin scripts).
 * La activa lleva `aria-current="page"`. Cada pantalla define sus propias pestañas (`TabItem[]`).
 */
export function RouteTabs({ label, items, current }: { label: string; items: readonly TabItem[]; current: string }) {
  return (
    <nav aria-label={label}>
      <ul className="bg-paper-200 rounded-card inline-flex max-w-full flex-wrap gap-1 p-1">
        {items.map((t) => {
          const active = t.id === current;
          return (
            <li key={t.id}>
              <AppLink
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn("rounded-control flex min-h-10 items-center px-4 text-[0.95rem] font-semibold transition-colors", active ? "bg-paper-50 text-ink-900 shadow-soft" : "text-ink-700 hover:text-ink-900")}
              >
                {t.label}
              </AppLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
