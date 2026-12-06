import type { Metadata } from "next";
import { SalesDeleteButton } from "@/components/app/SalesDeleteButton";
import { SalesForm } from "@/components/app/SalesForm";
import { SalesUploader } from "@/components/app/SalesUploader";
import { ThresholdCard } from "@/components/app/ThresholdCard";
import { Alert, AppIcon, AppLink, Card, DataTable, EmptyState, PageHeader, Pill, type Column } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { salesCopy } from "@/content/platform/sales-copy";
import { legalPaths } from "@/content/legal/paths";
import { formatEuros } from "@/lib/app/format";
import { EMPTY_SALE_INPUT, inputFromSale, saleYears } from "@/lib/app/sales-input";
import { periodLabel, periodsSummary, stampDay, monthName } from "@/lib/app/sales-format";
import { platformLang } from "@/lib/platform-i18n";
import { plansHref } from "@/lib/platform";
import { countryLabel } from "@/rules/countries";
import { requireEntity } from "@/server/app/entity";
import { UUID_RE } from "@/server/app/entity-core";
import { paginate } from "@/server/app/status-core";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadSalesView } from "@/server/sales/data";
import type { ImportEntry, SaleEntry } from "@/server/sales/view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: salesCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);
const PAGE = 10;

/**
 * Ventas (unidad D7, docs/APP-DESIGN.md §1.2): el contador de ventas a distancia en la UE frente al umbral (el mismo cálculo de Inicio:
 * `ossThreshold`), la entrada manual de ventas por mes y país, la importación de archivos (CSV genérico: función `csv_generico`; Amazon y Shopify: `csv_marketplaces`, ambas del plan Control)
 * con su plantilla y el aviso de encargado, y la lista de importaciones. Escribir exige ser member, admin u owner de la empresa activa
 * (`canEdit`); viewer solo lee. Las acciones de servidor no usan la cookie de empresa: reciben `entityId`. La dirección
 * (`?edit=<id>`, `?p=`) solo abre el formulario o elige la página: nada de ella se guarda sin pasar por la acción.
 * Siempre una estimación según los datos introducidos, no una declaración (nota de estimación del contador).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = salesCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/ventas/");
  const { entity, canEdit } = ctx;
  const view = await loadSalesView(ctx, lang);
  const th = view.threshold;
  const applies = th.state !== "not_applicable";
  const ent = await loadEntityEntitlements(ctx.supabase, entity.id);
  const csvAllowed = featureAccess(ent, "csv_generico").allowed;
  const marketplacesAllowed = featureAccess(ent, "csv_marketplaces").allowed;
  const importAllowed = csvAllowed || marketplacesAllowed;
  const years = saleYears(view.today);

  const editId = first(sp.edit);
  const editRow = canEdit && editId && UUID_RE.test(editId) ? view.entries.find((e) => e.id === editId.toLowerCase() && e.source === "manual") : undefined;
  const notice = first(sp.notice);
  const entriesPage = paginate(view.entries, first(sp.p), PAGE);
  const importsPage = paginate(view.imports, first(sp.ip), PAGE);
  const pageHref = (key: "p" | "ip", n: number, anchor: string) => {
    const q = new URLSearchParams({ ...(key === "ip" && entriesPage.page > 1 ? { p: String(entriesPage.page) } : {}), ...(key === "p" && importsPage.page > 1 ? { ip: String(importsPage.page) } : {}), ...(n > 1 ? { [key]: String(n) } : {}) }).toString();
    return `/app/ventas/${q ? `?${q}` : ""}#${anchor}`;
  };

  const entryLabel = (e: SaleEntry) => `${e.month === null ? c.entries.annual(e.year) : `${monthName(e.month, lang)} ${e.year}`}, ${countryLabel(e.country, lang)}`;
  const entryColumns: Column<SaleEntry>[] = [
    {
      key: "period",
      header: c.entries.columns.period,
      primary: true,
      rowHeader: true,
      className: "whitespace-nowrap",
      cell: (e) => <span className="font-semibold">{e.month === null ? c.entries.annual(e.year) : periodLabel(`${e.year}-${String(e.month).padStart(2, "0")}`, lang)}</span>,
    },
    { key: "destination", header: c.entries.columns.destination, cell: (e) => countryLabel(e.country, lang) },
    { key: "amount", header: c.entries.columns.amount, align: "right", cell: (e) => formatEuros(e.cents, lang) },
    {
      key: "source",
      header: c.entries.columns.source,
      className: "whitespace-nowrap",
      cell: (e) => (
        <Pill tone={e.source === "manual" ? "neutral" : "info"} className="whitespace-nowrap">
          {e.source === "manual" ? c.entries.sourceManual : e.source === "amazon_vtr" ? c.entries.sourceAmazon : e.source === "shopify_orders" ? c.entries.sourceShopify : c.entries.sourceCsv}
        </Pill>
      ),
    },
  ];
  if (canEdit) {
    entryColumns.push({
      key: "actions",
      header: c.entries.columns.actions,
      className: "w-px min-w-[14rem]",
      cell: (e) =>
        e.source === "manual" ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-start">
            <AppLink href={`/app/ventas/?edit=${e.id}#anadir`} aria-label={c.entries.edit(entryLabel(e))} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full whitespace-nowrap sm:w-auto" })}>
              {c.entries.editButton}
            </AppLink>
            <SalesDeleteButton lang={lang} kind="sale" entityId={entity.id} id={e.id} label={entryLabel(e)} />
          </div>
        ) : (
          <p className="text-ink-700 max-w-[16rem] text-sm">{c.entries.fromFile}</p>
        ),
    });
  }

  const importLabel = (i: ImportEntry) => periodsSummary(i.periods, lang, c.imports.more);
  const importColumns: Column<ImportEntry>[] = [
    { key: "periods", header: c.imports.columns.periods, primary: true, rowHeader: true, cell: (i) => (
        <>
          <span className="font-semibold wrap-anywhere">{importLabel(i)}</span>
          <span className="text-ink-700 block text-sm" data-testid="import-source">
            {c.imports.sources[i.source]}
          </span>
        </>
      ),
    },
    { key: "imported", header: c.imports.columns.imported, className: "whitespace-nowrap", cell: (i) => stampDay(i.createdAt, lang) },
    { key: "rows", header: c.imports.columns.rows, align: "right", cell: (i) => c.imports.rows(i.rowsUsed, i.rowsRead) },
    {
      key: "status",
      header: c.imports.columns.status,
      cell: (i) => (
        <Pill tone={i.status === "completed" ? "ok" : "neutral"} className="whitespace-normal">
          {c.imports.status[i.status]}
        </Pill>
      ),
    },
  ];
  if (canEdit) {
    importColumns.push({ key: "actions", header: c.imports.columns.actions, className: "w-px", cell: (i) => <SalesDeleteButton lang={lang} kind="import" entityId={entity.id} id={i.id} label={importLabel(i)} /> });
  }

  const byDestination = th.byDestination;
  const destinationRows = byDestination.map((d) => ({ country: d.country, cents: d.cents }));
  const pager = (key: "p" | "ip", p: { page: number; pages: number; from: number; to: number; total: number }, anchor: string) =>
    p.pages > 1 ? (
      <nav aria-label={c.page.pagination.label} className="mt-4 flex flex-wrap items-center justify-between gap-3" data-testid={`${anchor}-pagination`}>
        <p className="text-ink-700 text-sm" aria-live="polite">
          {c.page.pagination.range(p.from, p.to, p.total)}
        </p>
        <div className="flex gap-2">
          {p.page > 1 ? (
            <AppLink href={pageHref(key, p.page - 1, anchor)} rel="prev" className={buttonClasses({ variant: "ghost", size: "md" })}>
              {c.page.pagination.previous}
            </AppLink>
          ) : null}
          {p.page < p.pages ? (
            <AppLink href={pageHref(key, p.page + 1, anchor)} rel="next" className={buttonClasses({ variant: "ghost", size: "md" })}>
              {c.page.pagination.next}
            </AppLink>
          ) : null}
        </div>
      </nav>
    ) : null;

  const importCard = (
    <Card id="importar" title={c.importCard.title} description={c.importCard.lead} testId="sales-import-card">
      {!importAllowed ? (
        <div className="flex flex-col gap-4">
          <Alert live={false} tone="info" title={c.importCard.planTitle} testId="sales-plan-gate">
            {c.importCard.planText}
          </Alert>
          <div>
            <a href={plansHref(lang)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })}>
              {c.importCard.planCta}
            </a>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <SalesUploader
            lang={lang}
            entityId={entity.id}
            dpaHref={legalPaths.dpa[lang]}
            plansUrl={plansHref(lang)}
            allowed={{ csv_generic: csvAllowed, amazon_vtr: marketplacesAllowed, shopify_orders: marketplacesAllowed }}
            genericHelp={
              <div className="flex flex-col gap-4" data-testid="sales-generic-help">
                <div>
                  <a href="/app/ventas/plantilla/" download className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} data-testid="sales-template">
                    <AppIcon name="download" className="size-4" />
                    {c.importCard.template}
                  </a>
                </div>
                <div>
                  {/* La documentación de las columnas va plegada: la plantilla descargable ya las trae y así la tarjeta no crece sin necesidad. */}
                  <details className="border-sand-300 rounded-card border" data-testid="sales-columns">
                    <summary className="focus-visible:outline-coral-600 rounded-card min-h-11 cursor-pointer px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">{c.importCard.columnsTitle}</summary>
                    <dl className="grid gap-x-4 gap-y-1.5 px-4 pb-4 text-sm sm:grid-cols-[auto_1fr]">
                      {c.importCard.columns.map((col) => (
                        <div key={col.name} className="contents">
                          <dt className="font-mono font-semibold wrap-anywhere">{col.name}</dt>
                          <dd className="text-ink-700">{col.text}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                  <ul className="text-ink-700 mt-3 list-disc space-y-1 pl-5 text-sm">
                    {c.importCard.rules.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
              </div>
            }
          />
        </div>
      )}
    </Card>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead(formatEuros(th.thresholdCents, lang))}
        actions={
          canEdit && applies && !editRow ? (
            <AppLink href="#anadir" className={buttonClasses({ className: "w-full sm:w-auto" })}>
              <AppIcon name="plus" className="size-4" />
              {c.page.addCta}
            </AppLink>
          ) : undefined
        }
      />
      {notice === "saved" && (
        <Alert tone="success" testId="sales-notice">
          {c.page.saved}
        </Alert>
      )}
      {notice === "removed" && (
        <Alert tone="success" testId="sales-notice">
          {c.page.removed}
        </Alert>
      )}
      {notice === "import-removed" && (
        <Alert tone="success" testId="sales-notice">
          {c.page.importRemoved}
        </Alert>
      )}
      {!canEdit && applies && (
        <Alert live={false} tone="info">
          {c.page.readOnly}
        </Alert>
      )}

      {/* Cada tarjeta en su propia fila a todos los anchos: dos columnas dejaban huecos verticales bajo la más corta. */}
      <ThresholdCard threshold={th} lang={lang} showSalesLink={false} uncounted={view.uncounted} />
      {view.notes.departureOtherEu > 0 && (
        <Alert live={false} tone="warn" title={c.importCard.departureTitle} testId="sales-departure-notice">
          {c.importCard.departureText(view.notes.departureOtherEu)}
        </Alert>
      )}
      {destinationRows.length > 0 && (
          <Card id="destinos" title={c.destinations.title} description={c.destinations.lead(th.year)} testId="sales-destinations">
            <DataTable
              caption={c.destinations.caption}
              columns={[
                { key: "country", header: c.destinations.columns.country, primary: true, rowHeader: true, cell: (d: { country: string; cents: number }) => countryLabel(d.country, lang) },
                { key: "amount", header: c.destinations.columns.amount, align: "right", cell: (d: { country: string; cents: number }) => formatEuros(d.cents, lang) },
              ]}
              rows={destinationRows}
              rowKey={(d) => d.country}
              footer={{ label: c.destinations.total, cells: { amount: formatEuros(th.currentYearCents, lang) } }}
              minWidth="min-w-0"
              maxHeight="max-h-none"
            />
          </Card>
      )}

      {applies && canEdit && (
        <>
          <SalesForm
            key={editRow?.id ?? "add"}
            lang={lang}
            entityId={entity.id}
            saleId={editRow?.id}
            initial={editRow ? inputFromSale({ year: editRow.year, month: editRow.month, destination_country: editRow.country, net_amount_cents: editRow.cents }) : { ...EMPTY_SALE_INPUT, year: String(years[0]) }}
            today={view.today}
            ownCountry={entity.country ?? null}
            years={years}
            cancelHref={editRow ? "/app/ventas/" : undefined}
          />
          {importCard}
        </>
      )}

      {applies && (
        <Card id="entradas" title={c.entries.title} description={c.entries.lead}>
          <DataTable
            caption={c.entries.caption}
            columns={entryColumns}
            rows={entriesPage.items}
            rowKey={(e) => e.id}
            minWidth="min-w-[40rem]"
            maxHeight="max-h-none"
            cardsBelow="xl"
            empty={
              <EmptyState icon="chart" title={c.entries.emptyTitle}>
                {c.entries.emptyText}
              </EmptyState>
            }
          />
          {pager("p", entriesPage, "entradas")}
        </Card>
      )}

      {applies && (
        <Card id="importaciones" title={c.imports.title} description={c.imports.lead}>
          <DataTable
            caption={c.imports.caption}
            columns={importColumns}
            rows={importsPage.items}
            rowKey={(i) => i.id}
            minWidth="min-w-[40rem]"
            maxHeight="max-h-none"
            cardsBelow="xl"
            empty={
              <EmptyState icon="upload" title={c.imports.emptyTitle}>
                {c.imports.emptyText}
              </EmptyState>
            }
          />
          {pager("ip", importsPage, "importaciones")}
        </Card>
      )}
    </div>
  );
}
