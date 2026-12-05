import type { Metadata } from "next";
import { Alert, AppLink, Card, PageHeader, Pill } from "@/components/app/ui";
import { EntitySettingsForm, type EntitySettingsInitial } from "@/components/app/EntitySettingsForm";
import { buttonClasses } from "@/components/ui/button";
import { entityCopy } from "@/content/platform/entity-copy";
import { countryName } from "@/lib/auth/company";
import { platformLang } from "@/lib/platform-i18n";
import { profileInputFromStored, profileLabels } from "@/server/app/compliance-profile";
import { loadEntityDetail, requireEntity } from "@/server/app/entity";

export async function generateMetadata(): Promise<Metadata> {
  return { title: entityCopy(await platformLang()).settings.title };
}

export const dynamic = "force-dynamic";

const tri = (b: boolean | null): "yes" | "no" | "unknown" => (b === true ? "yes" : b === false ? "no" : "unknown");

/**
 * Ajustes de la empresa activa: razón social, NIF-IVA, perfil de cumplimiento y operaciones intracomunitarias. Solo el titular y la
 * administración editan (la acción de servidor lo comprueba otra vez); el resto ve los datos en solo lectura. El país no se edita.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = entityCopy(lang);
  const { supabase, entity, canManage, entities } = await requireEntity("/app/ajustes/empresa/");
  const detail = await loadEntityDetail(supabase, entity.id);
  const stored = profileInputFromStored(detail?.complianceProfile);
  const initial: EntitySettingsInitial = {
    entityId: entity.id,
    legalName: entity.legalName,
    country: entity.country,
    vatNumber: entity.vatNumber,
    intraEu: tri(detail?.intraEuOperations ?? null),
    intrastat: tri(detail?.intrastatObliged ?? null),
    profile: stored,
  };
  const labels = profileLabels(lang);
  return (
    <div className="space-y-6">
      <PageHeader title={c.settings.title} description={c.settings.lead} back={{ href: "/app/ajustes/", label: c.settings.back }} eyebrow={entity.legalName} />
      {entities.length > 1 && <p className="text-ink-700 text-sm">{c.settings.switchHint}</p>}
      {canManage ? (
        <EntitySettingsForm lang={lang} initial={initial} labels={labels} />
      ) : (
        <>
          <Alert tone="info" title={c.settings.viewerTitle} testId="entity-readonly">
            {c.settings.viewerText}
          </Alert>
          <Card title={c.settings.cardTitle}>
            <dl className="grid gap-y-0.5 sm:grid-cols-[auto_1fr] sm:items-baseline sm:gap-x-6 sm:gap-y-3">
              <dt className="text-ink-700 text-sm font-semibold">{c.form.legalName}</dt>
              <dd className="wrap-anywhere mb-3 sm:mb-0">{entity.legalName}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.form.country}</dt>
              <dd className="mb-3 sm:mb-0">{countryName(entity.country, lang)}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.form.vat}</dt>
              <dd className="wrap-anywhere mb-3 sm:mb-0">{entity.vatNumber ?? c.list.vatNone}</dd>
              <dt className="text-ink-700 text-sm font-semibold">{c.settings.profileCardTitle}</dt>
              <dd className="mb-3 sm:mb-0">
                <Pill tone={stored ? "ok" : "neutral"}>{stored ? c.profile.savedYes : c.profile.savedNone}</Pill>
              </dd>
            </dl>
          </Card>
          <p>
            <AppLink href="/app/equipo/" className={buttonClasses({ variant: "ghost" })}>
              {c.list.title}
            </AppLink>
          </p>
        </>
      )}
    </div>
  );
}
