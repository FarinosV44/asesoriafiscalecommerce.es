import { connection } from "next/server";
import { createOfferAction } from "@/app/admin/(panel)/ofertas/actions";
import { AdminShell } from "@/components/admin/shell";
import { OfferForm } from "@/components/admin/offer-form";
import { OfferTemplateNotes, OfferTemplatePicker } from "@/components/admin/offer-template-picker";
import { PageHeader } from "@/components/admin/ui";
import { emptyOfferForm } from "@/lib/offers/form-values";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { buildOfferCatalog } from "@/server/offers/catalog-data";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { OFFER_MAX_ITEMS } from "@/server/offers/schema";
import { buildOfferTemplate, listOfferTemplates } from "@/server/offers/templates";

export const generateMetadata = adminMetadata("Nueva oferta");

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function NewOffer({ searchParams }: Props) {
  await connection();
  await requireAdmin();
  const sp = await searchParams;
  // `?plantilla=` e `?idioma=` vienen de la URL: lista cerrada. Una plantilla desconocida se ignora y el formulario sale vacío.
  const lang = first(sp.idioma) === "en" ? "en" : "es";
  const catalog = buildOfferCatalog();
  const templateId = first(sp.plantilla);
  const built = templateId ? buildOfferTemplate(templateId, lang, catalog) : null;
  return (
    <AdminShell current="offers">
      <PageHeader
        back={{ href: "/admin/ofertas/", label: "Ofertas" }}
        title="Nueva oferta"
        description="Se crea como borrador: no se envía nada hasta que lo revises en la ficha y pulses «Enviar la oferta»."
      />
      <div className="grid gap-5">
        <OfferTemplatePicker templates={listOfferTemplates(catalog)} selected={built?.id ?? null} lang={lang} />
        {templateId && !built ? (
          <p role="status" className="border-sand-300 border bg-white p-3 text-sm">
            No existe esa plantilla: se muestra el formulario vacío.
          </p>
        ) : null}
        {built ? <OfferTemplateNotes built={built} /> : null}
        <OfferForm
          key={built ? `${built.id}-${lang}` : "vacio"}
          action={createOfferAction}
          initial={built?.values ?? emptyOfferForm()}
          submitLabel="Crear borrador"
          cancelHref="/admin/ofertas/"
          recurringOpen={OFFER_RECURRING_PORTAL_READY}
          maxItems={OFFER_MAX_ITEMS}
          catalog={catalog}
        />
      </div>
    </AdminShell>
  );
}
