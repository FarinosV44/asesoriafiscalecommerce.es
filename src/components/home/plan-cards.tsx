import type { ReactNode } from "react";
import { Pill } from "@/components/app/ui/pill";
import { Icon } from "@/components/ui/icon";
import { planPriceText, plans, planText, type PlanLocale, type PlanTier } from "@/content/plans";

/** Estado de TODA la plataforma mientras está cerrada (D-069: no hay marcas por función). */
const PREPARING: Record<PlanLocale, string> = { es: "En preparación", en: "In preparation" };

/**
 * Tarjetas del adelanto de planes (portadas / y /en/ y /planes/). Sin marcas por función (D-069): todo lo que figura en una
 * tarjeta estará construido antes del lanzamiento y la puerta de lanzamiento lo comprueba (`npm run release:gate`). Lo único
 * que se dice del estado es el de la plataforma entera: cerrada, sus planes llevan «En preparación».
 */
export function PlanCards({ open, locale = "es", footer }: { open: boolean; locale?: PlanLocale; footer?: (plan: PlanTier) => ReactNode }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {plans.map((p) => {
        const price = planPriceText(p, locale);
        const text = planText(p, locale);
        const service = p.mode === "service";
        return (
          <li
            key={p.id}
            data-testid={`plan-${p.id}`}
            className={`flex flex-col rounded-[var(--radius-card)] border p-6 ${service ? "border-ink-900 bg-cream-50" : "border-sand-300 bg-cream-100"}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h3 className="font-display text-xl font-semibold">{text.name}</h3>
              {p.mode === "platform" && !open ? <Pill tone="info">{PREPARING[locale]}</Pill> : null}
            </div>
            <p className="text-ink-700 mt-1 text-[0.93rem] leading-snug">{text.audience}</p>
            <p className="mt-4">
              <span className="font-display block text-2xl leading-tight font-semibold tabular-nums">{price.amount}</span>
              <span className="text-ink-500 mt-0.5 block text-sm">{price.detail}</span>
            </p>
            <ul className="border-sand-300 mt-4 grid gap-2 border-t pt-4 text-[0.9rem]">
              {p.features.map((f, i) => (
                <li key={f.id} className="flex gap-2.5">
                  <Icon name="check" className="text-coral-700 mt-0.5 size-4 shrink-0" />
                  <span className="text-ink-700">{text.features[i]}</span>
                </li>
              ))}
            </ul>
            {footer ? <div className="mt-auto pt-5">{footer(p)}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}
