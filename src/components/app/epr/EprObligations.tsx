import { eprCopy } from "@/content/platform/epr-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { formatQuantity, periodicityParam } from "@/lib/app/epr-input";
import { formatDay } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import type { EprPeriodicity, EprRegistrationState, EprStreamSummary, EprSummary } from "@/rules/epr-summary";
import { buttonClasses } from "@/components/ui/button";
import { Alert } from "../ui/alert";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";
import { EmptyState } from "../ui/empty-state";
import { Pill, type PillTone } from "../ui/pill";
import { PremiumSelect } from "../ui/premium-select";
import { StatCard } from "../ui/stat-card";

const STATE_TONE: Record<EprRegistrationState, PillTone> = { missing: "warn", planned: "warn", in_progress: "warn", granted: "ok", expired: "stop", suspended: "stop", deregistered: "info", not_required: "info" };

const rowId = (r: Pick<EprStreamSummary, "country" | "stream">) => `${r.country}-${r.stream}`;
const rowName = (r: EprStreamSummary) => `${r.countryName}: ${r.streamName}`;
const pairKey = (r: EprStreamSummary) => `${r.country}|${r.stream}`;

/** Cifras de arriba: países y flujos, registros concedidos (según los anotó la persona) y periodos cerrados sin cifras. */
export function EprStats({ summary, lang }: { summary: EprSummary; lang: PlatformLang }) {
  const c = eprCopy(lang).stats;
  const granted = summary.rows.filter((r) => r.registration.state === "granted").length;
  const missing = summary.rows.reduce((n, r) => n + r.missingPeriods.length, 0);
  return (
    // Tres cifras: una fila desde `sm` (con StatGrid la tercera quedaba sola a 768 px).
    <dl aria-label={c.label} className="grid gap-3 sm:grid-cols-3">
      <StatCard label={c.pairs} value={summary.rows.length} hint={c.pairsHint} />
      <StatCard label={c.granted} value={granted} hint={c.grantedHint(granted, summary.rows.length)} tone={granted > 0 ? "success" : "neutral"} />
      <StatCard label={c.missing} value={missing} hint={c.missingHint} tone={missing > 0 ? "warning" : "neutral"} />
    </dl>
  );
}

/** Selector de frecuencia de declaración por fila (GET: el parámetro no se guarda, solo cambia el cálculo de periodos). */
function PeriodicityForm({ rows, chosen, lang }: { rows: readonly EprStreamSummary[]; chosen: Readonly<Record<string, EprPeriodicity>>; lang: PlatformLang }) {
  const all = eprCopy(lang);
  const c = all.obligations;
  const select = all.select;
  const tracked = rows.filter((r) => r.periods.length > 0 && /^[A-Z]{2}$/.test(r.country));
  if (!tracked.some((r) => r.periodicityAssumed) && Object.keys(chosen).length === 0) return null;
  return (
    <form method="get" action="/app/epr/#obligaciones" data-testid="epr-periodicity-form" className="border-sand-300 bg-cream-100 rounded-card space-y-4 border p-4">
      <fieldset className="min-w-0 space-y-3">
        <legend className="text-ink-900 font-semibold">{c.periodicity.legend}</legend>
        <p className="text-ink-700 max-w-3xl text-sm">{c.periodicity.hint}</p>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tracked.map((r) => {
            const id = `per-${rowId(r)}`;
            const current = chosen[pairKey(r)] ?? (r.periodicityAssumed ? "" : r.periodicity);
            return (
              <PremiumSelect
                key={rowId(r)}
                id={id}
                name="per"
                label={rowName(r)}
                defaultValue={current ? periodicityParam(r.country, r.stream, current as EprPeriodicity) : ""}
                options={[
                  ...(r.periodicityAssumed ? [{ value: "", label: c.periodicity.assume }] : []),
                  ...(["annual", "quarterly", "monthly"] as const).map((p) => ({ value: periodicityParam(r.country, r.stream, p), label: c.frequencyValue[p] })),
                ]}
                placeholder={select.placeholder}
                searchPlaceholder={select.searchPlaceholder}
                noResultsLabel={select.noResults}
                testId={id}
              />
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="submit" className={buttonClasses({ variant: "secondary", size: "md", className: "w-full sm:w-auto" })}>
          {c.periodicity.apply}
        </button>
      </div>
    </form>
  );
}

function RowCard({ row, lang }: { row: EprStreamSummary; lang: PlatformLang }) {
  const c = eprCopy(lang).obligations;
  const levels = registrationsCopy(lang).obligations.level;
  const state = row.registration.state;
  // Sin registro, un requisito que indican las respuestas pesa más que un flujo con solo cantidades.
  const tone: PillTone = state === "missing" && row.expected ? "stop" : STATE_TONE[state];
  return (
    <Card fill headingLevel={3} title={rowName(row)} id={`epr-${rowId(row)}`} testId="epr-row" className="flex-1">
      <div className="flex flex-1 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Pill tone={tone} className="whitespace-normal">
            {row.registration.label}
          </Pill>
          {row.registration.validUntil && <span className="text-ink-700 text-sm">{c.validUntil(formatDay(row.registration.validUntil, lang))}</span>}
        </div>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
          {row.expected && row.expectedLevel && (
            <div>
              <dt className="text-ink-700">{c.basedOn}</dt>
              <dd className="font-semibold">{levels[row.expectedLevel]}</dd>
            </div>
          )}
          <div>
            <dt className="text-ink-700">{c.frequency}</dt>
            <dd className="font-semibold">
              {c.frequencyValue[row.periodicity]}
              {row.periodicityAssumed && <span className="text-ink-700 font-normal"> ({c.assumed})</span>}
            </dd>
          </div>
          <div className="col-span-full">
            <dt className="text-ink-700">{c.totals}</dt>
            <dd>
              {row.totals.length === 0 ? (
                <span className="text-ink-500">{c.noTotals}</span>
              ) : (
                <ul className="flex flex-wrap gap-x-5 gap-y-1">
                  {row.totals.map((t) => (
                    <li key={`${t.year}|${t.unit}`} className="font-semibold tabular-nums">
                      <span className="text-ink-700 font-normal">{t.year}: </span>
                      {formatQuantity(t.total, lang)} {c.unit[t.unit]}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          {row.periods.length > 0 && (
            <div className="col-span-full">
              <dt className="text-ink-700">{c.missing}</dt>
              <dd>
                {row.missingPeriods.length === 0 ? (
                  <span>{c.noMissing}</span>
                ) : (
                  <ul className="flex flex-wrap gap-1.5" data-testid="epr-missing">
                    {row.missingPeriods.map((p) => (
                      <li key={p}>
                        <Pill tone="warn">{p}</Pill>
                      </li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
          )}
        </dl>
        {row.warnings.map((w) => (
          <Alert key={w.code} tone="warn" live={false}>
            {w.text}
          </Alert>
        ))}
        {row.steps.length > 0 && (
          <div>
            <p className="text-sm font-semibold">{c.next}</p>
            <ul className="text-ink-700 mt-1 list-disc space-y-1.5 pl-5 text-[0.95rem]">
              {row.steps.map((s) => (
                <li key={s.code}>{s.text}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
}

/**
 * «Por país y flujo»: una tarjeta por fila del resumen (`summariseEpr`), todas de la misma altura en la rejilla. Sin perfil completo no
 * hay requisitos: se pide completarlo. No dice que la empresa cumpla: enseña lo que la persona ha anotado y lo que falta.
 */
export function EprObligations({ summary, profileComplete, lang, canManage, chosen }: { summary: EprSummary; profileComplete: boolean; lang: PlatformLang; canManage: boolean; chosen: Readonly<Record<string, EprPeriodicity>> }) {
  const c = eprCopy(lang);
  return (
    <Card id="obligaciones" title={c.obligations.title} description={c.obligations.lead} testId="epr-obligations" className="scroll-mt-20">
      <div className="space-y-4">
        {!profileComplete && (
          <Alert tone="info" live={false} testId="epr-no-profile">
            <p>{c.obligations.noProfile}</p>
            {canManage && (
              <AppLink href="/app/ajustes/empresa/#perfil" className={buttonClasses({ variant: "secondary", className: "mt-3 w-full sm:w-auto" })}>
                {c.obligations.profileCta}
              </AppLink>
            )}
          </Alert>
        )}
        <PeriodicityForm rows={summary.rows} chosen={chosen} lang={lang} />
        {summary.rows.length === 0 ? (
          <EmptyState icon="box" title={c.obligations.none}>
            {c.obligations.noneText}
          </EmptyState>
        ) : (
          <ul className="grid items-stretch gap-4 xl:grid-cols-2 xl:[&>li:last-child:nth-child(odd)]:col-span-2" aria-label={c.obligations.caption}>
            {summary.rows.map((r) => (
              <li key={rowId(r)} className="flex min-w-0 flex-col">
                <RowCard row={r} lang={lang} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
