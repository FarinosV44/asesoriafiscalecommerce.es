import { selectEntity } from "@/app/(plataforma)/app/entity-actions";
import { Alert, Card, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { groupCopy } from "@/content/platform/group-copy";
import { formatDay, formatEuros } from "@/lib/app/format";
import type { GroupRow } from "@/lib/app/group-view";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import { statusCatalog, type ThresholdState } from "@/rules/status-text";
import { UPCOMING_DAYS } from "@/server/app/status-core";

const TONE: Record<ThresholdState, PillTone> = { below: "ok", near: "warn", exceeded_current_year: "stop", exceeded_previous_year: "stop", not_applicable: "info" };

/** Tarjetas de la vista de grupo (/app/grupo/, D-078): una por empresa, con su estado resumido. Solo lectura salvo «Abrir empresa». */
export function OpenCompany({ id, name, lang }: { id: string; name: string; lang: PlatformLang }) {
  const c = groupCopy(lang);
  return (
    <form action={selectEntity} className="mt-auto pt-5">
      <input type="hidden" name="entityId" value={id} />
      <input type="hidden" name="redirectTo" value="/app/" />
      <button type="submit" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
        {c.open}
        <span className="sr-only">{c.openFor(name)}</span>
      </button>
    </form>
  );
}

export function GroupCard({ row, lang }: { row: GroupRow; lang: PlatformLang }) {
  const c = groupCopy(lang);
  const catalog = statusCatalog(lang);
  const th = row.threshold;
  return (
    <Card title={row.name} description={countryLabel(row.country, lang)} headingLevel={2} fill>
      {!row.profileComplete ? (
        <Alert tone="info" live={false}>
          {c.profileMissing}
        </Alert>
      ) : (
        <dl className="grid gap-y-5">
          <div>
            <dt className="text-ink-700 text-sm font-semibold">{c.countriesTitle}</dt>
            <dd className="wrap-anywhere mt-1" data-testid="group-countries">
              {row.countries.length > 0 ? row.countries.join(", ") : <span className="text-ink-700">{c.noCountries}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-ink-700 text-sm font-semibold">{c.registrationsTitle}</dt>
            <dd className="mt-1" data-testid="group-registrations">
              {row.registrationCounts.length === 0 ? (
                <span className="text-ink-700">{c.noRegistrations}</span>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {row.registrationCounts.map((r) => (
                    <li key={r.status}>
                      <Pill tone={r.status === "granted" ? "ok" : r.status === "suspended" ? "warn" : "neutral"} className="whitespace-normal">
                        {c.status[r.status]}: {r.count}
                      </Pill>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-ink-700 text-sm font-semibold">{c.deadlinesTitle}</dt>
            <dd className="mt-1" data-testid="group-deadlines">
              {row.deadlines.length === 0 ? (
                <span className="text-ink-700">{c.noDeadlines(UPCOMING_DAYS)}</span>
              ) : (
                <ul className="space-y-1.5">
                  {row.deadlines.map((d) => (
                    <li key={d.id} className="wrap-anywhere">
                      <span className="font-medium">{d.title}</span>
                      <span className="text-ink-700 block text-sm tabular-nums">
                        {formatDay(d.date, lang)} · {c.deadlineIn(d.daysLeft)}
                        {d.country ? ` · ${countryLabel(d.country, lang)}` : ""}
                      </span>
                    </li>
                  ))}
                  {row.deadlinesHidden > 0 && <li className="text-ink-700 text-sm font-medium">{c.deadlineMore(row.deadlinesHidden)}</li>}
                </ul>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-ink-700 text-sm font-semibold">{c.thresholdTitle}</dt>
            <dd className="mt-1 space-y-1.5" data-testid="group-threshold">
              <Pill tone={TONE[th.state]} className="whitespace-normal">
                {catalog.thresholdState[th.state]}
              </Pill>
              {th.state !== "not_applicable" && <p className="text-ink-700 text-sm tabular-nums">{c.thresholdOf(formatEuros(th.currentYearCents, lang), formatEuros(th.thresholdCents, lang), th.percent)}</p>}
            </dd>
          </div>
        </dl>
      )}
      <OpenCompany id={row.id} name={row.name} lang={lang} />
    </Card>
  );
}
