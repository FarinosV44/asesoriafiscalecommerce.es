import type { Metadata } from "next";
import { EstimateNote } from "@/components/app/EstimateNote";
import { ReportsFilters } from "@/components/app/reports/ReportsFilters";
import { ReportsList } from "@/components/app/reports/ReportsList";
import { ReportsUpsell } from "@/components/app/reports/ReportsUpsell";
import { Alert, AppLink, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { reportsCopy } from "@/content/platform/reports-copy";
import { sheetHref } from "@/lib/reports/links";
import { platformLang } from "@/lib/platform-i18n";
import { versions } from "@/rules/status";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadReports } from "@/server/reports/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: reportsCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

/**
 * Informes exportables (unidad REPORTS): lista de los informes de la empresa activa (países y registros, plazos, umbral de ventas,
 * estimación de IVA, EPR y GPSR), la ficha imprimible y la descarga de cada uno en CSV. Función del plan Control (`ficha_exportable`):
 * el derecho se comprueba AQUÍ, en el servidor, ANTES de leer ningún dato de la empresa; sin él solo se pinta la oferta. Es de solo
 * lectura: no escribe nada (el año va en la URL y no se guarda), así que no hay acciones ni rol mínimo más allá de ser miembro. Los
 * datos salen de los cargadores de las pantallas hermanas y no se calcula nada nuevo.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = reportsCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/informes/");
  const { entity, supabase } = ctx;
  const entitlements = await loadEntityEntitlements(supabase, entity.id);
  const access = featureAccess(entitlements, "ficha_exportable");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.page.title} description={c.page.lead} />
        <ReportsUpsell lang={lang} />
      </div>
    );
  }

  const data = await loadReports({ supabase, entity, entitlements, lang, rawYear: sp.year });
  const hasVat = data.reports.some((r) => r.id === "vat");

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead}
        actions={
          <AppLink href={sheetHref(data.year)} className={buttonClasses({ className: "w-full sm:w-auto" })} data-testid="open-sheet">
            {c.page.sheet}
          </AppLink>
        }
      />
      <EstimateNote lang={lang} versions={versions()} kinds={["status", "noFiling"]} />
      {hasVat && <ReportsFilters lang={lang} years={data.years} year={data.year} />}
      {data.omitted && (
        <Alert tone="info" live={false} testId="reports-omitted">
          {c.omitted}
        </Alert>
      )}
      <ReportsList reports={data.reports} lang={lang} entityId={entity.id} year={data.year} />
    </div>
  );
}
