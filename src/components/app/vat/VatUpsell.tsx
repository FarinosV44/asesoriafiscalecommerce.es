import { vatCopy } from "@/content/platform/vat-copy";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";
import { AppIcon } from "../ui/icons";

/**
 * Lo que ve quien no tiene el derecho `estimacion_iva` en su plan: qué añade Control y cómo verlo. No lee ni enseña ventas (el servidor
 * ni siquiera las pide).
 */
export function VatUpsell({ lang }: { lang: PlatformLang }) {
  const c = vatCopy(lang).upsell;
  return (
    <Card testId="vat-upsell" title={c.title} description={c.text}>
      <div className="space-y-5">
        <p className="text-ink-700 flex items-start gap-3">
          <AppIcon name="info" className="text-ink-500 mt-0.5 size-5" />
          <span data-testid="vat-upsell-limit">{c.limit}</span>
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <AppLink href={plansHref(lang)} className={buttonClasses({ className: "w-full sm:w-auto" })}>
            {c.plans}
          </AppLink>
          <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.registrations}
          </AppLink>
        </div>
        <p className="text-ink-700 text-sm">{c.note}</p>
      </div>
    </Card>
  );
}
