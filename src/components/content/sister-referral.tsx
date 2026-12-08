"use client";

import { Icon } from "@/components/ui/icon";
import { track } from "@/lib/analytics";
import { sisterLive, sisterUrl, type SisterPlace } from "@/lib/sister";
import { sister } from "@/content/site";
import { cn } from "@/lib/cn";

/**
 * Derivación contextual a Asesoría Fiscal Digital (D-044). Se usa solo donde hay necesidad real; nunca en el pie.
 * Marca separada: se presenta como despacho del mismo grupo, no como un servicio nuestro.
 * Medición: un evento agregado con el lugar, solo con consentimiento de analítica.
 */
export function SisterReferral({ place, title, text, linkLabel, path, className, newTabLabel = "se abre en una pestaña nueva" }: { place: SisterPlace; title?: string; text: string; linkLabel: string; path?: string; className?: string; newTabLabel?: string }) {
  if (!sisterLive) return null;
  return (
    <aside className={cn("border-sand-300 bg-cream-100 rounded-xl border p-4 sm:p-5", className)} data-testid="sister-referral" aria-label={title ?? sister.name}>
      {title ? <p className="font-display text-ink-900 font-semibold">{title}</p> : null}
      <p className={cn("text-ink-700 leading-relaxed", title ? "mt-1.5" : null)}>{text}</p>
      <a
        href={sisterUrl(place, path)}
        target="_blank"
        rel="noopener"
        onClick={() => track("sister_referral", { place })}
        className="text-coral-700 mt-2 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4"
      >
        {linkLabel}
        <Icon name="arrowRight" className="size-4 shrink-0" />
        <span className="sr-only"> ({newTabLabel})</span>
      </a>
    </aside>
  );
}
