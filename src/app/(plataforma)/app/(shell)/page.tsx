import type { Metadata } from "next";
import { CountryStatusCard } from "@/components/app/CountryStatusCard";
import { EstimateNote } from "@/components/app/EstimateNote";
import { HomeAccountManager } from "@/components/app/services/HomeAccountManager";
import { HomeServiceBlocks } from "@/components/app/services/HomeServiceBlocks";
import { ThresholdCard } from "@/components/app/ThresholdCard";
import { UpcomingCard } from "@/components/app/UpcomingCard";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { appCopy } from "@/content/platform/app-copy";
import { homeCopy } from "@/content/platform/home-copy";
import { countryName } from "@/lib/auth/company";
import { hasVerifiedTotp } from "@/lib/mfa-gate";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { loadStatusView } from "@/server/app/status-data";
import { loadUncountedSales } from "@/server/sales/data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: appCopy(await platformLang()).home.title };
}

export const dynamic = "force-dynamic";

/**
 * Inicio (unidad D5): estado por país (semáforo de D2 con texto e icono), plazos de los próximos 45 días, contador del umbral OSS y
 * los datos de la empresa activa y de la seguridad de la cuenta. Todo sale de `loadStatusView` (cliente de sesión, RLS) y de las
 * reglas de `src/rules/status.ts`; cada estimación lleva su `EstimateNote`. Sin perfil de cumplimiento completo no se calcula nada: se
 * pide completarlo en lugar de mostrar un estado vacío. Debajo de plazos y umbral, los bloques «Tareas» y «Tus encargos» de D9
 * (`HomeServiceBlocks`, APP-DESIGN §1.2); el perfil incompleto ya lo pide la tarjeta de arriba, así que no se repite como tarea.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = appCopy(lang).home;
  const h = homeCopy(lang);
  const ctx = await requireEntity("/app/");
  const { supabase, user, entity, canManage } = ctx;
  const [{ view }, uncounted] = await Promise.all([loadStatusView(ctx, lang), loadUncountedSales(ctx)]);
  const mfaOn = hasVerifiedTotp(user.factors);
  const rows: Array<[string, string]> = [
    [c.company, entity.legalName],
    [c.country, countryName(entity.country, lang)],
    [c.vat, entity.vatNumber ?? c.vatNone],
  ];
  const hasRegistrations = view.statuses.some((s) => s.registrations.length > 0);
  return (
    <div className="space-y-6">
      <PageHeader
        title={c.titleNamed(entity.legalName)}
        description={c.lead}
        actions={
          <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {h.countries.list}
          </AppLink>
        }
      />

      {!view.profileComplete ? (
        <Card id="perfil" title={h.profile.title} testId="profile-prompt">
          <p className="text-ink-700 max-w-2xl">{h.profile.text}</p>
          <div className="mt-5">
            {canManage ? (
              <AppLink href="/app/ajustes/empresa/#perfil" className={buttonClasses({ className: "w-full sm:w-auto" })}>
                {h.profile.cta}
              </AppLink>
            ) : (
              <Alert live={false} tone="info">
                {h.profile.askAdmin}
              </Alert>
            )}
          </div>
        </Card>
      ) : (
        <section aria-labelledby="paises-h" className="space-y-4" data-testid="countries-section">
          <div>
            <h2 id="paises-h" className="text-lg leading-snug font-semibold sm:text-xl">
              {h.countries.title}
            </h2>
            <p className="text-ink-700 mt-1 max-w-2xl">{h.countries.lead}</p>
          </div>
          {view.statuses.length === 0 ? (
            <div className="border-sand-300 bg-cream-50 rounded-card border">
              <EmptyState icon="globe" title={h.countries.noReasons.nothing_to_track} />
            </div>
          ) : (
            <ul className="grid items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:[&>li:last-child:nth-child(odd)]:col-span-2 xl:[&>li:last-child:nth-child(odd)]:col-span-1" aria-label={h.countries.title}>
              {view.statuses.map((s) => (
                <CountryStatusCard key={s.country} status={s} lang={lang} />
              ))}
            </ul>
          )}
          <EstimateNote lang={lang} versions={view.versions} kinds={["status"]} />
        </section>
      )}

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <UpcomingCard upcoming={view.upcoming} lang={lang} versions={view.versions} hasRegistrations={hasRegistrations} />
        <ThresholdCard threshold={view.threshold} lang={lang} uncounted={uncounted} />
      </div>

      <HomeServiceBlocks lang={lang} supabase={supabase} userId={user.id} entityId={entity.id} canManage={canManage} profileMissing={false} />

      <HomeAccountManager lang={lang} supabase={supabase} entityId={entity.id} canRequest={ctx.canEdit} />

      <div className="grid items-stretch gap-6 lg:grid-cols-2">
        <Card id="empresa" title={c.companyTitle} fill>
          <dl className="grid items-baseline gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]" data-testid="company-summary">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-700 text-sm font-semibold">{k}</dt>
                <dd className="wrap-anywhere">{v}</dd>
              </div>
            ))}
          </dl>
          {canManage && (
            <div className="mt-auto pt-6">
              <AppLink href="/app/ajustes/empresa/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
                {c.edit}
              </AppLink>
            </div>
          )}
        </Card>
        <Card id="seguridad" title={c.securityCardTitle} fill>
          {mfaOn ? (
            <Alert live={false} tone="success" title={c.securityOnTitle}>
              {c.securityOnText}
            </Alert>
          ) : (
            <Alert live={false} tone="info" title={c.securityTitle}>
              {c.securityText}
            </Alert>
          )}
          {!mfaOn && (
            <div className="mt-auto pt-6">
              <AppLink href="/app/seguridad/" className={buttonClasses({ size: "md", className: "w-full sm:w-auto" })}>
                {c.securityCta}
              </AppLink>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
