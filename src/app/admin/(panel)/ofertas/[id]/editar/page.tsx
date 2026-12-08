import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { updateOfferAction } from "@/app/admin/(panel)/ofertas/actions";
import { AdminShell } from "@/components/admin/shell";
import { OfferForm } from "@/components/admin/offer-form";
import { PageHeader } from "@/components/admin/ui";
import { emptyOfferForm, type OfferFormValues } from "@/lib/offers/form-values";
import { itemsToFormValues } from "@/lib/offers/preview";
import { adminMetadata, requireAdmin } from "@/server/admin/guard";
import { offerActor, offerDeps } from "@/server/admin/offers";
import { isUuid } from "@/server/admin/query";
import { buildOfferCatalog } from "@/server/offers/catalog-data";
import { OFFER_RECURRING_PORTAL_READY } from "@/server/offers/checkout-params";
import type { OfferDetail } from "@/server/offers/detail";
import { OFFER_MAX_ITEMS } from "@/server/offers/schema";
import { readOfferDetail } from "@/server/offers/staff-ops";

export const generateMetadata = adminMetadata("Editar oferta");

type Props = { params: Promise<{ id: string }> };

const limitText = (v: unknown): string => (v === null ? "sin" : typeof v === "number" ? String(v) : "");

/** Valores del formulario a partir de la ficha de un borrador (importes en euros, sin IVA, como se escriben). */
function valuesOf(d: OfferDetail): OfferFormValues {
  const base = emptyOfferForm();
  const l = d.plan_limits;
  return {
    ...base,
    recipient_email: d.recipient_email,
    recipient_name: d.recipient_name ?? "",
    title: d.title,
    billing_interval: d.billing_interval,
    grants_plan: d.grants_plan ?? "",
    engagement_template: d.engagement_template ?? "",
    conditions: d.conditions ?? "",
    validity_days: String(d.validity_days),
    // Honorarios y suplidos como filas; el descuento de paquete y el precio de entrada, en sus propios campos.
    ...itemsToFormValues(d.items),
    limits: {
      ...base.limits,
      entities: limitText(l.entities),
      seats: limitText(l.seats),
      storageMb: limitText(l.storageMb),
      importsPerMonth: limitText(l.importsPerMonth),
      apiPrivate: typeof l.apiPrivate === "boolean" ? (l.apiPrivate ? "on" : "off") : "",
    },
  };
}

export default async function EditOffer({ params }: Props) {
  await connection();
  const admin = await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const d = await readOfferDetail(offerDeps(admin), offerActor(admin), id.toLowerCase());
  if (!d) notFound();
  // Solo los borradores se editan: después el contenido está congelado (huella y versión de términos).
  if (d.stored_status !== "draft") redirect(`/admin/ofertas/${d.id}/?r=no-editable`);
  return (
    <AdminShell current="offers">
      <PageHeader back={{ href: `/admin/ofertas/${d.id}/`, label: d.reference }} title="Editar el borrador" description={<span className="font-mono text-xs">{d.reference}</span>} />
      <OfferForm action={updateOfferAction} initial={valuesOf(d)} offerId={d.id} submitLabel="Guardar cambios" cancelHref={`/admin/ofertas/${d.id}/`} recurringOpen={OFFER_RECURRING_PORTAL_READY} maxItems={OFFER_MAX_ITEMS} catalog={buildOfferCatalog()} />
    </AdminShell>
  );
}
