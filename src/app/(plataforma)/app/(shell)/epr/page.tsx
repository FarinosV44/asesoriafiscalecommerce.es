import type { Metadata } from "next";
import { EprHelp } from "@/components/app/epr/EprHelp";
import { EprObligations, EprStats } from "@/components/app/epr/EprObligations";
import { EprSpain } from "@/components/app/epr/EprSpain";
import { EprUpsell } from "@/components/app/epr/EprUpsell";
import { EstimateNote } from "@/components/app/EstimateNote";
import { RegistrationsTable } from "@/components/app/RegistrationsTable";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { eprCopy } from "@/content/platform/epr-copy";
import { parsePeriodicity } from "@/lib/app/epr-input";
import { platformLang } from "@/lib/platform-i18n";
import { versions } from "@/rules/status";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadEprView } from "@/server/epr/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: eprCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

const ADD_REGISTRATION = "/app/paises/?add=1&kind=epr#registro";

/**
 * EPR (unidad EPR, interfaz): obligaciones por país y flujo, kilos por material de España (MITECO y SCRAP) y números de registro para
 * los marketplaces. Función del plan Control (`epr`): el derecho se comprueba AQUÍ, en el servidor, ANTES de leer ningún dato de EPR, y
 * otra vez en cada acción de escritura. Sin el derecho solo se pinta la oferta del plan. Leer exige ser miembro de la empresa (RLS);
 * escribir cantidades, ser owner o admin (RLS de `epr_quantities`); los registros los gestiona Países y registros. La frecuencia de
 * declaración (`?per=ES-packaging-quarterly`) es un parámetro del cálculo: no se guarda.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = eprCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/epr/");
  const { entity, canManage, canEdit, supabase } = ctx;
  const access = featureAccess(await loadEntityEntitlements(supabase, entity.id), "epr");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.page.title} description={c.page.lead} />
        <EprUpsell lang={lang} />
      </div>
    );
  }

  const chosen = parsePeriodicity(sp.per);
  const view = await loadEprView({ supabase, entityId: entity.id, lang, periodicity: chosen });
  const { summary } = view;

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead}
        actions={
          canEdit && (
            <AppLink href={ADD_REGISTRATION} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
              {c.page.addRegistration}
            </AppLink>
          )
        }
      />
      {!canManage && (
        <Alert live={false} tone="info" testId="epr-read-only">
          {c.page.readOnly}
        </Alert>
      )}
      <EprStats summary={summary} lang={lang} />
      <EprObligations summary={summary} profileComplete={view.profileComplete} lang={lang} canManage={canManage} chosen={chosen} />
      <EprSpain lang={lang} entityId={entity.id} today={summary.today} quantities={view.spainQuantities} canManage={canManage} />
      <Card
        id="numeros"
        title={c.numbers.title}
        description={c.numbers.lead}
        testId="epr-numbers"
        className="scroll-mt-20"
        actions={
          <AppLink href="/app/paises/" className={buttonClasses({ variant: "ghost", size: "md", className: "w-full sm:w-auto" })}>
            {c.numbers.manage}
          </AppLink>
        }
      >
        <RegistrationsTable
          rows={view.registrations}
          lang={lang}
          entityId={entity.id}
          canEdit={canEdit}
          empty={
            <EmptyState
              icon="document"
              title={c.numbers.empty}
              action={
                canEdit ? (
                  <AppLink href={ADD_REGISTRATION} className={buttonClasses({ className: "w-full sm:w-auto" })}>
                    {c.page.addRegistration}
                  </AppLink>
                ) : undefined
              }
            >
              {c.numbers.emptyText}
            </EmptyState>
          }
        />
      </Card>
      <EprHelp lang={lang} />
      <div className="space-y-2">
        <EstimateNote lang={lang} versions={versions()} kinds={["status"]} />
        <p className="text-ink-500 text-xs" data-testid="epr-version">
          {summary.notice} {c.note.version(summary.version)}
        </p>
      </div>
    </div>
  );
}
