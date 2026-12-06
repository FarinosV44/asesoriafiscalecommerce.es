import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProductForm } from "@/components/app/products/ProductForm";
import { PageHeader } from "@/components/app/ui";
import { productsCopy } from "@/content/platform/products-copy";
import { emptyProductForm } from "@/lib/app/product-input";
import { platformLang } from "@/lib/platform-i18n";
import { requireEntity } from "@/server/app/entity";
import { featureAccess, loadEntityEntitlements } from "@/server/billing/entitlements";
import { loadRpOptions, productsRepoFor } from "@/server/products/page-data";

export async function generateMetadata(): Promise<Metadata> {
  return { title: productsCopy(await platformLang()).meta.newTitle };
}

export const dynamic = "force-dynamic";

/**
 * Alta de un producto. Solo owner y admin (la RLS de `products` y la acción lo vuelven a comprobar) y solo con el derecho `productos` del
 * plan: quien no lo tiene va a la lista, que enseña la oferta del plan. Nada de esta ruta lee productos: solo los registros de persona
 * responsable de la empresa, para poder enlazar uno.
 */
export default async function Page() {
  const lang = await platformLang();
  const c = productsCopy(lang);
  const { entity, canManage, supabase } = await requireEntity("/app/productos/nuevo/");
  if (!canManage) redirect("/app/productos/");
  if (!featureAccess(await loadEntityEntitlements(supabase, entity.id), "productos").allowed) redirect("/app/productos/");
  const rpOptions = await loadRpOptions({ repo: productsRepoFor(supabase), lang }, entity.id);

  return (
    <div className="space-y-6">
      <PageHeader title={c.meta.newTitle} description={c.form.newLead} back={{ href: "/app/productos/", label: c.form.back }} />
      <ProductForm lang={lang} entityId={entity.id} initial={emptyProductForm()} rpOptions={rpOptions} />
    </div>
  );
}
