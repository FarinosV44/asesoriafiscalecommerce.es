import { AppLink } from "@/components/app/ui/app-link";
import { Card } from "@/components/app/ui/card";
import { AppIcon } from "@/components/app/ui/icons";
import { buttonClasses } from "@/components/ui/button";
import { viesCopy } from "@/content/platform/vies-copy";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";

/** Lo que ve quien no tiene la función `vigilancia_vies` en su plan: qué añade Control y cómo verlo. No lee ningún dato de vigilancia. */
export function ViesUpsell({ lang }: { lang: PlatformLang }) {
  const c = viesCopy(lang);
  return (
    <Card testId="vies-upsell" title={c.upsell.title} description={c.upsell.text}>
      <div className="space-y-5">
        <p className="text-ink-700 flex items-start gap-3">
          <AppIcon name="info" className="text-ink-500 mt-0.5 size-5" />
          <span>{c.errors.plan}</span>
        </p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <AppLink href={plansHref(lang)} className={buttonClasses({ className: "w-full sm:w-auto" })}>
            {c.upsell.plans}
          </AppLink>
        </div>
        <p className="text-ink-700 text-sm">{c.upsell.note}</p>
      </div>
    </Card>
  );
}
