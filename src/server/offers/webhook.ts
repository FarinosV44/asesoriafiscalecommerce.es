import "server-only";
import type Stripe from "stripe";
import { expectedPaidSubtotalCents } from "@/lib/offers/totals";
import { OFFER_METADATA_KEY } from "./checkout-params";
import { OfferError } from "./errors";
import {
  isOfferSubscriptionCancelMarked,
  lookupOfferByStripe,
  markOfferPaid,
  markOfferRefunded,
  recordOfferInitiatedRefund,
  recordOfferSession,
  type InitiatedRefundReason,
  type OfferDeps,
  type PaidOutcome,
} from "./service";

/**
 * Eventos de Stripe de las ofertas personalizadas (docs/OFFERS.md, O3, puntos 6 a 9). Lo llama `handleEvent` (src/server/billing/events.ts)
 * ANTES del flujo del plan Control y de los cobros de servicios, dentro del mismo webhook firmado e idempotente (`claim_stripe_event`): no
 * hay otro endpoint. Devuelve `handled` si el evento es de una oferta (y entonces no pasa por `syncSubscription` ni por los cobros de
 * servicios, salvo `charge.refunded`, que también cierra la fila de service_payments) o `not_offer`.
 *
 * Enrutado (F5, R3-2). La metadata `ecc_offer_id` (la ponemos siempre al abrir el Checkout: sesión, PaymentIntent, factura y suscripción)
 * es solo una PISTA para saber que el evento puede ser de una oferta; la oferta se confirma SIEMPRE con la base (`lookupOfferByStripe`, que
 * solo conoce ids que ella misma recibió). Sin pista, el evento no es de una oferta y sigue su camino de siempre. Con pista y sin
 * confirmación (evento adelantado), o con una pista que no coincide con la oferta que dice la base, el evento FALLA (5xx): Stripe y la
 * conciliación lo reintentan y, si no se resuelve, queda `failed` para revisión humana. Nunca se actúa sobre metadata sin confirmar.
 *
 * Pago (punto 7). Solo `checkout.session.completed` con `payment_status = paid` o `async_payment_succeeded` marcan la oferta pagada
 * (`markOfferPaid` con `expectedPaidSubtotalCents`: Stripe da el subtotal ANTES del descuento de paquete). `completed` sin cobrar solo anota
 * la sesión. `duplicate` y `not_payable` devuelven el cobro de ESA sesión; `payment_mismatch` también, y alertan. Tras `paid` (o un
 * reintento `already_paid`) se refleja el cobro en service_payments (solo desde aquí y ya pagado, F6) y se avisa al equipo. Pagar no
 * inicia el encargo (D-045). Las cuotas recurrentes siguen cerradas (`OFFER_RECURRING_PORTAL_READY`): un cobro en modo suscripción falla
 * a propósito para revisión humana (no se puede abrir desde la plataforma).
 *
 * Devoluciones (punto 8): cada devolución del cargo va a `markOfferRefunded`; `not_refundable` (el pago aún no consta) hace fallar el evento.
 * Bajas de suscripción (punto 9): una baja no marcada por el personal se registra y se avisa; el estado de la oferta no cambia.
 *
 * Todo es idempotente (la base decide con sus estados; Stripe con claves de idempotencia) y los registros llevan solo ids de Stripe y de
 * la oferta, nunca datos personales.
 */
export interface OfferWebhookDeps {
  stripe: Pick<Stripe, "checkout" | "refunds" | "subscriptions" | "paymentIntents">;
  offers: OfferDeps;
  /** Aviso al equipo de una oferta pagada (en producción, tras responder; deduplicado por oferta en email_log). Nunca debe lanzar. */
  notifyPaid?: (input: { offerId: string; reference: string; amountCents: number; userId: string }) => void;
  /** Alerta para el personal (registro sin datos personales). */
  alert?: (code: string, ids: Record<string, string | null>) => void;
}

export type OfferRouting = "handled" | "not_offer";

export class OfferWebhookError extends Error {
  constructor(readonly code: "offer_unconfirmed" | "offer_metadata_mismatch" | "offer_recurring_not_open" | "offer_payment_shape" | "offer_service_payment") {
    super(code);
    this.name = "OfferWebhookError";
  }
}

const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{1,200}$/;
const PAYMENT_INTENT_ID = /^pi_[A-Za-z0-9]{1,200}$/;
const SUBSCRIPTION_ID = /^sub_[A-Za-z0-9]{1,200}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const idOf = (v: string | { id: string } | null | undefined): string | null => (typeof v === "string" ? v : (v?.id ?? null));
const hintOf = (metadata: Stripe.Metadata | null | undefined): string | null => {
  const v = metadata?.[OFFER_METADATA_KEY];
  return typeof v === "string" && v.length > 0 ? v : null;
};
const defaultAlert = (code: string, ids: Record<string, string | null>) => console.error("[offers] alert:", code, JSON.stringify(ids));

/** Confirma con la base la oferta de la pista. Sin pista: no es de una oferta. Con pista sin confirmar o distinta: el evento falla. */
function confirm(deps: OfferWebhookDeps, hint: string | null, resolved: string | null, ids: Record<string, string | null>): string | null {
  if (!resolved) {
    if (hint) throw new OfferWebhookError("offer_unconfirmed");
    return null;
  }
  if (hint && hint !== resolved) {
    (deps.alert ?? defaultAlert)("offer_metadata_mismatch", { ...ids, offer: resolved });
    throw new OfferWebhookError("offer_metadata_mismatch");
  }
  return resolved;
}

/** Oferta de una sesión del historial (también una sustituida). */
async function offerOfSession(deps: OfferWebhookDeps, sessionId: string): Promise<string | null> {
  return SESSION_ID.test(sessionId) ? lookupOfferByStripe(deps.offers, { sessionId }) : null;
}

/** Oferta de una suscripción: enlazada, o por la sesión de Checkout que la creó (la suscripción puede llegar antes que el pago). */
async function offerOfSubscription(deps: OfferWebhookDeps, subscriptionId: string): Promise<string | null> {
  if (!SUBSCRIPTION_ID.test(subscriptionId)) return null;
  const linked = await lookupOfferByStripe(deps.offers, { subscriptionId });
  if (linked) return linked;
  const list = await deps.stripe.checkout.sessions.list({ subscription: subscriptionId, limit: 1 });
  const s = list.data[0];
  return s ? offerOfSession(deps, s.id) : null;
}

/** Oferta de un PaymentIntent: el de la oferta o de una devolución registrada, o por la sesión que lo creó (cobro duplicado). */
async function offerOfPaymentIntent(deps: OfferWebhookDeps, paymentIntentId: string): Promise<string | null> {
  if (!PAYMENT_INTENT_ID.test(paymentIntentId)) return null;
  const known = await lookupOfferByStripe(deps.offers, { paymentIntentId });
  if (known) return known;
  const list = await deps.stripe.checkout.sessions.list({ payment_intent: paymentIntentId, limit: 1 });
  const s = list.data[0];
  return s ? offerOfSession(deps, s.id) : null;
}

/**
 * Devuelve el cobro de ESTA sesión (nunca el de la oferta legítima) y cancela su suscripción si la hay. Clave por sesión. Después (M1 de
 * la revisión de seguridad): anota en la base cada devolución de ese PaymentIntent (el charge.refunded que llegará se resuelve desde la
 * base y queda «recorded_other», sin dejar el evento fallando para siempre) y deja la sesión «failed» para que el cliente pueda volver a
 * pagar. Todo idempotente: un reintento del evento repite la misma clave en Stripe y las mismas anotaciones.
 */
async function refundSession(deps: OfferWebhookDeps, offerId: string, session: Stripe.Checkout.Session, why: InitiatedRefundReason): Promise<void> {
  const pi = idOf(session.payment_intent);
  if (pi) {
    const refundIds: string[] = [];
    try {
      const r = await deps.stripe.refunds.create({ payment_intent: pi, metadata: { [OFFER_METADATA_KEY]: offerId } }, { idempotencyKey: `ecc-offer-refund-${session.id}` });
      refundIds.push(r.id);
    } catch (e) {
      // «Ya devuelto» es un éxito; cualquier otro fallo hace fallar el evento para reintentar (la clave evita una segunda devolución).
      if ((e as { code?: unknown } | null)?.code !== "charge_already_refunded") throw e;
      refundIds.push(...(await deps.stripe.refunds.list({ payment_intent: pi, limit: 100 })).data.map((r) => r.id));
    }
    for (const refundId of refundIds) await recordOfferInitiatedRefund(deps.offers, offerId, { sessionId: session.id, paymentIntentId: pi, refundId, reason: why });
  }
  // La sesión no cobró la oferta: «failed» no impide abrir otra (la base no la cambia si es la que cobró una oferta pagada).
  await recordOfferSession(deps.offers, offerId, session.id, "failed");
  const sub = idOf(session.subscription as string | { id: string } | null);
  if (sub) {
    try {
      await deps.stripe.subscriptions.cancel(sub);
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code !== "resource_missing") throw e;
    }
  }
  (deps.alert ?? defaultAlert)(`offer_refunded_${why}`, { offer: offerId, session: session.id, payment_intent: pi, subscription: sub });
}

async function settleSession(deps: OfferWebhookDeps, offerId: string, session: Stripe.Checkout.Session): Promise<void> {
  // La sesión se anota completada (pagada o no): mientras conste así la oferta no se cancela sola (R3-1).
  await recordOfferSession(deps.offers, offerId, session.id, "completed");
  if (session.payment_status !== "paid") return;
  // Cuotas recurrentes cerradas (OFFER_RECURRING_PORTAL_READY): no se pueden abrir desde la plataforma; si llega una, la revisa una persona.
  if (session.mode !== "payment") throw new OfferWebhookError("offer_recurring_not_open");
  const pi = idOf(session.payment_intent);
  const amount = expectedPaidSubtotalCents("one_off", session);
  if (!pi || amount === null) throw new OfferWebhookError("offer_payment_shape");
  let outcome: PaidOutcome;
  try {
    outcome = await markOfferPaid(deps.offers, offerId, {
      sessionId: session.id,
      paymentStatus: session.payment_status,
      amountSubtotalCents: amount,
      currency: session.currency ?? "",
      payerId: session.client_reference_id ?? "",
      subscriptionId: null,
      paymentIntentId: pi,
    });
  } catch (e) {
    if (e instanceof OfferError && e.code === "payment_mismatch") {
      // Importe, moneda o pagador no cuadran (o la cuenta ya no existe): no se da por pagada y se devuelve.
      await refundSession(deps, offerId, session, "mismatch");
      return;
    }
    if (e instanceof OfferError && e.code === "session_unknown") {
      // No debería pasar (la sesión se resolvió por el historial): no se marca nada, se avisa y el evento FALLA (L5): queda visible como
      // fallido en la conciliación y Stripe lo reintenta; una persona decide la devolución.
      (deps.alert ?? defaultAlert)("offer_session_unknown", { offer: offerId, session: session.id });
      throw e;
    }
    throw e;
  }
  if (outcome === "duplicate" || outcome === "not_payable") {
    await refundSession(deps, offerId, session, outcome);
    return;
  }
  // paid o already_paid (reintento): reflejar el cobro y avisar al equipo. Las dos cosas son idempotentes, así que un reintento tras un
  // fallo a medias completa lo que faltara.
  const tax = session.total_details?.amount_tax;
  const { data, error } = await deps.offers.db.rpc("offer_record_service_payment", {
    p_id: offerId,
    p_session_id: session.id,
    p_tax_cents: typeof tax === "number" && Number.isSafeInteger(tax) && tax >= 0 ? tax : null,
  });
  if (error || (data !== "created" && data !== "exists" && data !== "skipped")) throw new OfferWebhookError("offer_service_payment");
  const reference = session.metadata?.ecc_offer_ref ?? "";
  const payer = session.client_reference_id ?? "";
  if (deps.notifyPaid && UUID.test(payer)) deps.notifyPaid({ offerId, reference, amountCents: amount, userId: payer });
}

async function handleRefund(deps: OfferWebhookDeps, charge: Stripe.Charge): Promise<OfferRouting> {
  const pi = idOf(charge.payment_intent);
  if (!pi) return "not_offer";
  // Primero la base (L1): el PaymentIntent de una oferta pagada, de una devolución registrada o de una devolución que inició el webhook.
  // Solo si la base no lo conoce se busca la pista: en el cargo o, como último recurso, en el PaymentIntent (una llamada a Stripe).
  const ids = { charge: charge.id, payment_intent: pi };
  let offerId: string | null;
  const known = PAYMENT_INTENT_ID.test(pi) ? await lookupOfferByStripe(deps.offers, { paymentIntentId: pi }) : null;
  if (known) {
    offerId = confirm(deps, hintOf(charge.metadata), known, ids);
  } else {
    const hint = hintOf(charge.metadata) ?? hintOf((await deps.stripe.paymentIntents.retrieve(pi)).metadata);
    if (!hint) return "not_offer";
    offerId = confirm(deps, hint, await offerOfPaymentIntent(deps, pi), ids);
  }
  if (!offerId) return "not_offer";
  let refunds = charge.refunds?.data ?? [];
  if (charge.refunds?.has_more || refunds.length === 0) refunds = (await deps.stripe.refunds.list({ charge: charge.id, limit: 100 })).data;
  // TODAS las devoluciones del cargo llegan a la base (no solo la última): la base decide si cierra la oferta o solo las registra.
  for (const r of refunds) {
    const outcome = await markOfferRefunded(deps.offers, offerId, { paymentIntentId: pi, refundId: r.id, full: charge.refunded === true });
    if (outcome === "partial") (deps.alert ?? defaultAlert)("offer_partial_refund", { offer: offerId, charge: charge.id, refund: r.id });
  }
  return "handled";
}

async function handleSubscription(deps: OfferWebhookDeps, event: Stripe.Event, sub: Stripe.Subscription): Promise<OfferRouting> {
  const hint = hintOf(sub.metadata);
  if (!hint) return "not_offer";
  const offerId = confirm(deps, hint, await offerOfSubscription(deps, sub.id), { subscription: sub.id });
  if (!offerId) return "not_offer";
  const cancelling = event.type === "customer.subscription.deleted" || (event.type === "customer.subscription.updated" && (sub.cancel_at_period_end === true || sub.cancel_at != null));
  if (cancelling && !(await isOfferSubscriptionCancelMarked(deps.offers, sub.id))) {
    // La baja no la inició ECC (portal mal configurado, Dashboard): se avisa y el estado de la oferta no cambia (punto 9).
    (deps.alert ?? defaultAlert)("offer_subscription_cancel_unmarked", { offer: offerId, subscription: sub.id, event: event.type });
  }
  return "handled";
}

export async function handleOfferEvent(deps: OfferWebhookDeps, event: Stripe.Event): Promise<OfferRouting> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed":
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      const hint = hintOf(session.metadata);
      if (!hint) return "not_offer";
      const resolved = await offerOfSession(deps, session.id);
      // Una sesión caducada sin cobro que la base no conoce (creada y nunca enlazada, M2): no hay dinero en juego. Se avisa y el evento
      // se da por procesado en vez de fallar para siempre. Cualquier otro evento con pista sin confirmar sigue fallando.
      if (!resolved && event.type === "checkout.session.expired") {
        (deps.alert ?? defaultAlert)("offer_expired_unconfirmed", { session: session.id, offer_hint: hint.slice(0, 64) });
        return "not_offer";
      }
      const offerId = confirm(deps, hint, resolved, { session: session.id });
      if (!offerId) return "not_offer";
      if (event.type === "checkout.session.expired") await recordOfferSession(deps.offers, offerId, session.id, "expired");
      // Un cobro asíncrono que falla no impide pedir otra sesión (F4).
      else if (event.type === "checkout.session.async_payment_failed") await recordOfferSession(deps.offers, offerId, session.id, "failed");
      else await settleSession(deps, offerId, session);
      return "handled";
    }
    case "charge.refunded":
      return handleRefund(deps, event.data.object as Stripe.Charge);
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return handleSubscription(deps, event, event.data.object as Stripe.Subscription);
    case "invoice.paid":
    case "invoice.payment_failed": {
      // Factura de una suscripción de oferta: no pasa por la sincronización de Control (F5). El vínculo del PaymentIntent de la primera
      // factura (punto 7.7) queda para cuando se abran las cuotas.
      const inv = event.data.object as Stripe.Invoice;
      const details = inv.parent?.subscription_details;
      const hint = hintOf(details?.metadata ?? null);
      const subId = idOf(details?.subscription as string | { id: string } | null | undefined);
      if (!hint || !subId) return "not_offer";
      return confirm(deps, hint, await offerOfSubscription(deps, subId), { subscription: subId, invoice: inv.id ?? null }) ? "handled" : "not_offer";
    }
    default:
      return "not_offer";
  }
}
