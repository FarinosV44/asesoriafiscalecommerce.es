import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import type Stripe from "stripe";
import { STRIPE_FEEDBACK, type CancelInput } from "@/content/cancel-reasons";
import type { PlanId } from "@/content/plans";
import { effectivePlan, planOfPrice, type Interval } from "./plans";
import type { BillingDeps } from "./events";
import { syncSubscription } from "./sync";

/**
 * Suscripción de plan de la persona (PLANUI): lectura para la pantalla y baja / reactivación por la API de Stripe.
 *
 * BAJA (decisión de diseño, docs/LAUNCH-PLAN.md y docs/BILLING.md): el portal de Stripe se configura SIN `subscription_cancel`; la baja
 * de Control se hace aquí, con motivo obligatorio, SIEMPRE al final del periodo pagado (`cancel_at_period_end`, nunca de golpe) y con
 * clave de idempotencia. Solo se toca la suscripción a la que apunta la fila `subscriptions` de la persona y solo si es de un plan
 * nuestro: las cuotas de una oferta (`metadata.ecc_offer_id`) y cualquier otra suscripción de la cuenta de Stripe NO se pueden dar de
 * baja desde aquí (§6: esas las gestiona ECC). La baja no depende de la puerta de lanzamiento: quien tiene una suscripción viva puede
 * salir siempre. Lo que cambia en Stripe se refleja con `syncSubscription` (el mismo código que el webhook, idempotente) y se anota
 * en `subscription_events` (motivo y comentario para el admin).
 */
export type SubscriptionErrorCode = "not_subscribed" | "not_cancellable" | "staff_scheduled" | "unavailable";

export class SubscriptionError extends Error {
  constructor(
    readonly code: SubscriptionErrorCode,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** Lo que la pantalla necesita de la suscripción, leído con la sesión de la persona (RLS: solo su fila). */
export interface PlanView {
  /** Plan efectivo: solo da acceso de pago una suscripción al corriente. */
  plan: PlanId;
  /** Plan de la suscripción viva aunque no esté al corriente (para nombrarla en la pantalla: impagada sigue siendo «Control»). Gratis sin suscripción viva. */
  subscriptionPlan: PlanId;
  status: string;
  interval: Interval | null;
  /** ISO, fin del periodo pagado (null sin suscripción viva). */
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  /** Suscripción de Stripe viva (activa, en prueba o impagada): se puede dar de baja, gestionar en el portal… */
  live: boolean;
  /** Tiene cliente en Stripe: el portal (método de pago, facturas) está disponible. */
  hasCustomer: boolean;
}

export const FREE_VIEW: PlanView = { plan: "free", subscriptionPlan: "free", status: "active", interval: null, periodEnd: null, cancelAtPeriodEnd: false, live: false, hasCustomer: false };

const LIVE_FOR_USER = new Set(["active", "trialing", "past_due", "unpaid"]);

/** Lectura de la fila de la persona. Un fallo de lectura se propaga: la pantalla muestra el error, no «plan Gratis» (sería una mentira). */
export async function loadPlanView(supabase: SupabaseClient, userId: string): Promise<PlanView> {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("plan,status,billing_interval,current_period_end,cancel_at_period_end,stripe_customer_id,stripe_subscription_id")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`subscriptions lookup: ${error.message}`);
  if (!data) return FREE_VIEW;
  const row = data as { plan: string; status: string; billing_interval: string | null; current_period_end: string | null; cancel_at_period_end: boolean; stripe_customer_id: string | null; stripe_subscription_id: string | null };
  const live = Boolean(row.stripe_subscription_id && LIVE_FOR_USER.has(row.status));
  return {
    plan: effectivePlan(row.plan, row.status),
    subscriptionPlan: live && (row.plan === "control" || row.plan === "empresa") ? row.plan : "free",
    status: row.status,
    interval: row.billing_interval === "month" || row.billing_interval === "year" ? row.billing_interval : null,
    periodEnd: live ? row.current_period_end : null,
    cancelAtPeriodEnd: live && row.cancel_at_period_end,
    live,
    hasCustomer: Boolean(row.stripe_customer_id),
  };
}

interface Own {
  sub: Stripe.Subscription;
  item: Stripe.SubscriptionItem;
  periodEnd: number;
}

const nowOf = (deps: BillingDeps) => (deps.now ?? (() => new Date()))();
const customerOf = (s: Stripe.Subscription) => (typeof s.customer === "string" ? s.customer : s.customer.id);

/**
 * La suscripción de plan de la persona, leída de Stripe (la fila local puede ir por detrás del webhook). Solo se llega a ella por la
 * fila de la propia persona, y se comprueba que es de un plan nuestro y no de una oferta. Un fallo de lectura se propaga.
 */
export async function loadOwnSubscription(deps: BillingDeps, userId: string): Promise<Own> {
  const { data: row, error } = await deps.db.from("subscriptions").select("stripe_customer_id,stripe_subscription_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`subscriptions lookup: ${error.message}`);
  const r = row as { stripe_customer_id: string | null; stripe_subscription_id: string | null } | null;
  if (!r?.stripe_subscription_id || !r.stripe_customer_id) throw new SubscriptionError("not_subscribed");
  const sub = await deps.stripe.subscriptions.retrieve(r.stripe_subscription_id);
  const item = sub.items.data[0];
  // Cuotas de oferta (ecc_offer_id), de Gestión por enlace de pago o de otro cliente: nunca se dan de baja desde la plataforma. Y solo
  // con UNA línea: si el equipo añadió otra a la suscripción de plan (una cuota), la baja de todo no es de la persona (F7).
  if (customerOf(sub) !== r.stripe_customer_id || sub.items.data.length !== 1 || !item || planOfPrice(item.price) === null || sub.metadata?.ecc_offer_id) throw new SubscriptionError("not_cancellable");
  if (!LIVE_FOR_USER.has(sub.status)) throw new SubscriptionError("not_subscribed");
  return { sub, item, periodEnd: item.current_period_end };
}

/**
 * ¿Está ya programada la baja al final DEL PERIODO PAGADO? `cancel_at` posterior al fin del periodo (un fin fijado por el equipo, tres
 * renovaciones más tarde) NO cuenta: Stripe seguiría cobrando hasta entonces (F4).
 */
const isCancelling = (s: Stripe.Subscription, periodEnd: number) => Boolean(s.cancel_at_period_end || (s.cancel_at != null && s.cancel_at <= periodEnd));
const iso = (sec: number) => new Date(sec * 1000).toISOString();

/** Nonce del formulario (uno por pintado de la pantalla): hexadecimal acotado; cualquier otra cosa se descarta. */
const NONCE = /^[a-f0-9]{16,64}$/;
const nonceOf = (n: string | null | undefined) => (n && NONCE.test(n) ? n : "0");

const isIdempotencyError = (e: unknown) => (e as { code?: string } | null)?.code === "idempotency_error" || (e as { type?: string } | null)?.type === "StripeIdempotencyError";

/**
 * Pide el cambio a Stripe y COMPRUEBA que lo hizo (F1): tras `update` se relee la suscripción y solo se da por hecho si el estado leído
 * es el pedido. Una clave de idempotencia ya usada devuelve la primera respuesta sin aplicar nada (o `idempotency_error` si cambian los
 * parámetros): en los dos casos se reintenta UNA vez con una clave nueva. Devuelve el objeto releído, que es el que se sincroniza.
 */
async function updateVerified(deps: BillingDeps, own: Own, params: Stripe.SubscriptionUpdateParams, key: string, applied: (s: Stripe.Subscription) => boolean): Promise<Stripe.Subscription> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const idempotencyKey = attempt === 0 ? key : `${key}-r${randomBytes(6).toString("hex")}`;
    try {
      await deps.stripe.subscriptions.update(own.sub.id, params, { idempotencyKey });
    } catch (e) {
      if (attempt === 0 && isIdempotencyError(e)) continue;
      throw e;
    }
    const fresh = await deps.stripe.subscriptions.retrieve(own.sub.id);
    if (applied(fresh)) return fresh;
  }
  throw new SubscriptionError("unavailable", "Stripe did not apply the change");
}

/** Refleja en la fila lo que Stripe acaba de hacer. Si falla no es un fallo de la operación: el webhook y la conciliación lo harán. */
async function reflect(deps: BillingDeps, sub: Stripe.Subscription): Promise<void> {
  try {
    await syncSubscription(deps.db, sub, nowOf(deps), deps.stripe);
  } catch (e) {
    console.error("[subscription:sync]", e instanceof Error ? e.message : e);
  }
}

/** Una fila `subscription_events`; un fallo no deshace lo ya hecho en Stripe (se registra y la operación sigue como hecha). */
async function record(db: SupabaseClient, row: Record<string, unknown>): Promise<void> {
  const { error } = await db.from("subscription_events").insert(row);
  if (error) console.error("[subscription:audit]", (error as { code?: string }).code ?? "", error.message.slice(0, 160));
}

/** Guarda el motivo de la baja: una fila por suscripción y periodo (la repetición la actualiza, no la duplica). */
async function recordCancel(db: SupabaseClient, userId: string, own: Own, input: CancelInput): Promise<void> {
  const price = own.item.price;
  const row = {
    user_id: userId,
    kind: "cancel_requested",
    stripe_subscription_id: own.sub.id,
    plan: planOfPrice(price),
    billing_interval: price.recurring?.interval === "year" ? "year" : "month",
    period_end: iso(own.periodEnd),
    reason: input.reason,
    comment: input.comment,
  };
  const { data: existing, error: readErr } = await db.from("subscription_events").select("id").eq("stripe_subscription_id", own.sub.id).eq("kind", "cancel_requested").eq("period_end", row.period_end).maybeSingle();
  if (readErr) return console.error("[subscription:audit]", readErr.message.slice(0, 160));
  if (existing) {
    const { error } = await db.from("subscription_events").update({ reason: row.reason, comment: row.comment, at: nowIso() }).eq("id", (existing as { id: unknown }).id);
    if (error) console.error("[subscription:audit]", error.message.slice(0, 160));
    return;
  }
  await record(db, row);
}
const nowIso = () => new Date().toISOString();

export interface CancelResult {
  /** ISO: hasta cuándo sigue activo el plan (fin del periodo pagado). */
  periodEnd: string;
  /** Ya estaba programada la baja: no se ha vuelto a pedir a Stripe (solo se ha guardado el último motivo). */
  alreadyCancelling: boolean;
}

/**
 * Da de baja AL FINAL del periodo pagado. Idempotente: si la baja ya está programada no vuelve a llamar a Stripe y solo actualiza el
 * motivo. La clave de idempotencia lleva el nonce del formulario (un doble envío del mismo formulario es una sola operación y una baja
 * posterior, desde otra pantalla, no recibe la respuesta de la anterior); no depende de la tabla de auditoría, que es best-effort.
 * A Stripe solo va el CÓDIGO del motivo: el texto libre queda en nuestra tabla (puede llevar datos personales).
 */
export async function cancelAtPeriodEnd(deps: BillingDeps, userId: string, input: CancelInput, nonce?: string | null): Promise<CancelResult> {
  const own = await loadOwnSubscription(deps, userId);
  if (isCancelling(own.sub, own.periodEnd)) {
    await recordCancel(deps.db, userId, own, input);
    return { periodEnd: iso(own.periodEnd), alreadyCancelling: true };
  }
  const fresh = await updateVerified(
    deps,
    own,
    { cancel_at_period_end: true, cancellation_details: { feedback: STRIPE_FEEDBACK[input.reason] } },
    `ecc-cancel-${own.sub.id}-${own.periodEnd}-${nonceOf(nonce)}`,
    (s) => isCancelling(s, own.periodEnd),
  );
  await reflect(deps, fresh);
  await recordCancel(deps.db, userId, own, input);
  return { periodEnd: iso(own.periodEnd), alreadyCancelling: false };
}

/** ¿Pidió la persona, en la app, la baja de ESTE periodo? Solo esa se puede deshacer desde la app (F2). */
async function requestedInApp(db: SupabaseClient, subId: string, periodEnd: number): Promise<boolean> {
  const { data, error } = await db.from("subscription_events").select("id").eq("stripe_subscription_id", subId).eq("kind", "cancel_requested").eq("period_end", iso(periodEnd)).limit(1);
  if (error) throw new Error(`subscription_events lookup: ${error.message}`);
  return (data ?? []).length > 0;
}

/**
 * Deshace la baja programada mientras el periodo pagado siga vigente. Idempotente: sin baja programada no hace nada. Solo deshace una
 * baja pedida en la app: la programada por el equipo (p. ej. tras una disputa) se queda y se pide contactar con ECC (F2).
 */
export async function reactivate(deps: BillingDeps, userId: string, nonce?: string | null): Promise<{ reactivated: boolean }> {
  const own = await loadOwnSubscription(deps, userId);
  if (!isCancelling(own.sub, own.periodEnd)) return { reactivated: false };
  if (!(await requestedInApp(deps.db, own.sub.id, own.periodEnd))) throw new SubscriptionError("staff_scheduled", "The scheduled end was not requested in the app");
  // Si tras quitar la baja queda un `cancel_at` fijado desde fuera, no se promete una reactivación que no es (updateVerified falla).
  const fresh = await updateVerified(deps, own, { cancel_at_period_end: false }, `ecc-reactivate-${own.sub.id}-${own.periodEnd}-${nonceOf(nonce)}`, (s) => !s.cancel_at_period_end && !s.cancel_at);
  await reflect(deps, fresh);
  await record(deps.db, { user_id: userId, kind: "reactivated", stripe_subscription_id: own.sub.id, plan: planOfPrice(own.item.price), billing_interval: own.item.price.recurring?.interval === "year" ? "year" : "month", period_end: iso(own.periodEnd) });
  return { reactivated: true };
}
