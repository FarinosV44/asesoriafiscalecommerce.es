import { planLimitText } from "@/content/plan-limits";
import { productsCopy } from "@/content/platform/products-copy";
import { plansHref } from "@/lib/platform";
import type { PlatformLang } from "@/lib/platform-lang";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { AppIcon } from "../ui/icons";
import { Card } from "../ui/card";

/**
 * Lo que ve quien no tiene el derecho `productos` en su plan: qué añade Control y cómo verlo. No lee ni enseña datos de productos (el
 * servidor ni siquiera los pide). El texto del plan es el de `planLimitText("productos")`, el mismo que devuelve la base de datos en
 * un `plan_limit:productos`.
 */
export function ProductsUpsell({ lang }: { lang: PlatformLang }) {
  const c = productsCopy(lang).upsell;
  return (
    <Card testId="products-upsell" title={c.title} description={c.text}>
      <div className="space-y-5">
        <p className="text-ink-700 flex items-start gap-3">
          <AppIcon name="info" className="text-ink-500 mt-0.5 size-5" />
          <span data-testid="products-upsell-limit">{planLimitText("productos", lang)}</span>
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
