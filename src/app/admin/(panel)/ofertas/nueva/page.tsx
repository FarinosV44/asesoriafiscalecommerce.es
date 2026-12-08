import { connection } from "next/server";
import { createOfferAction } from "@/app/admin/(panel)/ofertas/actions";
import { AdminShell } from "@/components/admin/shell";
import { OfferForm } from "@/components/admin/offer-form";
import { PageHeader } from "@/components/admin/ui";
import { emptyOfferForm } from "@/lib/offers/form-values";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { buildOfferCatalog } from "@/server/offers/catalog-data";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import { OFFER_MAX_ITEMS } from "@/server/offers/schema";

export const generateMetadata = adminMetadata("Nueva oferta");

export default async function NewOffer() {
  await connection();
  await requireAdmin();
  return (
    <AdminShell current="offers">
      <PageHeader
        back={{ href: "/admin/ofertas/", label: "Ofertas" }}
        title="Nueva oferta"
        description="Se crea como borrador: no se envía nada hasta que lo revises en la ficha y pulses «Enviar la oferta»."
      />
      <OfferForm action={createOfferAction} initial={emptyOfferForm()} submitLabel="Crear borrador" cancelHref="/admin/ofertas/" recurringOpen={OFFER_RECURRING_PORTAL_READY} maxItems={OFFER_MAX_ITEMS} catalog={buildOfferCatalog()} />
    </AdminShell>
  );
}
