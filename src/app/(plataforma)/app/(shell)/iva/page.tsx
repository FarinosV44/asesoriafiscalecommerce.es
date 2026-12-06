import type { Metadata } from "next";
import { EstimateNote } from "@/components/app/EstimateNote";
import { VatCaveats, VatDataNotes, VatExcluded, VatHelp } from "@/components/app/vat/VatNotices";
import { VatFilters } from "@/components/app/vat/VatFilters";
import { VatCountries, VatQuarters, VatStats } from "@/components/app/vat/VatTables";
import { VatThreshold } from "@/components/app/vat/VatThreshold";
import { VatUpsell } from "@/components/app/vat/VatUpsell";
import { Alert, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { vatCopy } from "@/content/platform/vat-copy";
import { formatDay } from "@/lib/app/format";
import { parseOssChoice, parseVatParams } from "@/lib/app/vat-input";
import { buildVatYearView } from "@/lib/app/vat-view";
import { platformLang } from "@/lib/platform-i18n";
import { versions } from "@/rules/status";
import { requireEntity } from "@/server/app/entity";
import { SALES_ROUTE_READY } from "@/server/app/status-core";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadVatView } from "@/server/vat/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: vatCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

/**
 * Estimación de IVA por país (unidad VATEST-UI): base, tipo aplicado e IVA estimado por país de destino y por trimestre del OSS, con el
 * umbral de 10.000 €, a partir de las ventas con mes y país de la empresa. El cálculo es el módulo puro `src/rules/vat-estimate.ts`
 * (versión `VAT_ESTIMATE_VERSION`); aquí solo se lee, se llama y se pinta. Función del plan Control (`estimacion_iva`): el derecho se
 * comprueba AQUÍ, en el servidor, ANTES de leer ninguna venta. Sin el derecho solo se pinta la oferta del plan. Es de solo lectura: no
 * escribe nada (el año y el supuesto de registro OSS van en la URL y no se guardan), así que no hay acciones, ni limitador de escritura,
 * ni rol mínimo más allá de ser miembro (RLS decide qué lee cada miembro).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = vatCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/iva/");
  const { entity, canManage, supabase } = ctx;
  const access = featureAccess(await loadEntityEntitlements(supabase, entity.id), "estimacion_iva");

  const headerWith = (withSales: boolean) => (
    <PageHeader
      title={c.page.title}
      description={c.page.lead}
      actions={
        withSales && SALES_ROUTE_READY && (
          <AppLink href="/app/ventas/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
            {c.page.sales}
          </AppLink>
        )
      }
    />
  );
  const header = headerWith(true);

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        {header}
        <VatUpsell lang={lang} />
      </div>
    );
  }

  const oss = parseOssChoice(sp.oss);
  const data = await loadVatView({ ctx, oss });
  const { estimate } = data;
  const note = <EstimateNote lang={lang} versions={versions()} kinds={["noFiling"]} />;
  const version = (
    <p className="text-ink-500 text-xs" data-testid="vat-version">
      {c.note.version(estimate.versions.estimate, formatDay(estimate.versions.ratesChecked, lang))}
    </p>
  );

  // Sin ventas con mes y país no hay nada que estimar: estado vacío, con los avisos de lo que no entra (por ejemplo, totales anuales).
  if (data.aggregation.aggregates.length === 0) {
    return (
      <div className="space-y-6">
        {/* El enlace a las ventas va en el propio estado vacío: dos iguales en la misma vista sobran. */}
        {headerWith(false)}
        <VatDataNotes data={data} lang={lang} canManage={canManage} />
        <Card testId="vat-empty" title={c.empty.heading}>
          <EmptyState
            icon="euro"
            className="py-2"
            title={c.empty.title}
            action={
              SALES_ROUTE_READY ? (
                <AppLink href="/app/ventas/" className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
                  {c.empty.cta}
                </AppLink>
              ) : undefined
            }
          >
            {c.empty.text}
          </EmptyState>
        </Card>
        <VatHelp lang={lang} />
        <div className="space-y-2">
          {note}
          {version}
        </div>
      </div>
    );
  }

  const { year } = parseVatParams(sp, data.years, Number(data.today.slice(0, 4)));
  const view = buildVatYearView(estimate, year, lang);

  return (
    <div className="space-y-6">
      {header}
      {note}
      <VatFilters lang={lang} years={data.years} year={year} oss={oss} ossFromRegistrations={data.ossFromRegistrations} />
      <VatDataNotes data={data} lang={lang} canManage={canManage} />
      {view.hasSales ? (
        <>
          <VatStats view={view} lang={lang} />
          <VatCountries view={view} lang={lang} />
          <VatQuarters view={view} lang={lang} />
        </>
      ) : (
        <Alert tone="info" live={false} testId="vat-no-year">
          {c.data.noYear(year)}
        </Alert>
      )}
      <VatThreshold estimate={estimate} view={view} lang={lang} stockCountries={data.stockCountries} />
      <VatExcluded estimate={estimate} lang={lang} />
      <VatCaveats estimate={estimate} lang={lang} />
      <VatHelp lang={lang} />
      {version}
    </div>
  );
}
