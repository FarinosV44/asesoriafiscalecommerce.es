import { productsCopy } from "@/content/platform/products-copy";
import { countryChips, productStatus, type ProductStatus } from "@/lib/app/product-input";
import type { PlatformLang } from "@/lib/platform-lang";
import type { GpsrItemState } from "@/rules/gpsr-checklist";
import type { ProductChecklistEntry } from "@/server/products/service";
import type { FindingText } from "@/server/products/page-data";
import { buttonClasses } from "@/components/ui/button";
import { AppLink } from "../ui/app-link";
import { Card } from "../ui/card";
import { Pill, type PillTone } from "../ui/pill";
import { ProductRemoveButton } from "./ProductRemoveButton";

const STATE_TONE: Record<GpsrItemState, PillTone> = { present: "ok", missing: "stop", unanswered: "warn", not_applicable: "neutral" };
const STATUS_TONE: Record<ProductStatus, PillTone> = { complete: "ok", pending: "warn", no_countries: "warn", out_of_scope: "info" };

/**
 * Un producto con su lista de comprobación GPSR (unidad GPSR, interfaz). Los textos de la lista (etiquetas, estados, pasos, aviso) son los
 * del módulo `gpsr-checklist.ts`: dicen «marcado por ti» y nunca que el producto esté bien. Cada punto lleva su ayuda breve, el siguiente
 * paso si no consta y los artículos del Reglamento (UE) 2023/988 verificados con el texto oficial. Una tarjeta por fila: ninguna altura
 * que igualar. Con ningún país de la UE (o sin países) no se pinta la lista: la propia lista lo dice con su nota de alcance.
 */
export function ProductCard({ lang, entityId, entry, findings, canManage }: { lang: PlatformLang; entityId: string; entry: ProductChecklistEntry; findings: Readonly<Record<string, FindingText>>; canManage: boolean }) {
  const c = productsCopy(lang);
  const { product, checklist } = entry;
  const status = productStatus(checklist);
  const open = checklist.counts.missing + checklist.counts.unanswered;
  const statusLabel = status === "pending" ? c.card.status.pending(open) : c.card.status[status];
  const chips = countryChips(product.countries_sold, lang);
  const noCountries = checklist.scope === "unknown_market";
  const related = noCountries ? [] : checklist.relatedFindings.map((f) => findings[f.id]).filter((f): f is FindingText => Boolean(f));
  const category = c.form.categories[product.category];
  const editHref = `/app/productos/${product.id}/`;

  return (
    <Card
      headingLevel={3}
      title={product.name}
      id={`product-${product.id}`}
      testId="product-card"
      className="scroll-mt-20"
      actionsClassName="w-full sm:w-auto"
      actions={
        canManage ? (
          // Móvil: la fila de acciones va debajo del título, a ancho completo y en dos columnas iguales (la confirmación ocupa las dos).
          <div className="has-[[data-testid=product-remove-confirm]]:[&>a]:col-span-2 grid w-full grid-cols-2 items-start gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <AppLink href={editHref} aria-label={c.card.editAria(product.name)} className={buttonClasses({ variant: "ghost", size: "md", className: "w-full shrink-0 whitespace-nowrap sm:w-auto" })} data-testid="product-edit">
              {c.card.edit}
            </AppLink>
            <ProductRemoveButton lang={lang} entityId={entityId} id={product.id} name={product.name} />
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Pill tone={STATUS_TONE[status]} className="whitespace-normal" >
            <span data-testid="product-status" data-status={status}>
              {statusLabel}
            </span>
          </Pill>
          {!noCountries && <p className="text-ink-700 min-w-0 text-sm">{checklist.headline}</p>}
        </div>

        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className="text-ink-700">{c.card.sku}</dt>
            <dd className="wrap-anywhere font-semibold">{product.sku ?? "—"}</dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-ink-700">{c.card.category}</dt>
            <dd className="font-semibold">{category}</dd>
          </div>
          <div className="min-w-0 sm:col-span-3">
            <dt className="text-ink-700">{c.card.countries}</dt>
            <dd>
              {chips.length === 0 ? (
                <span className="text-ink-500">{c.card.noCountries}</span>
              ) : (
                <ul className="flex flex-wrap gap-1.5">
                  {chips.map((k) => (
                    <li key={k.code} className="border-sand-300 bg-cream-100 rounded-pill border px-2.5 py-0.5 text-xs font-medium">
                      {k.label}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>

        {checklist.scope !== "eu" ? (
          <p className="text-ink-700 text-sm" data-testid="product-scope-note">
            {checklist.scopeNote}
          </p>
        ) : (
          <div>
            <h4 className="font-semibold">{c.card.checklist}</h4>
            <ol className="divide-sand-300 mt-1 divide-y" data-testid="gpsr-items">
              {checklist.items.map((item) => (
                <li key={item.id} className="grid gap-x-6 gap-y-2 py-4 lg:grid-cols-[12.5rem_minmax(0,1fr)]" data-testid="gpsr-item" data-item={item.id} data-state={item.state}>
                  <div>
                    <Pill tone={STATE_TONE[item.state]} className="whitespace-normal">
                      {item.stateLabel}
                    </Pill>
                  </div>
                  <div className="min-w-0 space-y-1.5">
                    <p className="wrap-anywhere font-semibold">{item.label}</p>
                    <p className="text-ink-700 text-sm">{c.help.items[item.id]}</p>
                    {item.note && <p className="text-ink-700 text-sm">{item.note}</p>}
                    {item.step && (
                      <p className="text-sm" data-testid="gpsr-step">
                        <span className="font-semibold">{c.card.nextStep}: </span>
                        {item.step}
                      </p>
                    )}
                    <p className="text-ink-500 text-xs">
                      <a href={item.source.url} className="underline underline-offset-2" rel="noopener noreferrer" target="_blank">
                        {c.card.source(item.source.regulation, item.source.articles)}
                      </a>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}

        {related.length > 0 && (
          <div data-testid="product-related">
            <h4 className="font-semibold">{c.card.related}</h4>
            <ul className="mt-2 space-y-2">
              {related.map((f) => (
                <li key={f.title} className="border-sand-300 bg-cream-100 rounded-card border p-3 text-sm">
                  <p className="font-semibold">{f.title}</p>
                  <p className="text-ink-700 mt-0.5">{f.detail}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        {product.notes && (
          <div className="text-sm">
            <p className="text-ink-700">{c.card.notes}</p>
            <p className="wrap-anywhere whitespace-pre-line">{product.notes}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
