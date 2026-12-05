import type Stripe from "stripe";
import type { PlanId } from "@/content/plans";
import { isPlanId } from "@/content/plan-limits";

/**
 * Correspondencia entre Stripe y los planes de ECC (D-063). Solo Control se vende en autoservicio; Empresa es a medida
 * (excepción del admin o acuerdo) y Gestión no es una suscripción. Los ids de plan son los de la base de datos.
 * Los Prices se crean con scripts/stripe-setup.mjs: `metadata.ecc_plan` los identifica y su id va en el entorno.
 */
export type Interval = "month" | "year";
export const INTERVALS: readonly Interval[] = ["month", "year"];

/** Variables de entorno con el id del Price de Control de cada periodo. */
export const CONTROL_PRICE_ENV: Record<Interval, string> = { month: "STRIPE_PRICE_CONTROL_MONTHLY", year: "STRIPE_PRICE_CONTROL_YEARLY" };

export function controlPriceId(interval: Interval, env: Record<string, string | undefined> = process.env): string | null {
  const v = env[CONTROL_PRICE_ENV[interval]];
  return v && /^price_[A-Za-z0-9]{6,100}$/.test(v) ? v : null;
}

/** Lo mínimo de un Price de Stripe que hace falta para identificar el plan. */
export interface PriceLike {
  id?: string;
  metadata?: Record<string, string> | null;
}

/**
 * Plan de un Price de Stripe. Manda `metadata.ecc_plan` (la escribe scripts/stripe-setup.mjs en TODOS los Prices); el id del
 * entorno es el respaldo. null = Price no reconocido: una suscripción viva con él NO degrada el plan, queda para revisión.
 */
export function planOfPrice(price: PriceLike | null | undefined, env: Record<string, string | undefined> = process.env): PlanId | null {
  if (!price) return null;
  const meta = price.metadata?.ecc_plan;
  if (meta === "control" || meta === "empresa") return meta;
  if (price.id && INTERVALS.some((i) => env[CONTROL_PRICE_ENV[i]] === price.id)) return "control";
  return null;
}

/** Estados de Stripe que conservamos tal cual; el resto se reduce a uno de estos. */
export function normalizeStatus(s: string): "active" | "trialing" | "past_due" | "canceled" | "incomplete" | "unpaid" {
  switch (s) {
    case "active":
    case "trialing":
    case "past_due":
    case "canceled":
    case "incomplete":
    case "unpaid":
      return s;
    case "incomplete_expired":
      return "canceled";
    case "paused":
      return "unpaid";
    default:
      return "incomplete";
  }
}

/** Plan efectivo de una suscripción: solo da acceso de pago si está al corriente. */
export function effectivePlan(plan: string, status: string): PlanId {
  return isPlanId(plan) && (status === "active" || status === "trialing") ? plan : "free";
}

/** Estados de una suscripción de Stripe que siguen vivas (puede haber cobro o acceso pendiente): no se abre otra encima. */
export const LIVE_STATUSES: ReadonlySet<string> = new Set(["active", "trialing", "past_due", "incomplete", "unpaid", "paused"]);

/** Suscripciones de Stripe que dan un plan nuestro y siguen vivas (las de Gestión por enlace de pago, sin ecc_plan, no cuentan). */
export const liveOwnPlans = (subs: readonly Stripe.Subscription[]): Stripe.Subscription[] =>
  subs.filter((x) => LIVE_STATUSES.has(x.status) && planOfPrice(x.items.data[0]?.price) !== null);
