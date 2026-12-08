import { z } from "zod";
import { OFFER_ITEM_KINDS, type OfferItemKind } from "@/lib/offers/totals";
import { OFFER_INTERVALS, OFFER_STATUSES } from "./schema";

/**
 * Ficha de una oferta para el backoffice (`admin_offer_detail`, ya sin token_hash), validada al leerla: lo que no cuadra falla en voz
 * alta en lugar de pintarse a medias. Contiene datos personales (correo, nombre, condiciones): solo la ven las pantallas de /admin/.
 */
const ts = z.string().nullable();
export const offerDetailSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  /** Estado que verá el destinatario (una oferta enviada con el enlace vencido consta «caducada» aunque el barrido no la haya marcado). */
  status: z.enum(OFFER_STATUSES),
  stored_status: z.enum(OFFER_STATUSES),
  recipient_email: z.string(),
  recipient_name: ts,
  entity_id: z.string().nullable(),
  title: z.string(),
  items: z.array(z.object({ description: z.string(), quantity: z.number(), unit_amount_cents: z.number(), kind: z.enum(OFFER_ITEM_KINDS as [OfferItemKind, ...OfferItemKind[]]).optional(), periods: z.number().int().optional() })),
  amount_cents: z.number().int(),
  currency: z.string(),
  billing_interval: z.enum(OFFER_INTERVALS),
  grants_plan: z.string().nullable(),
  plan_limits: z.record(z.string(), z.unknown()),
  engagement_template: ts,
  conditions: ts,
  validity_days: z.number().int(),
  terms_version: ts,
  content_sha256: ts,
  send_count: z.number().int(),
  sent_at: ts,
  last_sent_at: ts,
  expires_at: ts,
  first_viewed_at: ts,
  accepted_at: ts,
  accepted_by_email: ts,
  paid_at: ts,
  declined_at: ts,
  refunded_at: ts,
  cancelled_at: ts,
  cancelled_by: ts,
  has_link: z.boolean(),
  anonymised_at: ts,
  stripe_checkout_session_id: ts,
  stripe_subscription_id: ts,
  stripe_payment_intent_id: ts,
  stripe_refund_id: ts,
  sessions: z.array(z.object({ session_id: z.string(), state: z.enum(["open", "completed", "expired", "failed"]) })),
  refunds: z.array(z.object({ refund_id: z.string(), payment_intent_id: z.string(), full: z.boolean() })),
  sub_cancel_at: ts,
  sub_cancel_by: ts,
  created_by: ts,
  created_at: z.string(),
  updated_at: z.string(),
});
export type OfferDetail = z.infer<typeof offerDetailSchema>;

/** ¿Alguna sesión de Checkout consta completada? Pago en curso (método asíncrono sin liquidar) o ya cobrado. */
export const hasCompletedSession = (d: Pick<OfferDetail, "sessions">): boolean => d.sessions.some((s) => s.state === "completed");

/** Pago en curso: la oferta sigue aceptada (sin pagar) y alguna sesión consta completada. Cancelarla exige confirmación expresa. */
export const hasSettlingPayment = (d: Pick<OfferDetail, "sessions" | "stored_status">): boolean => d.stored_status === "accepted" && hasCompletedSession(d);

export function parseOfferDetail(raw: unknown): OfferDetail | null {
  if (raw === null || raw === undefined) return null;
  return offerDetailSchema.parse(raw);
}
