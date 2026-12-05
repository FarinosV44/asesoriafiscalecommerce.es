import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, AppLink, Card, PageHeader } from "@/components/app/ui";
import { longDate } from "@/components/app/plan/format";
import { buttonClasses } from "@/components/ui/button";
import { planCopy } from "@/content/platform/plan-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";
import { FREE_VIEW, loadPlanView, type PlanView } from "@/server/billing/subscription";

export async function generateMetadata(): Promise<Metadata> {
  return { title: planCopy(await platformLang()).back.title };
}

export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Página de vuelta de Stripe (PLANUI): Checkout (`?pago=ok|cancelado`, URL de éxito y de cancelación de `checkout.ts`) y el portal
 * (`?portal=1`, `return_url`). SOLO LEE y nunca escribe: el plan lo cambia el webhook (docs/BILLING.md), no esta página. Tras un pago
 * dice lo que ve la base de datos: si el webhook ya llegó, «plan activo»; si no, «estamos confirmando» con un enlace para comprobar
 * de nuevo. Sin ninguno de esos parámetros (un enlace antiguo) lleva a /app/plan/.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const pago = first(sp.pago);
  const portal = first(sp.portal) === "1";
  if (pago !== "ok" && pago !== "cancelado" && !portal) redirect("/app/plan/");

  const lang = await platformLang();
  const c = planCopy(lang);
  const { supabase, user } = await requireAppUser("/app/suscripcion/");
  let view: PlanView = FREE_VIEW;
  let readFailed = false;
  try {
    view = await loadPlanView(supabase, user.id);
  } catch (e) {
    console.error("[suscripcion:page]", e instanceof Error ? e.message : e);
    readFailed = true;
  }
  const activated = view.plan === "control" && view.live;

  return (
    <div className="space-y-6">
      <PageHeader title={c.back.title} />
      {pago === "ok" && activated && (
        <Alert tone="success" title={c.back.activeTitle} className="max-w-2xl" testId="return-activated">
          {c.back.active}
        </Alert>
      )}
      {pago === "ok" && !activated && (
        <Alert tone="info" title={c.back.confirmingTitle} className="max-w-2xl" testId="return-confirming">
          {c.back.confirming}
        </Alert>
      )}
      {pago === "cancelado" && (
        <Alert tone="info" title={c.back.cancelledTitle} className="max-w-2xl" testId="return-cancelled">
          {c.back.cancelled}
        </Alert>
      )}
      {portal && (
        <Alert tone="info" title={c.back.portalTitle} className="max-w-2xl" testId="return-portal">
          {c.back.portal}
        </Alert>
      )}
      {readFailed && <Alert tone="error">{c.errors["1"]}</Alert>}
      <Card title={c.back.currentPlan} testId="return-plan" className="max-w-2xl">
        <p className="text-xl font-semibold" data-testid="return-plan-name">
          {c.yourPlan[view.live ? view.subscriptionPlan : view.plan]}
        </p>
        {view.live && view.periodEnd && (
          <p className="text-ink-700 mt-1">{view.cancelAtPeriodEnd ? c.yourPlan.endsOn(longDate(view.periodEnd, lang)) : c.yourPlan.renews(longDate(view.periodEnd, lang))}</p>
        )}
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {pago === "ok" && !activated && (
            <AppLink href="/app/suscripcion/?pago=ok" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} data-testid="return-check-again">
              {c.back.checkAgain}
            </AppLink>
          )}
          <AppLink href="/app/plan/" className={buttonClasses({ variant: "primary", className: "w-full sm:w-auto" })} data-testid="return-to-plan">
            {c.back.toPlan}
          </AppLink>
        </div>
      </Card>
    </div>
  );
}
