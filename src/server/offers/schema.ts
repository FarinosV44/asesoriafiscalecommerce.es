import { z } from "zod";
import { LIMIT_KEYS } from "@/content/plan-limits";
import { introDurationMonths, itemKind, lineCents, OFFER_ITEM_KINDS, offerChargedCents, type OfferItemKind } from "@/lib/offers/totals";

/**
 * Entrada de una oferta personalizada, validada en la frontera del servidor ANTES de llegar a la base (que vuelve a validarlo todo:
 * restricciones de fila y disparador). Mismos límites que supabase/migrations/20261206110000_offers.sql. Importes en céntimos
 * enteros, sin IVA; moneda siempre euro.
 */
export const OFFER_INTERVALS = ["one_off", "month", "quarter", "year"] as const;
export type OfferInterval = (typeof OFFER_INTERVALS)[number];

export const OFFER_STATUSES = ["draft", "sent", "viewed", "accepted", "paid", "declined", "refunded", "expired", "cancelled"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_DEFAULT_VALIDITY_DAYS = 30;
export const OFFER_MAX_VALIDITY_DAYS = 90;
export const OFFER_MAX_ITEMS = 20;
/** Total sin IVA de una oferta. */
export const OFFER_MAX_AMOUNT_CENTS = 100_000_000;
/** Importe unitario de una partida. */
export const OFFER_MAX_UNIT_CENTS = 99_999_999;

/** Minúsculas SOLO ASCII, como la base (lower(x collate "C")): el signo Kelvin (U+212A) no se pliega a «k». */
const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/**
 * Partida. `kind` (D-089): `fee` (por defecto) honorario de ECC; `suplido` gasto de terceros, informativo y sin IVA de ECC; `discount`
 * descuento sobre los honorarios (cantidad 1; con `periods` es el precio reducido de entrada de una cuota). Mismas reglas que
 * `app_private.valid_offer_items`; el descuento ligado a la periodicidad lo comprueba `offerItemsRules`.
 */
export const offerItemSchema = z.strictObject({
  description: text(1, 200),
  quantity: z.number().int().min(1).max(100),
  unit_amount_cents: z.number().int().min(1).max(OFFER_MAX_UNIT_CENTS),
  kind: z.enum(OFFER_ITEM_KINDS as [OfferItemKind, ...OfferItemKind[]]).optional(),
  periods: z.number().int().min(1).max(12).optional(),
});
export type OfferItem = z.infer<typeof offerItemSchema>;

/**
 * Reglas de conjunto de las partidas (las de la base: valid_offer_items y offers_items_fit_interval): al menos un honorario; a lo sumo
 * un descuento, de cantidad 1, menor que los honorarios; `periods` solo en un descuento; el descuento de paquete (sin `periods`) solo en
 * un pago único y el precio de entrada (con `periods`) solo en una cuota mensual (hasta 12) o trimestral (hasta 4). Devuelve el motivo o null.
 */
export function offerItemsRules(items: readonly OfferItem[], interval: OfferInterval | undefined): string | null {
  const fees = items.filter((i) => itemKind(i) === "fee");
  const discounts = items.filter((i) => itemKind(i) === "discount");
  if (fees.length < 1) return "no_fee";
  if (discounts.length > 1) return "one_discount";
  if (items.some((i) => i.periods !== undefined && itemKind(i) !== "discount")) return "periods_only_discount";
  const gross = fees.reduce((n, i) => n + lineCents(i), 0);
  // Los honorarios BRUTOS (antes del descuento) también caben en el tope: es lo que valida la base.
  if (gross > OFFER_MAX_AMOUNT_CENTS) return "fees_too_large";
  const d = discounts[0];
  if (d) {
    if (d.quantity !== 1) return "discount_quantity";
    if (d.unit_amount_cents >= gross) return "discount_too_large";
    if (interval !== undefined) {
      if (d.periods === undefined && interval !== "one_off") return "discount_needs_one_off";
      if (d.periods !== undefined && !(interval === "month" || interval === "quarter")) return "intro_needs_recurring";
      if (d.periods !== undefined && introDurationMonths(interval, d.periods) === null) return "intro_periods";
    }
  }
  const suplidos = items.filter((i) => itemKind(i) === "suplido").reduce((n, i) => n + lineCents(i), 0);
  if (suplidos > OFFER_MAX_AMOUNT_CENTS) return "suplidos_too_large";
  return null;
}

const limitsSchema = z
  .strictObject({
    entities: z.number().int().min(0).nullable(),
    seats: z.number().int().min(0).nullable(),
    storageMb: z.number().int().min(0),
    importsPerMonth: z.number().int().min(0),
    apiPrivate: z.boolean(),
  })
  .partial();
// Las claves deben ser las de PlanLimits (la prueba lo comprueba contra LIMIT_KEYS).
export const OFFER_LIMIT_KEYS = LIMIT_KEYS;

const base = z.strictObject({
  recipient_email: z.string().trim().max(254).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "email").transform(asciiLower),
  recipient_name: text(1, 120).nullable(),
  entity_id: z.uuid().nullable(),
  title: text(1, 200),
  items: z
    .array(offerItemSchema)
    .min(1)
    .max(OFFER_MAX_ITEMS)
    .refine((items) => offerChargedCents(items) <= OFFER_MAX_AMOUNT_CENTS, { message: "total_too_large" }),
  billing_interval: z.enum(OFFER_INTERVALS),
  grants_plan: z.literal("empresa").nullable(),
  plan_limits: limitsSchema,
  engagement_template: z.string().regex(/^[a-z0-9-]{1,60}$/).nullable(),
  conditions: z.string().max(8000).nullable(),
  validity_days: z.number().int().min(1).max(OFFER_MAX_VALIDITY_DAYS),
});

const hasLimits = (v: { plan_limits?: object }) => v.plan_limits !== undefined && Object.keys(v.plan_limits).length > 0;

/** Alta de un borrador: destinatario, título y partidas son obligatorios; el resto tiene valor por defecto en la base. */
export const createOfferSchema = base
  .partial()
  .required({ recipient_email: true, title: true, items: true })
  .refine((v) => !hasLimits(v) || v.grants_plan === "empresa", { message: "limits_need_plan", path: ["plan_limits"] })
  .refine((v) => offerItemsRules(v.items, v.billing_interval ?? "one_off") === null, { message: "items_rules", path: ["items"] });
export type CreateOfferInput = z.input<typeof createOfferSchema>;

/**
 * Cambio de un borrador: solo los campos presentes se modifican (al menos uno). Si no viene grants_plan, la combinación con el valor
 * guardado la comprueba la base (restricción offers_limits_need_plan); aquí solo se corta lo evidente.
 */
export const updateOfferSchema = base
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "empty_update" })
  .refine((v) => !(hasLimits(v) && v.grants_plan === null), { message: "limits_need_plan", path: ["plan_limits"] })
  // Sin `items` no hay nada que comprobar; sin `billing_interval` la combinación con la periodicidad guardada la comprueba la base.
  .refine((v) => v.items === undefined || offerItemsRules(v.items, v.billing_interval) === null, { message: "items_rules", path: ["items"] });
export type UpdateOfferInput = z.input<typeof updateOfferSchema>;

/**
 * Total sin IVA que cobra la oferta, en céntimos (la misma cuenta que `app_private.offer_items_total`): honorarios menos el descuento de
 * paquete. Los suplidos y el precio reducido de entrada no entran (ver `src/lib/offers/totals.ts`).
 */
export const offerTotalCents = (items: readonly Pick<OfferItem, "kind" | "quantity" | "unit_amount_cents" | "periods">[]): number => offerChargedCents(items);

/**
 * Lo que ve quien tiene el enlace (campos de public.offer_lookup). En estados finales o con dinero (pagada, declinada, devuelta,
 * caducada, cancelada) SOLO referencia y estado. El correo viene enmascarado (a***@dominio) y sin la empresa vinculada: para
 * precargar el alta el servidor usa `offerRecipientEmail`.
 */
export interface PublicOfferFinal {
  reference: string;
  status: "paid" | "declined" | "refunded" | "expired" | "cancelled";
}
export interface PublicOfferOpen {
  id: string;
  reference: string;
  status: "sent" | "viewed" | "accepted";
  recipient_email_masked: string;
  recipient_name: string | null;
  title: string;
  items: OfferItem[];
  amount_cents: number;
  currency: "eur";
  billing_interval: OfferInterval;
  grants_plan: "empresa" | null;
  plan_limits: Record<string, unknown>;
  conditions: string | null;
  terms_version: string | null;
  expires_at: string | null;
  sent_at: string | null;
}
export type PublicOffer = PublicOfferOpen | PublicOfferFinal;
/** ¿Hay contenido (se puede aceptar o pagar)? Los estados finales solo traen referencia y estado. */
export const isOpenOffer = (o: PublicOffer): o is PublicOfferOpen => "id" in o;
