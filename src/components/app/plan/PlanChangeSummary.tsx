import type { PlanCopy } from "@/content/platform/plan-copy";
import { buttonClasses } from "@/components/ui/button";
import { Card } from "@/components/app/ui";
import type { PlatformLang } from "@/lib/platform-lang";
import type { PeriodChangePreview } from "@/server/billing/plan-change";
import { eur, longDate } from "./format";

/**
 * Resumen del cambio de Control de mensual a anual ANTES de confirmarlo: qué se cobra hoy (importe, IVA y total), el detalle del
 * prorrateo y qué pasará en la próxima renovación. Solo servidor y sin JavaScript de cliente. Los importes vienen del servidor
 * (Stripe), nunca del navegador: el formulario solo lleva la fecha de prorrateo y el total visto para que el servidor lo compare.
 */
function Rows({ base, tax, total, pct, copy, lang, testId, totalLabel }: { base: number; tax: number | null; total: number | null; pct: number | null; copy: PlanCopy["change"]; lang: PlatformLang; testId: string; totalLabel: string }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 tabular-nums" data-testid={testId}>
      <dt className="text-ink-700">{copy.base}</dt>
      <dd className="text-right">{eur(base, lang)}</dd>
      {tax !== null && total !== null ? (
        <>
          <dt className="text-ink-700">{copy.vat(pct === null ? null : new Intl.NumberFormat(lang === "es" ? "es-ES" : "en-IE").format(pct))}</dt>
          <dd className="text-right">{eur(tax, lang)}</dd>
          <dt className="font-bold">{totalLabel}</dt>
          <dd className="text-right font-bold" data-testid={`${testId}-total`}>
            {eur(total, lang)}
          </dd>
        </>
      ) : null}
    </dl>
  );
}

export function PlanChangeSummary({ preview, copy, lang, action, hidden }: { preview: PeriodChangePreview; copy: PlanCopy["change"]; lang: PlatformLang; action?: (form: FormData) => Promise<void>; hidden?: Record<string, string> }) {
  const due = preview.dueNow;
  return (
    <Card title={copy.cardTitle} testId="plan-change-summary" className="max-w-2xl">
      <p className="text-ink-700">{copy.explain}</p>

      <div className="mt-5">
        <p className="font-semibold">{copy.dueTodayTitle}</p>
        <div className="mt-1">
          <Rows base={due.baseCents} tax={due.taxCents} total={due.totalCents} pct={due.taxPercent} copy={copy} lang={lang} testId="plan-change-due" totalLabel={copy.totalToday} />
        </div>
        {preview.lines.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer font-medium">{copy.detail}</summary>
            <ul className="mt-2 space-y-1 tabular-nums">
              {preview.lines.map((l, i) => (
                <li key={i} className="flex justify-between gap-4">
                  <span className="text-ink-700 wrap-anywhere min-w-0">{l.description}</span>
                  <span className="shrink-0">{eur(l.amountCents, lang)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <div className="border-sand-300 mt-5 border-t pt-5">
        <p className="font-semibold">
          {copy.thenTitle(copy.everyYear)}
          <span className="font-normal"> · {copy.firstRenewal(longDate(preview.then.at, lang))}</span>
        </p>
        <p className="text-ink-700 mt-1 text-sm">{preview.then.totalCents === null ? copy.vatAtPayment : copy.estimated}</p>
        <div className="mt-1">
          <Rows base={preview.then.baseCents} tax={preview.then.taxCents} total={preview.then.totalCents} pct={preview.then.taxPercent} copy={copy} lang={lang} testId="plan-change-then" totalLabel={copy.total} />
        </div>
      </div>

      <form action={action} className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        {Object.entries(hidden ?? {}).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button className={buttonClasses({ variant: "primary" })} disabled={!action} data-testid="plan-change-confirm">
          {copy.confirm(eur(preview.confirmCents, lang))}
        </button>
      </form>
      <p className="text-ink-700 mt-3 text-sm">{copy.footnote}</p>
    </Card>
  );
}
