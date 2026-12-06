import "server-only";
import type Stripe from "stripe";
import type { DeliverDeps, DeliverOutcome } from "@/server/email/deliver";
import type { EmailLang } from "@/server/email/layout";
import { hasSettlingPayment, parseOfferDetail, type OfferDetail } from "./detail";
import { OfferError } from "./errors";
import { sendOfferEmail } from "./offer-send";
import { anonymiseOffer, cancelOffer, declineOffer, getOfferDetail, markOfferSubscriptionCancel, recordOfferSession, sendOffer, type Actor, type OfferDeps, type SentOffer } from "./service";

/**
 * Operaciones del personal sobre una oferta que juntan base de datos, Stripe y correo (docs/OFFERS.md, contrato de O2). Cada una
 * recibe las dependencias (la base, el cliente de Stripe como `StripeOps`, el correo), así que se prueba con dobles y no llama a nada
 * real. Devuelven una CLAVE cerrada (`OFFER_NOTICES`) que la pantalla traduce a un aviso: nunca el texto de la base ni de Stripe.
 *
 * Reglas de orden que no se negocian:
 *  - Cancelar: primero la base (`cancelOffer`), después caducar en Stripe CADA sesión abierta que devuelve y anotarla `expired`. Una
 *    sesión que Stripe dice ya completada se anota `completed` (pago en curso), nunca `expired`.
 *  - Rechazar (D-045): primero la base (`declineOffer`), después la devolución íntegra (clave `ecc-offer-refund-<id>`, repetible) y,
 *    si hay cuota, `markOfferSubscriptionCancel` ANTES de `subscriptions.cancel`; si la marca falla, no se cancela.
 *  - Todo es repetible: un fallo de Stripe deja la oferta en su estado nuevo y volver a pulsar reintenta solo lo que falta.
 *  - Sin Stripe configurado no se marca ni se cancela nada de Stripe.
 */

/** Lo que se usa de Stripe (el adaptador real es `stripeOpsFrom`). */
export interface StripeOps {
  /** Caduca una sesión de Checkout. «complete» = ya estaba completada (no se caduca), «expired» = ya no estaba abierta. */
  expireSession(sessionId: string): Promise<"expired" | "complete">;
  /** Devolución íntegra de un PaymentIntent, con clave de idempotencia. */
  refundPaymentIntent(paymentIntentId: string, idempotencyKey: string): Promise<void>;
  /** Cancela una suscripción; si ya no existe o ya está cancelada, no es un error. */
  cancelSubscription(subscriptionId: string): Promise<void>;
}

export function stripeOpsFrom(client: Stripe): StripeOps {
  return {
    async expireSession(id) {
      try {
        await client.checkout.sessions.expire(id);
        return "expired";
      } catch (e) {
        // «Solo se pueden caducar sesiones abiertas»: se mira cómo está en realidad antes de decidir qué anotar.
        const s = await client.checkout.sessions.retrieve(id).catch(() => null);
        if (s?.status === "complete") return "complete";
        if (s?.status === "expired") return "expired";
        throw e;
      }
    },
    async refundPaymentIntent(paymentIntentId, idempotencyKey) {
      await client.refunds.create({ payment_intent: paymentIntentId }, { idempotencyKey });
    },
    async cancelSubscription(subscriptionId) {
      try {
        await client.subscriptions.cancel(subscriptionId);
      } catch (e) {
        if ((e as { code?: string }).code === "resource_missing") return;
        throw e;
      }
    },
  };
}

/** Registro técnico sin datos personales: operación, código y, de Stripe, tipo y código (nunca el mensaje ni ids de cliente). */
function logFailure(op: string, e: unknown): void {
  const err = e as { type?: unknown; code?: unknown };
  const tag = e instanceof OfferError ? `offer:${e.code}` : `${String(err?.type ?? "error").slice(0, 40)}:${String(err?.code ?? "").slice(0, 40)}`;
  console.error("[admin/ofertas]", op, tag);
}

/** Aviso (`?r=`) de cada error del servicio de ofertas. Lo desconocido es «error»: nunca se pinta texto de la base. */
export function noticeForOfferError(e: unknown): string {
  if (!(e instanceof OfferError)) return "error";
  switch (e.code) {
    case "not_found": return "no-existe";
    case "not_editable": return "no-editable";
    case "not_sendable": return "no-enviable";
    case "not_cancellable": return "no-cancelable";
    case "not_declinable": return "no-rechazable";
    case "not_erasable": return e.hint && ["draft", "sent", "viewed", "accepted"].includes(e.hint) ? "no-borrable-vivo" : "no-borrable-plazo";
    default: return "error";
  }
}

/** Ficha validada (la lectura queda auditada por la base). null si no existe. */
export async function readOfferDetail(deps: OfferDeps, actor: Actor, id: string): Promise<OfferDetail | null> {
  return parseOfferDetail(await getOfferDetail(deps, actor, id));
}

// ---------------------------------------------------------------------------------------------------------------------------
// Enviar y reenviar
// ---------------------------------------------------------------------------------------------------------------------------

export type SendFlowResult =
  | { kind: "sent"; sent: SentOffer; delivery: DeliverOutcome }
  | { kind: "refused"; notice: "no-existe" | "no-enviable" | "recurrente-bloqueado" | "error-estado" | "error" };

/**
 * Envía (borrador) o reenvía (enviada o vista, con el enlace vigente). `mode` es lo que la pantalla creía al pintarse: si la oferta
 * ya cambió de estado (otro clic, otra pestaña) se rechaza en lugar de convertir un envío en un reenvío que rotaría el enlace que
 * acaba de salir. Una oferta recurrente no se envía mientras la puerta de las cuotas esté cerrada (nota e de la auditoría de O1): el
 * destinatario no podría pagarla. Devuelve el enlace en claro UNA vez (el correo y la pantalla del personal): nada lo guarda.
 */
export async function sendOfferFlow(
  p: { deps: OfferDeps; actor: Actor; email: DeliverDeps; id: string; mode: "send" | "resend"; lang: EmailLang; termsVersion: string; recurringOpen: boolean },
): Promise<SendFlowResult> {
  const detail = await readOfferDetail(p.deps, p.actor, p.id);
  if (!detail) return { kind: "refused", notice: "no-existe" };
  const sendable = detail.stored_status === "draft" || ((detail.stored_status === "sent" || detail.stored_status === "viewed") && detail.status !== "expired");
  if (!sendable) return { kind: "refused", notice: "no-enviable" };
  if ((p.mode === "send") !== (detail.stored_status === "draft")) return { kind: "refused", notice: "error-estado" };
  if (detail.billing_interval !== "one_off" && !p.recurringOpen) return { kind: "refused", notice: "recurrente-bloqueado" };
  const sent = await sendOffer(p.deps, p.actor, p.id, { termsVersion: p.termsVersion });
  const delivery = await sendOfferEmail(p.email, sent, { adminId: p.actor.id, lang: p.lang, amountCents: detail.amount_cents, billingInterval: detail.billing_interval });
  return { kind: "sent", sent, delivery };
}

// ---------------------------------------------------------------------------------------------------------------------------
// Cancelar
// ---------------------------------------------------------------------------------------------------------------------------

export type CancelNotice = "cancelada" | "cancelada-sin-cambio" | "cancelada-pago-en-curso" | "cancelada-stripe-fallo" | "confirmar-pago" | "no-existe";

/**
 * Cancela una oferta no pagada y caduca en Stripe todas sus sesiones abiertas. Con un pago en curso (sesión completada sin liquidar) no
 * cancela sin `confirmSettling`: el dinero llegará igualmente y habrá que devolverlo (R3-1).
 */
export async function cancelOfferFlow(
  p: { deps: OfferDeps; actor: Actor; stripe: StripeOps | null; id: string; reason: string | null; confirmSettling: boolean },
): Promise<CancelNotice> {
  const detail = await readOfferDetail(p.deps, p.actor, p.id);
  if (!detail) return "no-existe";
  if (hasSettlingPayment(detail) && !p.confirmSettling) return "confirmar-pago";
  const r = await cancelOffer(p.deps, p.actor, p.id, p.reason);
  let failures = 0;
  let completed = false;
  for (const sessionId of r.openSessionIds) {
    if (!p.stripe) {
      failures++;
      continue;
    }
    try {
      const state = await p.stripe.expireSession(sessionId);
      await recordOfferSession(p.deps, p.id, sessionId, state === "complete" ? "completed" : "expired");
      if (state === "complete") completed = true;
    } catch (e) {
      failures++;
      logFailure("expire_session", e);
    }
  }
  if (!r.changed) return "cancelada-sin-cambio";
  if (r.hasSettlingPayment || completed) return "cancelada-pago-en-curso";
  return failures > 0 ? "cancelada-stripe-fallo" : "cancelada";
}

// ---------------------------------------------------------------------------------------------------------------------------
// Rechazar el encargo (D-045) y devolver; cancelar la cuota
// ---------------------------------------------------------------------------------------------------------------------------

export type DeclineNotice = "rechazada" | "rechazada-sin-cambio" | "rechazada-sin-stripe" | "rechazada-sin-pago" | "rechazada-stripe-fallo" | "no-existe";

export const refundKey = (offerId: string) => `ecc-offer-refund-${offerId}`;

/**
 * Cancela la cuota de una oferta con dinero: PRIMERO la marca (baja iniciada por ECC, R3-3) y solo después Stripe; si la marca falla
 * no se cancela. Repetible (la marca es idempotente y cancelar una suscripción ya cancelada no falla).
 */
async function markAndCancelSubscription(p: { deps: OfferDeps; actor: Actor; stripe: StripeOps; id: string }): Promise<boolean> {
  try {
    const { subscriptionId } = await markOfferSubscriptionCancel(p.deps, p.actor, p.id);
    await p.stripe.cancelSubscription(subscriptionId);
    return true;
  } catch (e) {
    logFailure("cancel_subscription", e);
    return false;
  }
}

export async function declineOfferFlow(
  p: { deps: OfferDeps; actor: Actor; stripe: StripeOps | null; id: string; reason: string | null },
): Promise<DeclineNotice> {
  const detail = await readOfferDetail(p.deps, p.actor, p.id);
  if (!detail) return "no-existe";
  if (detail.stored_status === "refunded") return "rechazada-sin-cambio";
  const changed = await declineOffer(p.deps, p.actor, p.id, p.reason);
  if (!p.stripe) return "rechazada-sin-stripe";
  if (!detail.stripe_payment_intent_id) return "rechazada-sin-pago";
  let ok = true;
  try {
    await p.stripe.refundPaymentIntent(detail.stripe_payment_intent_id, refundKey(p.id));
  } catch (e) {
    ok = false;
    logFailure("refund", e);
  }
  if (detail.stripe_subscription_id) ok = (await markAndCancelSubscription({ deps: p.deps, actor: p.actor, stripe: p.stripe, id: p.id })) && ok;
  if (!ok) return "rechazada-stripe-fallo";
  return changed ? "rechazada" : "rechazada-sin-cambio";
}

export type SubscriptionNotice = "cuota-cancelada" | "cuota-sin-stripe" | "cuota-fallo" | "cuota-no-aplica" | "no-existe";

/** Cancela la cuota de una oferta pagada, rechazada o devuelta (cierre del encargo): la baja solo la hace ECC. */
export async function cancelSubscriptionFlow(p: { deps: OfferDeps; actor: Actor; stripe: StripeOps | null; id: string }): Promise<SubscriptionNotice> {
  const detail = await readOfferDetail(p.deps, p.actor, p.id);
  if (!detail) return "no-existe";
  if (!detail.stripe_subscription_id || !["paid", "declined", "refunded"].includes(detail.stored_status)) return "cuota-no-aplica";
  if (!p.stripe) return "cuota-sin-stripe";
  return (await markAndCancelSubscription({ deps: p.deps, actor: p.actor, stripe: p.stripe, id: p.id })) ? "cuota-cancelada" : "cuota-fallo";
}

// ---------------------------------------------------------------------------------------------------------------------------
// Anonimizar
// ---------------------------------------------------------------------------------------------------------------------------

export type AnonymiseNotice = "anonimizada" | "anonimizada-sin-cambio" | "no-borrable-vivo" | "no-borrable-plazo" | "no-existe" | "error";

export async function anonymiseOfferFlow(p: { deps: OfferDeps; actor: Actor; id: string }): Promise<AnonymiseNotice> {
  try {
    return (await anonymiseOffer(p.deps, p.actor, p.id)) ? "anonimizada" : "anonimizada-sin-cambio";
  } catch (e) {
    const n = noticeForOfferError(e);
    return n === "no-borrable-vivo" || n === "no-borrable-plazo" || n === "no-existe" ? n : "error";
  }
}
