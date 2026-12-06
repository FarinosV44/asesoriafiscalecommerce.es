import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProductForm } from "@/components/app/products/ProductForm";
import { PageHeader } from "@/components/app/ui";
import { productsCopy } from "@/content/platform/products-copy";
import { formFromProduct } from "@/lib/app/product-input";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { UUID_RE } from "@/server/app/entity-core";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadProduct, loadRpOptions, productsRepoFor } from "@/server/products/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: productsCopy(await platformLang()).meta.editTitle };
}

export const dynamic = "force-dynamic";

/**
 * Edición de un producto. Mismas guardas que el alta: owner o admin y derecho `productos` (sin ellos, a la lista). Un id mal formado,
 * ajeno o inexistente da la misma 404. Guardar reemplaza los campos editables (la operación es idempotente).
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const lang = await platformLang();
  const c = productsCopy(lang);
  const { id } = await params;
  const { entity, canManage, supabase } = await requireEntity("/app/productos/");
  if (!canManage) redirect("/app/productos/");
  if (!featureAccess(await loadEntityEntitlements(supabase, entity.id), "productos").allowed) redirect("/app/productos/");
  if (!UUID_RE.test(id)) notFound();
  const entry = await loadProduct({ supabase, entityId: entity.id, productId: id.toLowerCase(), lang });
  if (!entry) notFound();
  const rpOptions = await loadRpOptions({ repo: productsRepoFor(supabase), lang }, entity.id);

  return (
    <div className="space-y-6">
      <PageHeader title={c.meta.editTitle} description={c.form.editLead} eyebrow={entry.product.name} back={{ href: "/app/productos/", label: c.form.back }} />
      <ProductForm lang={lang} entityId={entity.id} productId={entry.product.id} initial={formFromProduct(entry.product)} rpOptions={rpOptions} />
    </div>
  );
}
