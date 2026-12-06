import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Alert, AppLink, PageHeader } from "@/components/app/ui";
import { PlanChangeSummary } from "@/components/app/plan/PlanChangeSummary";
import { pick, planCopy } from "@/content/platform/plan-copy";
import { platformLang } from "@/lib/platform-i18n";
import { requireAppUser } from "@/server/app/guard";
import { confirmPeriodChange } from "@/server/billing/actions";
import { billingDeps } from "@/server/billing/deps";
import { PeriodChangeError, previewPeriodChange, type PeriodChangePreview } from "@/server/billing/plan-change";
import { billingLimited } from "@/server/billing/rate-limits";
import { billingEnabled } from "@/server/billing/stripe";

export async function generateMetadata(): Promise<Metadata> {
  return { title: planCopy(await platformLang()).change.title };
}

export const dynamic = "force-dynamic";

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Confirmar el cambio de Control de mensual a anual (PLANUI): enseña, calculado por Stripe, lo que se cobra hoy con IVA y la próxima
 * renovación ANTES de confirmar. Solo lee (la vista previa no toca nada en Stripe); confirmar es la acción `confirmPeriodChange`, que
 * vuelve a calcular. Con el cobro cerrado, o sin suscripción mensual al corriente, no hay nada que cambiar: vuelve al plan.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await platformLang();
  const c = planCopy(lang).change;
  const sp = await searchParams;
  const { user } = await requireAppUser("/app/plan/cambiar/");
  const deps = billingDeps();
  if (!billingEnabled() || !deps) redirect("/app/plan/");

  let preview: PeriodChangePreview | null = null;
  let problem: string | null = null;
  try {
    // Cada pintado calcula una vista previa en Stripe: tope por usuario ANTES de llamar (F5).
    if (billingLimited("preview", user.id)) throw new PeriodChangeError("rate");
    preview = await previewPeriodChange(deps, user.id);
  } catch (e) {
    const code = e instanceof PeriodChangeError ? e.code : "preview";
    problem = pick(c.problems, code) ?? c.problems.preview ?? null;
    if (!(e instanceof PeriodChangeError)) console.error("[period-change:page]", e instanceof Error ? e.message : e);
  }
  const confirmError = pick(c.errors, first(sp.error));

  return (
    <div className="space-y-6">
      <PageHeader back={{ href: "/app/plan/", label: c.back }} title={c.title} description={c.lead} />
      {confirmError && <Alert tone="error">{confirmError}</Alert>}
      {problem && (
        <Alert tone="error" title={c.noChangeTitle} testId="plan-change-problem">
          {problem}
        </Alert>
      )}
      {preview && <PlanChangeSummary preview={preview} copy={c} lang={lang} action={confirmPeriodChange} hidden={{ prorationDate: String(preview.prorationDate), expectedCents: String(preview.confirmCents) }} />}
      {preview && <p className="text-ink-700 max-w-2xl text-sm">{c.monthlyNote}</p>}
      <p>
        <AppLink href="/app/plan/" className="text-ink-700 hover:text-ink-900 inline-flex min-h-11 items-center font-medium underline underline-offset-4">
          {c.keepCurrent}
        </AppLink>
      </p>
    </div>
  );
}
