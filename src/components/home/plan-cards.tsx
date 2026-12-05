import type { ReactNode } from "react";
import { Pill } from "@/components/app/ui/pill";
import { Icon } from "@/components/ui/icon";
import { featureStatus, featureStatusLabel, featureStatusLabelEn, planPriceText, plans, planText, type FeatureStatus, type PlanLocale, type PlanTier } from "@/content/plans";

/**
 * Tarjetas del adelanto de planes (portadas / y /en/). Regla de honestidad (D-057): el tic solo marca lo que existe hoy
 * («now») o lo que existe con la plataforma abierta («available»). Lo que está en preparación lleva un punto neutro y lo
 * de fases posteriores, un reloj y «(próximamente)». Los planes de la plataforma, con ella cerrada, llevan «En preparación».
 */
export function PlanCards({ open, locale = "es", footer }: { open: boolean; locale?: PlanLocale; footer?: (plan: PlanTier) => ReactNode }) {
  const labels = locale === "en" ? featureStatusLabelEn : featureStatusLabel;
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
              {p.mode === "platform" && !open ? <Pill tone="info">{labels.preparing}</Pill> : null}
            </div>
            <p className="text-ink-700 mt-1 text-[0.93rem] leading-snug">{text.audience}</p>
            <p className="mt-4">
              <span className="font-display block text-2xl leading-tight font-semibold tabular-nums">{price.amount}</span>
              <span className="text-ink-500 mt-0.5 block text-sm">{price.detail}</span>
            </p>
            <ul className="border-sand-300 mt-4 grid gap-2 border-t pt-4 text-[0.9rem]">
              {p.features.map((f, i) => {
                const st = featureStatus(f, open);
                // En los planes de la plataforma, «En preparación» ya va en la tarjeta; en Gestión se dice función a función.
                const note = st === "soon" || (st === "preparing" && service) ? labels[st].toLowerCase() : null;
                return (
                  <li key={f.label} data-status={st} className="flex gap-2.5">
                    <Bullet status={st} />
                    <span className={built(st) ? "text-ink-700" : "text-ink-500"}>
                      {text.features[i]}
                      {note ? <span> ({note})</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            {footer ? <div className="mt-auto pt-5">{footer(p)}</div> : null}
          </li>
        );
      })}
    </ul>
  );
}

const built = (st: FeatureStatus) => st === "now" || st === "available";

function Bullet({ status }: { status: FeatureStatus }) {
  if (built(status)) return <Icon name="check" className="text-coral-700 mt-0.5 size-4 shrink-0" />;
  if (status === "soon") return <Icon name="clock" className="text-ink-500 mt-0.5 size-4 shrink-0" />;
  return (
    <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center pt-1">
      <span className="border-ink-500 size-2 rounded-full border-[1.5px]" />
    </span>
  );
}
