import type { Metadata } from "next";
import { EstimateNote } from "@/components/app/EstimateNote";
import { PrintButton } from "@/components/app/reports/PrintButton";
import { ReportTable } from "@/components/app/reports/ReportTable";
import { ReportsUpsell } from "@/components/app/reports/ReportsUpsell";
import { Alert, AppIcon, AppLink, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { reportsCopy } from "@/content/platform/reports-copy";
import { formatDay } from "@/lib/app/format";
import { platformLang } from "@/lib/platform-i18n";
import { REPORTS_PATH } from "@/lib/reports/links";
import { countryLabel } from "@/rules/countries";
import { versions } from "@/rules/status";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { dataRowCount } from "@/server/reports/types";
import { loadReports } from "@/server/reports/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: reportsCopy(await platformLang()).meta.sheetTitle };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;

/**
 * Ficha imprimible (unidad REPORTS): todos los informes de la empresa activa en una sola página, UNA SECCIÓN POR HOJA al imprimir y sin el
 * marco de la aplicación (menú, barra y selector se ocultan con `print:hidden` en el layout; los botones, aquí). Misma guarda y mismos datos
 * que `/app/informes/`: el plan (`ficha_exportable`) se comprueba antes de leer nada. Es un resumen de lo que la empresa introdujo, no un
 * certificado ni una declaración (la nota `sheet` del catálogo de estado lo dice en la propia ficha, también impresa).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = reportsCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/informes/ficha/");
  const { entity, supabase } = ctx;
  const entitlements = await loadEntityEntitlements(supabase, entity.id);
  const access = featureAccess(entitlements, "ficha_exportable");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.sheet.title} description={c.page.lead} back={{ href: REPORTS_PATH, label: c.sheet.back }} />
        <ReportsUpsell lang={lang} />
      </div>
    );
  }

  const data = await loadReports({ supabase, entity, entitlements, lang, rawYear: sp.year });
  const day = formatDay(data.today, lang);

  return (
    <div className="space-y-6 print:space-y-4" data-testid="sheet">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="print:hidden mb-2 text-sm">
            <AppLink href={REPORTS_PATH} className="text-ink-700 hover:text-ink-900 inline-flex min-h-8 items-center gap-1">
              <AppIcon name="arrowLeft" className="size-4" />
              {c.sheet.back}
            </AppLink>
          </p>
          <h1 className="wrap-anywhere text-[1.875rem] leading-tight font-semibold tracking-tight sm:text-[2.25rem] print:text-2xl">{c.sheet.title}</h1>
          <p className="text-ink-700 mt-1.5 max-w-2xl wrap-anywhere" data-testid="sheet-lead">
            {c.sheet.lead(entity.legalName, day)}
          </p>
          <p className="text-ink-700 text-sm" data-testid="sheet-country">
            {c.sheet.country}: {countryLabel(entity.country, lang)}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:shrink-0 sm:items-end print:hidden">
          <PrintButton label={c.sheet.print} />
          <p className="text-ink-700 max-w-xs text-xs sm:text-right">{c.sheet.tip}</p>
        </div>
      </header>
      <EstimateNote lang={lang} versions={versions()} kinds={["sheet", "noFiling"]} />
      {data.omitted && (
        <Alert tone="info" live={false} testId="reports-omitted" className="print:hidden">
          {c.omitted}
        </Alert>
      )}
      {data.reports.map((r, i) => (
        <section key={r.id} aria-labelledby={`sheet-${r.id}-h`} data-testid={`sheet-section-${r.id}`} className={`border-sand-300 min-w-0 space-y-3 border-t pt-6 print:pt-0 print:border-0 ${i > 0 ? "print:break-before-page" : ""}`}>
          <div>
            <h2 id={`sheet-${r.id}-h`} className="text-xl font-semibold">
              {r.title}
              {r.subtitle && <span className="text-ink-700 font-normal"> · {r.subtitle}</span>}
            </h2>
            <p className="text-ink-700 mt-1 max-w-3xl text-sm">{r.description}</p>
          </div>
          {dataRowCount(r) > 0 ? <ReportTable report={r} lang={lang} /> : <p className="text-ink-700 text-sm">{c.sheet.empty}</p>}
          {r.notes.length > 0 && (
            <ul className="text-ink-700 list-disc space-y-1 pl-5 text-xs">
              {r.notes.map((n, k) => (
                <li key={k} className="wrap-anywhere max-w-3xl">
                  {n}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      <p className="text-ink-500 hidden text-xs print:block" data-testid="sheet-print-footer">
        {c.sheet.footer(entity.legalName, day)}
      </p>
    </div>
  );
}
