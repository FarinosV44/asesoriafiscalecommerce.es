import { vatCopy } from "@/content/platform/vat-copy";
import { formatEuros } from "@/lib/app/format";
import { formatRate, quarterLabel, type VatCountryRow, type VatQuarterRow, type VatQuarterTotal, type VatYearView } from "@/lib/app/vat-view";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import type { Regime } from "@/rules/vat-estimate";
import { Card } from "../ui/card";
import { DataTable, type Column } from "../ui/data-table";
import { Pill } from "../ui/pill";
import { StatCard } from "../ui/stat-card";

const REGIME_TONE = { domestic: "neutral", local_stock: "info", origin: "info", destination: "warn" } as const;

function RegimePill({ regime, lang }: { regime: Regime; lang: PlatformLang }) {
  return (
    <Pill tone={REGIME_TONE[regime]} className="whitespace-normal">
      {vatCopy(lang).regime[regime].label}
    </Pill>
  );
}

/** IVA de una fila: la cifra, o «no calculado» si ningún país de la fila tiene tipo; con tipo en unos y no en otros, la cifra y «parcial». */
function VatCell({ cents, complete, lang }: { cents: number; complete: boolean; lang: PlatformLang }) {
  const c = vatCopy(lang).byCountry;
  if (!complete && cents === 0) return <span className="text-ink-700">{c.notCalculated}</span>;
  return (
    <>
      {formatEuros(cents, lang)}
      {!complete && <span className="text-ink-700 ml-1 text-xs font-normal">({c.partial})</span>}
    </>
  );
}

/** Cifras de arriba: base del año, IVA estimado y países de destino. Tres en una fila desde `sm`. */
export function VatStats({ view, lang }: { view: VatYearView; lang: PlatformLang }) {
  const c = vatCopy(lang).stats;
  return (
    <dl aria-label={c.label} className="grid gap-3 sm:grid-cols-3" data-testid="vat-stats">
      <StatCard label={c.base} value={formatEuros(view.totals.baseCents, lang)} hint={c.baseHint(view.year)} />
      <StatCard label={c.vat} value={view.totals.vatComplete || view.totals.vatCents !== 0 ? formatEuros(view.totals.vatCents, lang) : vatCopy(lang).byCountry.notCalculated} hint={view.totals.vatComplete ? c.vatHint : c.vatPartial} tone={view.totals.vatCents > 0 ? "accent" : "neutral"} />
      <StatCard label={c.countries} value={view.countries.length} hint={c.countriesHint} />
    </dl>
  );
}

/** «Por país de destino»: base, régimen e IVA estimado, con el total del año y la leyenda de los regímenes que aparecen. */
export function VatCountries({ view, lang }: { view: VatYearView; lang: PlatformLang }) {
  const copy = vatCopy(lang);
  const c = copy.byCountry;
  const columns: Column<VatCountryRow>[] = [
    { key: "country", header: c.country, primary: true, rowHeader: true, cell: (r) => <span className="font-semibold">{countryLabel(r.country, lang)}</span> },
    {
      key: "regime",
      header: c.regime,
      cell: (r) => (
        <span className="flex flex-wrap gap-1.5">
          {r.regimes.map((g) => (
            <RegimePill key={g} regime={g} lang={lang} />
          ))}
        </span>
      ),
    },
    { key: "base", header: c.base, align: "right", cell: (r) => formatEuros(r.baseCents, lang) },
    { key: "vat", header: c.vat, align: "right", cell: (r) => <VatCell cents={r.vatCents} complete={r.vatComplete} lang={lang} /> },
  ];
  const present = [...new Set(view.countries.flatMap((r) => r.regimes))];
  return (
    <Card title={c.title} description={c.lead} testId="vat-countries">
      <div className="space-y-4">
        <DataTable
          caption={c.caption}
          columns={columns}
          rows={view.countries}
          rowKey={(r) => r.country}
          minWidth="min-w-[34rem]"
          stackCardPairs
          footer={{ label: c.total, cells: { base: formatEuros(view.totals.baseCents, lang), vat: <VatCell cents={view.totals.vatCents} complete={view.totals.vatComplete} lang={lang} /> } }}
        />
        {present.length > 0 && (
          <dl className="text-ink-700 grid gap-x-6 gap-y-2 text-sm md:grid-cols-2" aria-label={copy.regimeLegend} data-testid="vat-regime-legend">
            {(["domestic", "local_stock", "origin", "destination"] as const)
              .filter((g) => present.includes(g))
              .map((g) => (
                <div key={g} className="min-w-0">
                  <dt className="text-ink-900 font-semibold">{copy.regime[g].label}</dt>
                  <dd>{copy.regime[g].help}</dd>
                </div>
              ))}
          </dl>
        )}
      </div>
    </Card>
  );
}

/** Totales de cada trimestre con ventas, en tarjetas de la misma altura (dos por fila en móvil ancho, cuatro desde `lg`). */
function QuarterTotals({ totals, lang }: { totals: readonly VatQuarterTotal[]; lang: PlatformLang }) {
  const c = vatCopy(lang).byQuarter;
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3" aria-label={c.total} data-testid="vat-quarter-totals">
      {totals.map((t) => (
        <li key={t.quarter} className="border-sand-300 bg-cream-100 rounded-card min-w-0 border p-4">
          <p className="text-ink-700 text-sm font-medium">{quarterLabel(t.quarter, lang)}</p>
          <p className="font-display wrap-anywhere mt-1 text-xl leading-tight font-semibold tabular-nums">
            <VatCell cents={t.vatCents} complete={t.vatComplete} lang={lang} />
          </p>
          <p className="text-ink-500 mt-0.5 text-sm tabular-nums">{formatEuros(t.baseCents, lang)}</p>
        </li>
      ))}
    </ul>
  );
}

/** «Por trimestre del OSS»: una fila por trimestre, país y régimen, con el tipo aplicado. */
export function VatQuarters({ view, lang }: { view: VatYearView; lang: PlatformLang }) {
  const c = vatCopy(lang).byQuarter;
  const columns: Column<VatQuarterRow>[] = [
    { key: "quarter", header: c.quarter, cell: (r) => <span className="whitespace-nowrap">{quarterLabel(r.quarter, lang)}</span> },
    {
      key: "country",
      header: `${c.country} / ${c.regime}`,
      primary: true,
      rowHeader: true,
      // País y régimen en una sola columna (el régimen bajo el nombre): con seis columnas la tabla no cabe entre md y xl con la barra lateral.
      cell: (r) => (
        <span className="flex flex-col items-start gap-1.5">
          <span className="font-semibold">{countryLabel(r.country, lang)}</span>
          <RegimePill regime={r.regime} lang={lang} />
        </span>
      ),
    },
    { key: "rate", header: c.rate, align: "right", cell: (r) => r.ratePcts.map((p) => formatRate(p, lang)).join(" / ") },
    { key: "base", header: c.base, align: "right", cell: (r) => formatEuros(r.baseCents, lang) },
    { key: "vat", header: c.vat, align: "right", cell: (r) => <VatCell cents={r.vatCents} complete={r.vatComplete} lang={lang} /> },
  ];
  return (
    <Card title={c.title} description={c.lead} testId="vat-quarters">
      <div className="space-y-4">
        <QuarterTotals totals={view.quarterTotals} lang={lang} />
        <DataTable caption={c.caption} columns={columns} rows={view.quarters} rowKey={(r) => r.key} minWidth="min-w-0" stackCardPairs />
      </div>
    </Card>
  );
}
