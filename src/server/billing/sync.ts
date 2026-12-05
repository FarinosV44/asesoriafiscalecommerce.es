import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import type { PlanId } from "@/content/plans";
import { normalizeStatus, planOfPrice } from "./plans";

/**
 * Sincroniza la suscripción de Stripe con public.subscriptions (solo service_role).
 * El usuario se resuelve por stripe_customer_id, que se guarda ANTES de abrir el Checkout (checkout.ts, ensureCustomer), así
 * que el orden de llegada de los eventos no importa. Nunca se usa metadata como fuente principal.
 */
type Interval = "month" | "year";

/** Lo que la fila local debe decir de una suscripción de Stripe. Función pura: la usan la sincronización y la conciliación. */
export interface ExpectedState {
  /** null = suscripción viva con un Price que no reconocemos: el plan local NO se toca (se informa como desajuste). */
  plan: PlanId | null;
  status: string;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  billing_interval: Interval | null;
}

export function expectedState(sub: Stripe.Subscription): ExpectedState {
  const item = sub.items.data[0];
  const status = normalizeStatus(sub.status);
  const ended = status === "canceled";
  const periodEnd = item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null;
  const raw = item?.price.recurring?.interval;
  const interval: Interval | null = raw === "month" ? "month" : raw === "year" ? "year" : null;
  return {
    plan: ended ? "free" : planOfPrice(item?.price),
    status: ended ? "canceled" : status,
    stripe_subscription_id: ended ? null : sub.id,
    current_period_end: ended ? null : periodEnd,
    cancel_at_period_end: ended ? false : Boolean(sub.cancel_at_period_end || sub.cancel_at),
    billing_interval: ended ? null : interval,
  };
}

export async function syncSubscription(db: SupabaseClient, sub: Stripe.Subscription, now: Date = new Date()): Promise<void> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const state = expectedState(sub);
  const ended = state.status === "canceled";

  const { data: row, error: findErr } = await db.from("subscriptions").select("user_id,stripe_subscription_id").eq("stripe_customer_id", customerId).maybeSingle();
  if (findErr) throw new Error(`subscriptions lookup: ${findErr.message}`);
  // La cuenta de Stripe es solo de ECC: un cliente sin usuario vinculado no es de otra marca, es un fallo. El evento queda `failed`
  // y se reintenta (borrado de cuenta: el procedimiento de U10 cancela antes la suscripción).
  if (!row) throw new Error(`Stripe customer without a linked user: ${customerId}`);
  // Un evento antiguo de una suscripción ya sustituida (cancelada hace tiempo, llegado tarde o reprocesado) no debe borrar la vigente.
  if (ended && row.stripe_subscription_id && row.stripe_subscription_id !== sub.id) return;

  // Un Price que no reconocemos nunca degrada una suscripción viva: se deja el plan como estaba y queda para revisión.
  const { plan, ...rest } = state;
  const { error } = await db
    .from("subscriptions")
    .update({ ...(plan === null ? rest : state), reconciled_at: now.toISOString() })
    .eq("user_id", row.user_id);
  if (error) throw new Error(`subscriptions update: ${error.message}`);
  if (plan === null) console.error("[billing] unrecognised Stripe price on a live subscription", sub.id, sub.items.data[0]?.price.id ?? "");
}

/** Id de suscripción de una factura (API basil y posteriores: invoice.parent.subscription_details). */
export function subscriptionIdOfInvoice(inv: Stripe.Invoice): string | null {
  const s = inv.parent?.subscription_details?.subscription;
  if (!s) return null;
  return typeof s === "string" ? s : s.id;
}
