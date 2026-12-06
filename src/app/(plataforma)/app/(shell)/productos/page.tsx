import type { Metadata } from "next";
import { ProductCard } from "@/components/app/products/ProductCard";
import { ProductsHelp } from "@/components/app/products/ProductsHelp";
import { ProductsStats } from "@/components/app/products/ProductsStats";
import { ProductsUpsell } from "@/components/app/products/ProductsUpsell";
import { Alert, AppIcon, AppLink, Card, EmptyState, PageHeader } from "@/components/app/ui";
import { buttonClasses } from "@/components/ui/button";
import { productsCopy } from "@/content/platform/products-copy";
import { PRODUCTS_PAGE_SIZE, pageOf, summariseProducts } from "@/lib/app/product-input";
import { platformLang } from "@/lib/platform-i18n";
import { GPSR_CHECKLIST_VERSION, gpsrChecklistTexts } from "@/rules/gpsr-checklist";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadProductsView } from "@/server/products/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: productsCopy(await platformLang()).meta.title };
}

export const dynamic = "force-dynamic";

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/**
 * Productos y lista GPSR (unidad GPSR, interfaz): las fichas de producto de la empresa y, por cada una, la lista de comprobación del
 * Reglamento (UE) 2023/988 según lo que ha marcado la empresa. Función del plan Control (`productos`): el derecho se comprueba AQUÍ, en el
 * servidor, ANTES de leer ningún dato de productos, y otra vez en cada acción de escritura. Sin el derecho solo se pinta la oferta del
 * plan. Leer exige ser miembro de la empresa (RLS); crear, cambiar y quitar, ser owner o admin (RLS de `products`). La lista nunca dice
 * que un producto sea conforme: refleja lo que la empresa indica.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const lang = await platformLang();
  const c = productsCopy(lang);
  const sp = await searchParams;
  const ctx = await requireEntity("/app/productos/");
  const { entity, canManage, supabase } = ctx;
  const access = featureAccess(await loadEntityEntitlements(supabase, entity.id), "productos");

  if (!access.allowed) {
    return (
      <div className="space-y-6">
        <PageHeader title={c.page.title} description={c.page.lead} />
        <ProductsUpsell lang={lang} />
      </div>
    );
  }

  const view = await loadProductsView({ supabase, entityId: entity.id, lang });
  const summary = summariseProducts(view.entries.map((e) => e.checklist));
  const { page, pages } = pageOf(sp.pagina, view.entries.length);
  const shown = view.entries.slice((page - 1) * PRODUCTS_PAGE_SIZE, page * PRODUCTS_PAGE_SIZE);
  const notice = first(sp.notice);
  const href = (n: number) => `/app/productos/${n > 1 ? `?pagina=${n}` : ""}`;
  // El aviso de la lista es el mismo para todos los productos y se muestra siempre, también sin productos.
  const checklistNotice = gpsrChecklistTexts().noticeText[lang];

  return (
    <div className="space-y-6">
      <PageHeader
        title={c.page.title}
        description={c.page.lead}
        actions={
          canManage ? (
            <AppLink href="/app/productos/nuevo/" className={buttonClasses({ className: "w-full sm:w-auto" })} data-testid="product-add">
              <AppIcon name="plus" className="size-4" />
              {c.page.add}
            </AppLink>
          ) : undefined
        }
      />
      {notice === "saved" && (
        <Alert tone="success" testId="products-notice-saved">
          {c.page.saved}
        </Alert>
      )}
      {notice === "removed" && (
        <Alert tone="success" testId="products-notice-removed">
          {c.page.removed}
        </Alert>
      )}
      {!canManage && (
        <Alert live={false} tone="info" testId="products-read-only">
          {c.page.readOnly}
        </Alert>
      )}
      <ProductsStats summary={summary} lang={lang} />
      <Alert live={false} tone="info" testId="products-notice">
        {checklistNotice}
      </Alert>

      <section aria-labelledby="products-list-h" className="space-y-4" data-testid="products-list">
        <h2 id="products-list-h" className="text-lg font-semibold sm:text-xl">
          {c.list.title}
        </h2>
        {view.entries.length === 0 ? (
          <Card>
            <EmptyState
              icon="box"
              title={c.list.empty}
              action={
                canManage ? (
                  <AppLink href="/app/productos/nuevo/" className={buttonClasses({ className: "w-full sm:w-auto" })}>
                    {c.page.add}
                  </AppLink>
                ) : undefined
              }
            >
              {c.list.emptyText}
            </EmptyState>
          </Card>
        ) : (
          <>
            {shown.map((entry) => (
              <ProductCard key={entry.product.id} lang={lang} entityId={entity.id} entry={entry} findings={view.findings} canManage={canManage} />
            ))}
            {pages > 1 && (
              <nav aria-label={c.list.pagination} className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between" data-testid="products-pagination">
                {page > 1 ? (
                  <AppLink href={href(page - 1)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} rel="prev">
                    {c.list.previous}
                  </AppLink>
                ) : (
                  <span className="hidden sm:block sm:w-24" aria-hidden />
                )}
                <span className="text-ink-700 text-center text-sm">{c.list.page(page, pages)}</span>
                {page < pages ? (
                  <AppLink href={href(page + 1)} className={buttonClasses({ variant: "ghost", className: "w-full sm:w-auto" })} rel="next">
                    {c.list.next}
                  </AppLink>
                ) : (
                  <span className="hidden sm:block sm:w-24" aria-hidden />
                )}
              </nav>
            )}
          </>
        )}
      </section>

      <ProductsHelp lang={lang} />
      <p className="text-ink-500 text-xs" data-testid="products-version">
        {c.page.version(GPSR_CHECKLIST_VERSION)}
      </p>
    </div>
  );
}
