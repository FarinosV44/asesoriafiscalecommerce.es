import { reportsCopy } from "@/content/platform/reports-copy";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";
import { AppIcon } from "../ui/icons";

/** Lo que ve quien no tiene `ficha_exportable` en su plan. No lee ni enseña ningún dato de la empresa (el servidor ni siquiera los pide). */
export function ReportsUpsell({ lang }: { lang: PlatformLang }) {
  const c = reportsCopy(lang).upsell;
  return (
    <Card testId="reports-upsell" title={c.title} description={c.text}>
      <div className="space-y-5">
        <p className="text-ink-700 flex items-start gap-3">
          <AppIcon name="info" className="text-ink-500 mt-0.5 size-5" />
          <span data-testid="reports-upsell-limit">{c.limit}</span>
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
