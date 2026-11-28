"use client";

import { Button } from "@/components/ui/button";
import { tariffs, tariffsPublished } from "@/content/tariffs";
import { RULES_VERSION, type ExpansionRow } from "@/rules/engine";

const eur = (n: number) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export function ExpansionResult({ plan, onQuote, onRestart }: { plan: { rows: ExpansionRow[]; oss: boolean }; onQuote: () => void; onRestart: () => void }) {
  const setupTotal = plan.rows.reduce((n, r) => n + r.setup.length, 0);
  const minYear = plan.rows.reduce((n, r) => n + r.recurring.reduce((m, x) => m + x.perYear[0], 0), 0) + (plan.oss ? 4 : 0);
  const maxYear = plan.rows.reduce((n, r) => n + r.recurring.reduce((m, x) => m + x.perYear[1], 0), 0) + (plan.oss ? 4 : 0);
  let cost: string | null = null;
  if (tariffsPublished) {
    const t = tariffs as Required<{ [K in keyof typeof tariffs]: number }>;
    const vat = plan.rows.reduce((n, r) => n + r.recurring.filter((x) => x.label.startsWith("Declaraciones de IVA")).reduce((m, x) => m + x.perYear[1], 0), 0);
    const epr = plan.rows.reduce((n, r) => n + r.recurring.filter((x) => x.label.includes("envases")).reduce((m, x) => m + x.perYear[1], 0), 0);
    cost = `${eur(plan.rows.length * t.setupPerCountry)} de puesta en marcha y hasta ${eur(vat * t.vatFiling + epr * t.eprFiling + (plan.oss ? 4 * t.ossQuarter : 0))} al año`;
  }

  return (
    <div className="tool-result">
      <div className="bg-ink-900 text-cream-50 rounded-[1.75rem] p-7 sm:p-9">
        <p className="text-coral-500 text-xs font-semibold tracking-[0.14em] uppercase">Resultado orientativo</p>
        <h2 className="font-display mt-2 text-3xl font-semibold">Tu expansión en trámites</h2>
        <dl className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">Países con trámites</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{plan.rows.length}</dd>
          </div>
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">Altas iniciales</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{setupTotal}</dd>
          </div>
          <div className="border-cream-50/15 border-l pl-4">
            <dt className="text-cream-200 text-sm">Declaraciones al año</dt>
            <dd className="font-display text-4xl font-semibold tabular-nums">{minYear === maxYear ? minYear : `${minYear}–${maxYear}`}</dd>
          </div>
        </dl>
        <p className="text-cream-200 mt-6">{cost ? `Coste orientativo: ${cost}.` : "El coste depende de tus volúmenes: te lo presupuestamos cerrado con estos mismos datos."}</p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row print:hidden">
          <Button onClick={onQuote} icon="arrowRight">Pedir presupuesto con este cálculo</Button>
          <Button variant="inverse" onClick={() => window.print()} icon="download">Guardar o imprimir</Button>
        </div>
      </div>

      <div className="border-sand-300 bg-cream-50 mt-8 overflow-x-auto rounded-2xl border">
        <table className="w-full min-w-[36rem] text-left text-[0.95rem]">
          <caption className="sr-only">Trámites por país</caption>
          <thead className="bg-cream-200 text-ink-700 text-sm">
            <tr>
              <th scope="col" className="px-5 py-3 font-semibold">País</th>
              <th scope="col" className="px-5 py-3 font-semibold">Altas iniciales</th>
              <th scope="col" className="px-5 py-3 font-semibold">Declaraciones al año</th>
            </tr>
          </thead>
          <tbody className="divide-sand-300 divide-y">
            {plan.rows.map((r) => (
              <tr key={r.market} className="align-top">
                <th scope="row" className="font-display px-5 py-4 font-semibold">{r.name}</th>
                <td className="text-ink-700 px-5 py-4">{r.setup.length ? r.setup.join(" · ") : "—"}</td>
                <td className="text-ink-700 px-5 py-4">
                  {r.recurring.length
                    ? r.recurring.map((x) => `${x.label}: ${x.perYear[0] === x.perYear[1] ? x.perYear[0] : `${x.perYear[0]}–${x.perYear[1]}`}`).join(" · ")
                    : "—"}
                </td>
              </tr>
            ))}
            {plan.oss ? (
              <tr>
                <th scope="row" className="font-display px-5 py-4 font-semibold">Ventanilla única (OSS)</th>
                <td className="text-ink-700 px-5 py-4">Alta en el régimen de la Unión</td>
                <td className="text-ink-700 px-5 py-4">Modelo 369: 4</td>
              </tr>
            ) : null}
            {!plan.rows.length && !plan.oss ? (
              <tr><td colSpan={3} className="text-ink-700 px-5 py-4">Con tus respuestas no aparecen trámites fuera de tu país.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="text-ink-500 mt-6 text-sm leading-relaxed">
        Cálculo automático con reglas generales (versión {RULES_VERSION}). La periodicidad real depende de cada país y de tu volumen de ventas. No incluye obligaciones de producto ni aparatos eléctricos, pilas o textiles.
      </p>
      <button type="button" onClick={onRestart} className="text-ink-900 mt-4 text-sm font-semibold underline print:hidden">Empezar de nuevo</button>
    </div>
  );
}
