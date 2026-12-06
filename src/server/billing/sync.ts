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
  /** ISO del fin programado (`cancel_at`), el que sea; la pantalla enseña esta fecha cuando es posterior al fin del periodo. */
  cancel_at: string | null;
  billing_interval: Interval | null;
}

export function expectedState(sub: Stripe.Subscription): ExpectedState {
  const item = sub.items.data[0];
  // Cobro en pausa (pause_collection): Stripe deja el estado en «active» pero no cobra; sin cobro no hay acceso de pago.
  // Una suscripción cancelada gana a la pausa: la pausa puede quedar puesta en una suscripción ya terminada.
  const base = normalizeStatus(sub.status);
  const status = base !== "canceled" && sub.pause_collection ? "unpaid" : base;
  const ended = status === "canceled";
  const periodEnd = item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null;
  const raw = item?.price.recurring?.interval;
  const interval: Interval | null = raw === "month" ? "month" : raw === "year" ? "year" : null;
  return {
    plan: ended ? "free" : planOfPrice(item?.price),
    status: ended ? "canceled" : status,
    stripe_subscription_id: ended ? null : sub.id,
    current_period_end: ended ? null : periodEnd,
    // «Baja al final del periodo»: solo si el fin programado no pasa del periodo pagado. Un `cancel_at` posterior (fijado por el equipo)
    // no lo es: el plan sigue renovándose hasta esa fecha, que se guarda en `cancel_at` y se enseña tal cual.
    cancel_at_period_end: ended ? false : Boolean(sub.cancel_at_period_end || (sub.cancel_at != null && item?.current_period_end != null && sub.cancel_at <= item.current_period_end)),
    cancel_at: ended || sub.cancel_at == null ? null : new Date(sub.cancel_at * 1000).toISOString(),
    billing_interval: ended ? null : interval,
  };
}

/** Qué hizo la sincronización con la suscripción (para los informes y las pruebas; ninguno es un error). */
export type SyncOutcome = "synced" | "unlinked" | "unrecognized_price" | "stale" | "duplicate_live";

const LIVE_LOCAL = new Set(["active", "trialing", "past_due", "incomplete", "unpaid"]);
const isMissing = (e: unknown) => (e as { code?: string; statusCode?: number })?.code === "resource_missing" || (e as { statusCode?: number })?.statusCode === 404;

/**
 * Sincroniza la fila `subscriptions` del cliente de Stripe con la suscripción dada. Reglas (U7, revisión R4 y S1):
 *  - Cliente sin usuario vinculado: se IGNORA y se registra (el evento queda procesado; un bucle de 500 no arregla nada y la
 *    cuenta de Stripe puede tener clientes que no son de la plataforma).
 *  - Suscripción cuyo Price no es de un plan nuestro (p. ej. cuotas de Gestión por enlace de pago, D-063): se IGNORA y se registra,
 *    salvo que sea la que la fila ya apunta (entonces solo se actualiza el estado, nunca el plan).
 *  - Solo se escribe si la fila no apunta a ninguna suscripción o apunta a esta misma. Si apunta a OTRA que sigue viva, no se pisa:
 *    se anota el desajuste `duplicate_live` para revisión humana. El plan sale siempre de ESTA suscripción, nunca se arrastra.
 *  - Una suscripción terminada solo limpia la fila si es la que la fila apunta.
 * `stripe` es opcional: con él se comprueba en Stripe si la suscripción anterior sigue viva; sin él se decide por el estado local.
 */
export async function syncSubscription(db: SupabaseClient, sub: Stripe.Subscription, now: Date = new Date(), stripe?: Stripe): Promise<SyncOutcome> {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const state = expectedState(sub);
  const ended = state.status === "canceled";

  const { data: row, error: findErr } = await db.from("subscriptions").select("user_id,status,stripe_subscription_id").eq("stripe_customer_id", customerId).maybeSingle();
  if (findErr) throw new Error(`subscriptions lookup: ${findErr.message}`);
  if (!row) {
    console.error("[billing] subscription of a Stripe customer without a linked user, ignored", sub.id);
    // Un Price que no es de un plan nuestro (p. ej. cobros de otra cosa en la misma cuenta) se ignora sin más. Una suscripción de
    // NUESTRO plan viva sin usuario vinculado es un cobro que no da acceso a nadie: queda como desajuste abierto para el admin.
    if (!ended && planOfPrice(sub.items.data[0]?.price) !== null) await recordUnlinkedCustomer(db, customerId, sub.id);
    return "unlinked";
  }
  const current = row.stripe_subscription_id as string | null;
  const write = async (values: object) => {
    const { error } = await db.from("subscriptions").update({ ...values, reconciled_at: now.toISOString() }).eq("user_id", row.user_id);
    if (error) throw new Error(`subscriptions update: ${error.message}`);
  };

  if (ended) {
    // Un evento antiguo de una suscripción ya sustituida (o una que nunca fue la de la fila) no debe borrar la vigente.
    if (current !== sub.id) return "stale";
    await write(state);
    return "synced";
  }

  const { plan, ...rest } = state;
  if (plan === null) {
    console.error("[billing] unrecognised Stripe price on a live subscription, plan untouched", sub.id, sub.items.data[0]?.price.id ?? "");
    if (current !== sub.id) return "unrecognized_price";
    await write(rest);
    return "unrecognized_price";
  }

  if (current && current !== sub.id && (await otherStillLive(stripe, current, row.status as string))) {
    await recordDuplicateLive(db, row.user_id as string, customerId, current, sub.id);
    return "duplicate_live";
  }
  await write(state);
  return "synced";
}

/** Anota (sin duplicar: índice único del desajuste abierto por cliente y tipo) una suscripción de plan de un cliente sin usuario. Solo ids. */
async function recordUnlinkedCustomer(db: SupabaseClient, customerId: string, subscriptionId: string): Promise<void> {
  const { data: open, error: readErr } = await db.from("billing_discrepancies").select("id").eq("stripe_customer_id", customerId).eq("kind", "unlinked_customer").eq("status", "open").maybeSingle();
  if (readErr) throw new Error(`billing_discrepancies lookup: ${readErr.message}`);
  if (open) return;
  const { error } = await db.from("billing_discrepancies").insert({ run_id: null, user_id: null, stripe_customer_id: customerId, stripe_subscription_id: subscriptionId, kind: "unlinked_customer", detail: { subscription: subscriptionId }, status: "open" });
  // 23505: ya consta un desajuste abierto de este cliente.
  if (error && (error as { code?: string }).code !== "23505") throw new Error(`billing_discrepancies insert: ${error.message}`);
}

/** ¿Sigue viva la suscripción a la que apunta la fila? Con Stripe se pregunta; sin él, se fía del estado local. */
async function otherStillLive(stripe: Stripe | undefined, subscriptionId: string, localStatus: string): Promise<boolean> {
  if (!stripe) return LIVE_LOCAL.has(localStatus);
  try {
    const other = await stripe.subscriptions.retrieve(subscriptionId);
    return normalizeStatus(other.status) !== "canceled";
  } catch (e) {
    if (isMissing(e)) return false;
    throw e;
  }
}

/** Anota (sin duplicar: hay un índice único del desajuste abierto por cliente y tipo) dos suscripciones vivas en un mismo cliente. Solo ids. */
async function recordDuplicateLive(db: SupabaseClient, userId: string, customerId: string, keptId: string, otherId: string): Promise<void> {
  console.error("[billing] second live subscription on a linked customer, row left as it was (duplicate_live)", otherId);
  const detail = { kept_subscription: keptId, other_subscription: otherId };
  const { data: open, error: readErr } = await db.from("billing_discrepancies").select("id").eq("stripe_customer_id", customerId).eq("kind", "duplicate_live").eq("status", "open").maybeSingle();
  if (readErr) throw new Error(`billing_discrepancies lookup: ${readErr.message}`);
  if (open) {
    const { error } = await db.from("billing_discrepancies").update({ detail, stripe_subscription_id: otherId }).eq("id", (open as { id: string }).id);
    if (error) throw new Error(`billing_discrepancies update: ${error.message}`);
    return;
  }
  const { error } = await db.from("billing_discrepancies").insert({ run_id: null, user_id: userId, stripe_customer_id: customerId, stripe_subscription_id: otherId, kind: "duplicate_live", detail, status: "open" });
  // 23505: otro evento lo acaba de anotar; el desajuste ya consta.
  if (error && (error as { code?: string }).code !== "23505") throw new Error(`billing_discrepancies insert: ${error.message}`);
}

/** Id de suscripción de una factura (API basil y posteriores: invoice.parent.subscription_details). */
export function subscriptionIdOfInvoice(inv: Stripe.Invoice): string | null {
  const s = inv.parent?.subscription_details?.subscription;
  if (!s) return null;
  return typeof s === "string" ? s : s.id;
}
