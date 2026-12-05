import { z } from "zod";
import { LIMIT_KEYS } from "@/content/plan-limits";

/**
 * Entrada de una oferta personalizada, validada en la frontera del servidor ANTES de llegar a la base (que vuelve a validarlo todo:
 * restricciones de fila y disparador). Mismos límites que supabase/migrations/20261206110000_offers.sql. Importes en céntimos
 * enteros, sin IVA; moneda siempre euro.
 */
export const OFFER_INTERVALS = ["one_off", "month", "quarter", "year"] as const;
export type OfferInterval = (typeof OFFER_INTERVALS)[number];

export const OFFER_STATUSES = ["draft", "sent", "viewed", "accepted", "paid", "expired", "cancelled"] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];

export const OFFER_DEFAULT_VALIDITY_DAYS = 30;
export const OFFER_MAX_VALIDITY_DAYS = 90;
export const OFFER_MAX_ITEMS = 20;
export const OFFER_MAX_AMOUNT_CENTS = 100_000_000;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const offerItemSchema = z.strictObject({
  description: text(1, 200),
  quantity: z.number().int().min(1).max(100),
  unit_amount_cents: z.number().int().min(1).max(999_999_999),
});
export type OfferItem = z.infer<typeof offerItemSchema>;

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
  recipient_email: z.string().trim().toLowerCase().max(254).regex(/^[^@\s]+@[^@\s]+\.[^@\s]+$/, "email"),
  recipient_name: text(1, 120).nullable(),
  entity_id: z.uuid().nullable(),
  title: text(1, 200),
  items: z.array(offerItemSchema).min(1).max(OFFER_MAX_ITEMS),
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
  .refine((v) => !hasLimits(v) || v.grants_plan === "empresa", { message: "limits_need_plan", path: ["plan_limits"] });
export type CreateOfferInput = z.input<typeof createOfferSchema>;

/**
 * Cambio de un borrador: solo los campos presentes se modifican (al menos uno). Si no viene grants_plan, la combinación con el valor
 * guardado la comprueba la base (restricción offers_limits_need_plan); aquí solo se corta lo evidente.
 */
export const updateOfferSchema = base
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "empty_update" })
  .refine((v) => !(hasLimits(v) && v.grants_plan === null), { message: "limits_need_plan", path: ["plan_limits"] });
export type UpdateOfferInput = z.input<typeof updateOfferSchema>;

/** Total sin IVA de unas partidas, en céntimos (la misma cuenta que la base). */
export const offerTotalCents = (items: readonly Pick<OfferItem, "quantity" | "unit_amount_cents">[]): number =>
  items.reduce((sum, i) => sum + i.quantity * i.unit_amount_cents, 0);

/** Lo que ve el destinatario (campos de public.offer_lookup). */
export interface PublicOffer {
  id: string;
  reference: string;
  /** Estado EFECTIVO: una oferta con el enlace vencido sale `expired` aunque el barrido aún no la marcara. */
  status: OfferStatus;
  recipient_email: string;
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
  entity_id: string | null;
  accepted_at: string | null;
  paid_at: string | null;
}
