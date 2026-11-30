"use client";

import { Button } from "@/components/ui/button";
import { expansionText, toolLabels, type ToolLocale } from "@/content/intl/tool-labels";
import { tariffs, tariffsPublished } from "@/content/tariffs";
import { RULES_VERSION, type ExpansionRow } from "@/rules/engine";
import { localiseOption } from "@/rules/i18n";

type Plan = { rows: ExpansionRow[]; oss: boolean };

const eur = (n: number, locale: ToolLocale) => n.toLocaleString(toolLabels[locale].htmlLocale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

/** Tabla de trámites por país. En inglés, el plan (que sale en español del motor) se muestra con los textos de tool-labels. */
export function ExpansionTable({ plan, locale = "es" }: { plan: Plan; locale?: ToolLocale }) {
  const E = toolLabels[locale].expansion;
  return (
    <div className="border-sand-300 bg-cream-50 mt-8 overflow-x-auto rounded-2xl border">
      <table className="w-full min-w-[36rem] text-left text-[0.95rem]">
        <caption className="sr-only">{E.tableCaption}</caption>
        <thead className="bg-cream-200 text-ink-700 text-sm">
          <tr>
            <th scope="col" className="px-5 py-3 font-semibold">{E.country}</th>
            <th scope="col" className="px-5 py-3 font-semibold">{E.setups}</th>
            <th scope="col" className="px-5 py-3 font-semibold">{E.returns}</th>
          </tr>
        </thead>
        <tbody className="divide-sand-300 divide-y">
          {plan.rows.map((r) => (
            <tr key={r.market} className="align-top">
              <th scope="row" className="font-display px-5 py-4 font-semibold">{localiseOption("markets", r.market, locale, r.name)}</th>
              <td className="text-ink-700 px-5 py-4">{r.setup.length ? r.setup.map((x) => expansionText(x, locale)).join(" · ") : "—"}</td>
              <td className="text-ink-700 px-5 py-4">
                {r.recurring.length
                  ? r.recurring.map((x) => `${expansionText(x.label, locale)}: ${x.perYear[0] === x.perYear[1] ? x.perYear[0] : `${x.perYear[0]}–${x.perYear[1]}`}`).join(" · ")
                  : "—"}
              </td>
            </tr>
          ))}
          {plan.oss ? (
            <tr>
              <th scope="row" className="font-display px-5 py-4 font-semibold">{E.ossName}</th>
              <td className="text-ink-700 px-5 py-4">{E.ossSetup}</td>
              <td className="text-ink-700 px-5 py-4">{E.ossReturns}</td>
            </tr>
          ) : null}
          {!plan.rows.length && !plan.oss ? (
            <tr><td colSpan={3} className="text-ink-700 px-5 py-4">{E.empty}</td></tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

export function ExpansionResult({ plan, onQuote, onRestart, locale = "es" }: { plan: Plan; onQuote: () => void; onRestart: () => void; locale?: ToolLocale }) {
  const E = toolLabels[locale].expansion;
  const setupTotal = plan.rows.reduce((n, r) => n + r.setup.length, 0);
  const minYear = plan.rows.reduce((n, r) => n + r.recurring.reduce((m, x) => m + x.perYear[0], 0), 0) + (plan.oss ? 4 : 0);
  const maxYear = plan.rows.reduce((n, r) => n + r.recurring.reduce((m, x) => m + x.perYear[1], 0), 0) + (plan.oss ? 4 : 0);
  let cost: string | null = null;
  if (tariffsPublished) {
    const t = tariffs as Required<{ [K in keyof typeof tariffs]: number }>;
    const vat = plan.rows.reduce((n, r) => n + r.recurring.filter((x) => x.label.startsWith("Declaraciones de IVA")).reduce((m, x) => m + x.perYear[1], 0), 0);
    const epr = plan.rows.reduce((n, r) => n + r.recurring.filter((x) => x.label.includes("envases")).reduce((m, x) => m + x.perYear[1], 0), 0);
    cost = E.costLine(eur(plan.rows.length * t.setupPerCountry, locale), eur(vat * t.vatFiling + epr * t.eprFiling + (plan.oss ? 4 * t.ossQuarter : 0), locale));
  }

  return (
    <div className="tool-result">
      <div className="bg-ink-900 text-cream-50 rounded-[1.75rem] p-7 sm:p-9">
        <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">{E.eyebrow}</p>
        <h2 className="font-display mt-2 text-3xl font-semibold">{E.title}</h2>
        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">{E.countries}</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{plan.rows.length}</dd>
          </div>
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">{E.setups}</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{setupTotal}</dd>
          </div>
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">{E.returns}</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{minYear === maxYear ? minYear : `${minYear}–${maxYear}`}</dd>
          </div>
        </dl>
        <p className="text-cream-200 mt-6">{cost ?? E.cost}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row print:hidden">
          <Button onClick={onQuote} icon="arrowRight">{E.quoteCta}</Button>
          <Button variant="inverse" onClick={() => window.print()} icon="download">{E.save}</Button>
        </div>
      </div>

      <ExpansionTable plan={plan} locale={locale} />
      <p className="text-ink-500 mt-6 text-sm leading-relaxed">{E.footnote(RULES_VERSION)}</p>
      <button type="button" onClick={onRestart} className="text-ink-900 mt-4 text-sm font-semibold underline print:hidden">{E.restart}</button>
    </div>
  );
}
