import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { reasonText } from "@/components/app/CountryStatusCard";
import { EstimateNote } from "@/components/app/EstimateNote";
import { ObligationsCard } from "@/components/app/ObligationsCard";
import { RegistrationsTable } from "@/components/app/RegistrationsTable";
import { Alert, AppLink, Card, EmptyState, PageHeader, Pill, type PillTone } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { homeCopy, type LightKey } from "@/content/platform/home-copy";
import { registrationsCopy } from "@/content/platform/registrations-copy";
import { formatDay } from "@/lib/app/format";
import { platformLang } from "@/lib/platform-i18n";
import { countryLabel } from "@/rules/countries";
import { requireEntity } from "@/server/app/entity";
import { displayRegistrations, lightLabel, statusForRoute } from "@/server/app/status-core";
import { loadStatusView } from "@/server/app/status-data";

export const dynamic = "force-dynamic";

const TONE: Record<LightKey, PillTone> = { green: "ok", amber: "warn", red: "stop", no_data: "info", nothing_to_track: "neutral", not_tracked: "neutral" };

export async function generateMetadata({ params }: { params: Promise<{ pais: string }> }): Promise<Metadata> {
  const lang = await platformLang();
  const { pais } = await params;
  const code = /^[A-Za-z_]{2,8}$/.test(pais) ? pais.toUpperCase() : "";
  return { title: registrationsCopy(lang).meta.detailTitle(code ? countryLabel(code, lang) : registrationsCopy(lang).meta.title) };
}

/**
 * Detalle de un país (unidad D5): el estado que calcula `status.ts` con todos sus motivos, los registros que indican las respuestas, los
 * registros de la empresa en ese país y sus plazos de los próximos 45 días. Solo existen los países que el estado calcula para la empresa
 * activa (un código que no está, 404): la ruta no inventa países.
 */
export default async function Page({ params }: { params: Promise<{ pais: string }> }) {
  const lang = await platformLang();
  const c = registrationsCopy(lang);
  const h = homeCopy(lang);
  const { pais } = await params;
  const ctx = await requireEntity("/app/paises/");
  const { entity, canEdit, canManage } = ctx;
  const { view, data } = await loadStatusView(ctx, lang);
  const status = statusForRoute(view.statuses, pais);
  if (!status) notFound();

  const name = countryLabel(status.country, lang);
  const key = lightLabel(status);
  const ids = new Set(status.registrations.map((r) => r.id));
  const rows = displayRegistrations(data.registrations, view.today, lang).filter((r) => ids.has(r.id) || r.country === status.country);
  const deadlines = view.upcoming.filter((d) => d.country === status.country);
  const reasons = status.reasons.map((r) => reasonText(lang, r));

  return (
    <div className="space-y-6">
      <PageHeader
        title={name}
        back={{ href: "/app/paises/", label: c.page.back }}
        actions={
          canEdit && (
            <AppLink href={`/app/paises/?add=1&country=${encodeURIComponent(status.country)}#registro`} className={buttonClasses({ className: "w-full sm:w-auto" })}>
              {c.page.add}
            </AppLink>
          )
        }
      />
      <Card id="estado" title={c.detail.status} testId="country-status">
        <div className="space-y-4">
          <div>
            <Pill tone={TONE[key]} className="whitespace-normal">
              {h.countries.light[key]}
            </Pill>
          </div>
          {!status.tracked && (
            <Alert live={false} tone="info">
              {c.detail.notTracked}
            </Alert>
          )}
          <div>
            <h3 className="font-semibold">{c.detail.reasons}</h3>
            {reasons.length > 0 ? (
              <ul className="text-ink-700 mt-1 list-disc space-y-1.5 pl-5">
                {reasons.map((t, i) => (
                  <li key={`${i}-${t}`} className="wrap-anywhere">
                    {t}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-ink-700 mt-1">{c.detail.noReasons}</p>
            )}
          </div>
          <EstimateNote lang={lang} versions={view.versions} kinds={["status"]} />
        </div>
      </Card>

      {status.requirements.length > 0 && <ObligationsCard statuses={[status]} today={view.today} versions={view.versions} lang={lang} profileComplete={view.profileComplete} canEdit={canEdit} canManage={canManage} />}

      <Card
        id="registros"
        title={c.detail.registrations}
        description={c.detail.registrationsLead}
        actions={
          <AppLink href="/app/paises/#registros" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full sm:w-auto" })}>
            {c.detail.manage}
          </AppLink>
        }
      >
        <RegistrationsTable rows={rows} lang={lang} entityId={entity.id} canEdit={canEdit} empty={<EmptyState icon="globe" title={c.detail.noRegistrations} />} />
      </Card>

      <Card id="plazos" title={c.detail.deadlines}>
        {deadlines.length === 0 ? (
          <p className="text-ink-700">{c.detail.noDeadlines}</p>
        ) : (
          <ul className="divide-sand-300 divide-y">
            {deadlines.map((d) => (
              <li key={`${d.source}-${d.id}`} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">
                    {d.model ? `${d.model} · ` : ""}
                    {d.title}
                  </p>
                  <p className="text-ink-700 text-sm">
                    {formatDay(d.date, lang)}
                    {d.period ? ` · ${d.period}` : ""}
                  </p>
                </div>
                <Pill tone={d.soon ? "warn" : "neutral"} className="whitespace-normal">
                  {c.detail.daysLeft(d.daysLeft)}
                </Pill>
              </li>
            ))}
          </ul>
        )}
        <EstimateNote lang={lang} versions={view.versions} kinds={["calendar", "calendarScope"]} className="mt-4" />
      </Card>
    </div>
  );
}
