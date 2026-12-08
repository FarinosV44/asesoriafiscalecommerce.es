"use client";

import { useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

const noopSubscribe = () => () => {};

export type TopicPill = { id: string; label: string; count: number };

type Copy = { groupLabel: string; all: string; statusOne: string; statusMany: string; empty: string; showAll: string };

/**
 * Filtro por tema del índice del blog. Mejora progresiva: todas las tarjetas están en el HTML del servidor y los filtros solo las
 * ocultan (sin URL nuevas, sin contenido duplicado). Antes de hidratar, la fila se reserva en blanco (misma altura, sin salto de
 * diseño) en lugar de mostrar botones que aún no funcionan. El estado se anuncia con `role="status"`.
 */
export function TopicFilter({ topics, total, targetId, copy }: { topics: TopicPill[]; total: number; targetId: string; copy: Copy }) {
  const [active, setActive] = useState("all");
  const [visible, setVisible] = useState(total);
  // Antes de hidratar no hay manejadores: la fila queda invisible pero ocupa su sitio (false en el servidor, true en el navegador).
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);

  const apply = (id: string) => {
    const root = document.getElementById(targetId);
    if (!root) return;
    let n = 0;
    for (const el of root.querySelectorAll<HTMLElement>("[data-topic]")) {
      const show = id === "all" || el.dataset.topic === id;
      el.hidden = !show;
      if (show) n++;
    }
    // Lo que no es una tarjeta (la banda de la serie) se oculta mientras haya un tema activo: no es de ningún tema.
    for (const el of root.querySelectorAll<HTMLElement>("[data-hide-on-filter]")) el.hidden = id !== "all";
    setActive(id);
    setVisible(n);
  };

  const status = visible === 1 ? copy.statusOne : copy.statusMany.replace("{n}", String(visible));

  return (
    <div className="min-h-11">
      <div className={cn(!ready && "invisible")}>
        <div
          role="group"
          aria-label={copy.groupLabel}
          className="-mx-4 flex scroll-px-4 snap-x gap-2 overflow-x-auto px-4 pb-2 max-sm:[mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          {[{ id: "all", label: copy.all, count: total }, ...topics].map((t) => {
            const on = active === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                onClick={() => apply(t.id)}
                className={cn(
                  "rounded-pill inline-flex min-h-11 shrink-0 snap-start items-center gap-2 px-4 text-[0.95rem] font-semibold whitespace-nowrap transition-colors motion-reduce:transition-none",
                  on ? "bg-ink-900 text-cream-50" : "text-ink-900 ring-sand-500 hover:bg-cream-200 ring-1 ring-inset",
                )}
              >
                {t.label}
                <span className={cn("text-sm font-medium tabular-nums", on ? "text-cream-200" : "text-ink-500")}>{t.count}</span>
              </button>
            );
          })}
        </div>
        <p role="status" className="text-ink-500 mt-3 text-sm">
          {status}
        </p>
        {visible === 0 ? (
          <p className="text-ink-700 mt-4">
            {copy.empty}{" "}
            <button type="button" onClick={() => apply("all")} className="text-coral-700 font-semibold underline underline-offset-4">
              {copy.showAll}
            </button>
          </p>
        ) : null}
      </div>
    </div>
  );
}
