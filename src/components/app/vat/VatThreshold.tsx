import { vatCopy } from "@/content/platform/vat-copy";
import { formatEuros } from "@/lib/app/format";
import { HINT_ORDER, type VatYearView } from "@/lib/app/vat-view";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import { OSS_THRESHOLD_SOURCE_URLS, type ThresholdState } from "@/rules/status";
import { statusCatalog } from "@/rules/status-text";
import type { VatEstimate } from "@/rules/vat-estimate";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";
import { Pill, type PillTone } from "../ui/pill";

const TONE: Record<ThresholdState, PillTone> = { below: "ok", near: "warn", exceeded_current_year: "stop", exceeded_previous_year: "stop", not_applicable: "info" };

/**
 * Color de la barra según lo llena que está, no según el estado: con el umbral superado el año anterior el estado es «stop» aunque este año
 * vaya al 10 %, y una barra casi vacía en rojo asusta sin informar. La píldora de arriba sigue llevando el estado; la barra es neutra hasta
 * el 80 %, ámbar desde ahí y roja al llegar al 100 %.
 */
function barTone(percent: number): string {
  if (percent >= 100) return "bg-danger-700";
  if (percent >= 80) return "bg-warning-700";
  return "bg-ink-700";
}

/**
 * El umbral de 10.000 € del año elegido, con lo que el módulo calcula (`threshold`), y qué significa para el registro (`hints`). Del año
 * en curso se enseña además el estado y la barra (es lo único que el módulo resume); de los demás, los datos. El estado `not_applicable`
 * por salida desde otro Estado NO reutiliza el mensaje de `status-text.ts` (habla de empresas fuera de la UE) ni enseña un porcentaje.
 */
export function VatThreshold({ estimate, view, lang, stockCountries = [] }: { estimate: VatEstimate; view: VatYearView; lang: PlatformLang; stockCountries?: readonly string[] }) {
  const copy = vatCopy(lang);
  const c = copy.threshold;
  const catalog = statusCatalog(lang);
  const th = estimate.threshold;
  const cur = th.current;
  const isCurrent = cur.year === view.year;
  const y = view.threshold;
  const fact = c.facts;

  const hints = [...view.hints].sort((a, b) => HINT_ORDER.indexOf(a.code) - HINT_ORDER.indexOf(b.code));
  const sources = th.sources.map((s) => ({ url: s.url, label: s.url === OSS_THRESHOLD_SOURCE_URLS.liva ? catalog.thresholdSources.liva : catalog.thresholdSources.directive }));

  let body;
  if (!th.applicable) {
    body = (
      <p className="text-ink-900 wrap-anywhere" data-testid="vat-threshold-message">
        {c.nonEu}
      </p>
    );
  } else {
    const showMeter = isCurrent && cur.reason !== "foreign_dispatch";
    const pct = Math.max(0, Math.min(100, cur.percent));
    const message = !isCurrent ? null : cur.reason === "foreign_dispatch" ? c.foreignDispatch : catalog.thresholdMessage(cur.state, { year: cur.year, percent: cur.percent, ...(cur.crossedInMonth ? { month: cur.crossedInMonth } : {}) });
    body = (
      <div className="space-y-4">
        {isCurrent && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Pill tone={TONE[cur.state]} className="whitespace-normal">
              {catalog.thresholdState[cur.state]}
            </Pill>
          </div>
        )}
        {showMeter && (
          <div className="space-y-2">
            <p className="font-display text-[1.5rem] leading-tight font-semibold tabular-nums wrap-anywhere" data-testid="vat-threshold-amount">
              {c.thresholdOf(formatEuros(cur.crossBorderCents, lang), formatEuros(th.thresholdCents, lang))}
            </p>
            <div role="meter" aria-label={c.meterLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={c.percent(cur.percent)} className="bg-sand-300 ring-sand-500/60 h-3 w-full overflow-hidden rounded-full ring-1 ring-inset">
              <div className={`${barTone(cur.percent)} h-full rounded-full`} style={{ width: `${pct}%` }} />
            </div>
            <p className="text-ink-700 text-sm">{c.percent(cur.percent)}</p>
          </div>
        )}
        {message && (
          <p className="text-ink-900 wrap-anywhere" data-testid="vat-threshold-message">
            {message}
          </p>
        )}
        {stockCountries.length > 0 && (
          <p className="text-ink-700 wrap-anywhere text-sm" data-testid="vat-threshold-stock">
            {c.stockDifference(stockCountries.map((k) => countryLabel(k, lang)).join(", "))}
          </p>
        )}
        {y && (
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4" data-testid="vat-threshold-facts">
            <div>
              <dt className="text-ink-700">{fact.sales}</dt>
              <dd className="font-semibold tabular-nums">{formatEuros(y.crossBorderCents, lang)}</dd>
            </div>
            <div>
              <dt className="text-ink-700">{fact.crossed}</dt>
              <dd className="font-semibold">{y.applicable ? (y.crossedInMonth ? fact.crossedYes(c.months[y.crossedInMonth - 1] ?? String(y.crossedInMonth)) : fact.crossedNo) : "—"}</dd>
            </div>
            <div>
              <dt className="text-ink-700">{fact.destinationFrom}</dt>
              <dd className="font-semibold">{y.destinationFromMonth ? c.months[y.destinationFromMonth - 1] : fact.destinationNone}</dd>
            </div>
            <div>
              <dt className="text-ink-700">{fact.previous}</dt>
              <dd className="font-semibold">{y.previousYearExceeded === null ? fact.previousUnknown : y.previousYearExceeded ? fact.previousYes : fact.previousNo}</dd>
            </div>
          </dl>
        )}
      </div>
    );
  }

  return (
    <Card title={c.title} description={c.lead(view.year)} testId="vat-threshold">
      <div className="space-y-5">
        {body}
        {hints.length > 0 && (
          <div className="border-sand-300 border-t pt-4" data-testid="vat-hints">
            <h3 className="text-base font-semibold">{c.hintsTitle}</h3>
            <ul className="text-ink-700 mt-2 list-disc space-y-1.5 pl-5 text-[0.95rem]">
              {hints.map((h) => (
                <li key={h.code} className="wrap-anywhere">
                  {copy.notes[h.code]}
                  {h.countries && h.countries.length > 0 && <> {c.hintCountries(h.countries.map((k) => countryLabel(k, lang)).join(", "))}</>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-ink-500 text-xs">
          {c.sources}:{" "}
          {sources.map((s, i) => (
            <span key={s.url}>
              {i > 0 && " · "}
              <AppLink href={s.url} className="underline underline-offset-2">
                {s.label}
              </AppLink>
            </span>
          ))}
        </p>
      </div>
    </Card>
  );
}
