import { homeCopy } from "@/content/platform/home-copy";
import { formatDay } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { countryLabel } from "@/rules/countries";
import type { Versions } from "@/rules/status";
import type { UpcomingDeadline } from "@/server/app/status-core";
import { buttonClasses } from "@/components/ui/button";
import { EstimateNote } from "./EstimateNote";
import { AppLink } from "./ui/app-link";
import { Card } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { Pill } from "./ui/pill";

/**
 * Plazos de los próximos 45 días: los del calendario español calculados con los registros (`personalCalendar`, D2) y los
 * recordatorios propios sin hacer. Fecha, días que faltan (con texto, no solo color), modelo y periodo, y país. Estimación: la nota
 * lleva el texto del calendario (último día orientativo) y el alcance (solo modelos españoles) con las versiones.
 */
export function UpcomingCard({ upcoming, lang, versions, hasRegistrations }: { upcoming: readonly UpcomingDeadline[]; lang: PlatformLang; versions: Versions; hasRegistrations: boolean }) {
  const c = homeCopy(lang).upcoming;
  return (
    <Card id="plazos" title={c.title} description={c.lead} fill testId="upcoming-card">
      <div className="flex flex-1 flex-col gap-4">
        {upcoming.length === 0 ? (
          <EmptyState icon="calendar" title={c.emptyTitle} className="py-6" action={hasRegistrations ? undefined : <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>{c.cta}</AppLink>}>
            {c.emptyText}
          </EmptyState>
        ) : (
          <ul aria-label={c.caption} className="divide-sand-300 divide-y" data-testid="upcoming-list">
            {upcoming.map((d) => (
              <li key={`${d.source}-${d.id}`} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0" data-testid="upcoming-item">
                <div className="min-w-0">
                  <p className="wrap-anywhere font-semibold">
                    {d.model ? `${d.model} · ` : ""}
                    {d.title}
                  </p>
                  <p className="text-ink-700 text-sm">
                    {formatDay(d.date, lang)}
                    {d.period ? ` · ${d.period}` : ""}
                    {d.country ? ` · ${countryLabel(d.country, lang)}` : ""}
                    {d.source === "custom" ? ` · ${c.custom}` : ""}
                  </p>
                </div>
                <Pill tone={d.soon ? "warn" : "neutral"} className="whitespace-normal">
                  {d.soon ? `${c.daysLeft(d.daysLeft)} · ${c.soon}` : c.daysLeft(d.daysLeft)}
                </Pill>
              </li>
            ))}
          </ul>
        )}
        <EstimateNote lang={lang} versions={versions} kinds={["calendar", "calendarScope"]} className="mt-auto" />
      </div>
    </Card>
  );
}
