import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { expireOtherControlSessions } from "./checkout";
import { closedErrorCode } from "./error-code";
import { markServicePaymentExpired, markServicePaymentFailed, markServicePaymentPaid, markServicePaymentRefunded } from "./service-payments";
import { subscriptionIdOfInvoice, syncSubscription } from "./sync";
import { liveDeliverDeps, runAfterResponse } from "@/server/email/account-emails";
import { notifyTeamOffer } from "@/server/offers/notify";
import type { OfferDb } from "@/server/offers/service";
import { handleOfferEvent, type OfferWebhookDeps } from "@/server/offers/webhook";

/**
 * Proceso de un evento de Stripe, común al webhook y al reproceso (reintentos automáticos y botón del admin).
 *
 *  1. `claim_stripe_event` lo reclama de forma atómica (idempotente: un evento repetido no se aplica dos veces y dos entregas
 *     simultáneas no lo procesan a la vez).
 *  2. Se aplica. Todo lo que se aplica es IDEMPOTENTE; el estado de las suscripciones se relee de Stripe, así que ni los
 *     duplicados ni los eventos desordenados dejan la base en un estado viejo.
 *  3. Se marca `processed`, o `failed` con el motivo (sin datos personales) para reprocesarlo.
 *
 * Eventos que debe enviar el endpoint (docs/BILLING.md): checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed, checkout.session.expired, customer.subscription.created|updated|deleted|paused|resumed,
 * invoice.paid, invoice.payment_failed, charge.refunded, charge.dispute.created, radar.early_fraud_warning.created.
 */
export interface BillingDeps {
  stripe: Stripe;
  db: SupabaseClient;
  now?: () => Date;
  /** Aviso al equipo de una oferta pagada (pruebas); por defecto, correo interno tras responder (src/server/offers/notify.ts). */
  notifyOfferPaid?: OfferWebhookDeps["notifyPaid"];
}

export type EventOutcome = "processed" | "duplicate" | "in_progress" | "failed" | "claim_error";

export async function processStripeEvent(deps: BillingDeps, event: Stripe.Event): Promise<{ outcome: EventOutcome; error?: string }> {
  const { db } = deps;
  const obj = event.data.object as { customer?: string | { id: string } | null; id?: string };
  const customerId = typeof obj.customer === "string" ? obj.customer : (obj.customer?.id ?? null);
  const { data: decision, error: claimErr } = await db.rpc("claim_stripe_event", {
    p_event_id: event.id,
    p_type: event.type,
    p_stripe_created_at: new Date(event.created * 1000).toISOString(),
    p_customer_id: customerId,
    p_subscription_id: event.type.startsWith("customer.subscription.") ? (obj.id ?? null) : null,
  });
  if (claimErr) return { outcome: "claim_error" };
  if (decision === "already_processed") return { outcome: "duplicate" };
  if (decision === "in_progress") return { outcome: "in_progress" };

  const now = (deps.now ?? (() => new Date()))();
  try {
    await handleEvent(deps, event);
    await db.from("stripe_webhook_events").update({ status: "processed", processed_at: now.toISOString(), last_error: null }).eq("event_id", event.id).eq("status", "processing");
    return { outcome: "processed" };
  } catch (e) {
    // Código cerrado, no el mensaje: puede llevar texto de Stripe o de Postgres con valores (error-code.ts).
    const message = closedErrorCode(e);
    await db.from("stripe_webhook_events").update({ status: "failed", last_error: message }).eq("event_id", event.id).eq("status", "processing");
    console.error("[stripe-webhook]", event.type, event.id, message);
    return { outcome: "failed", error: message };
  }
}

/** Vida máxima de una sesión de Checkout abierta (Stripe: `expires_at` hasta 24 h). */
const OTHER_SESSIONS_WINDOW_MS = 24 * 3_600_000;

export function retrieveSubscription(s: Stripe, id: string): Promise<Stripe.Subscription> {
  return s.subscriptions.retrieve(id);
}

/** Dependencias del enrutado de ofertas a partir de las del cobro (mismo Stripe y mismo cliente de service_role). */
function offerDeps(deps: BillingDeps): OfferWebhookDeps {
  return {
    stripe: deps.stripe,
    offers: { db: deps.db as unknown as OfferDb },
    notifyPaid: deps.notifyOfferPaid ?? ((input) => runAfterResponse(() => notifyTeamOffer(liveDeliverDeps(), "paid", input))),
  };
}

export async function handleEvent(deps: BillingDeps, event: Stripe.Event): Promise<void> {
  const { stripe: s, db } = deps;
  const now = (deps.now ?? (() => new Date()))();
  // Ofertas personalizadas PRIMERO (docs/OFFERS.md, O3, F5): un evento de oferta no pasa por el plan Control ni por los cobros de
  // servicios. Excepción: charge.refunded sigue abajo para cerrar también la fila de service_payments que el webhook creó al cobrar.
  const offerRoute = await handleOfferEvent(offerDeps(deps), event);
  if (offerRoute === "handled" && event.type !== "charge.refunded") return;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return;
      if (session.mode === "payment") {
        await markServicePaymentPaid(db, session, now);
        return;
      }
      if (session.mode !== "subscription" || !session.subscription) return;
      const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
      await syncSubscription(db, await retrieveSubscription(s, subId), now, s);
      // Ya hay suscripción: otro Checkout de Control abierto antes del webhook (otra pestaña) se cierra para que no cobre otra.
      const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
      // Solo si el evento es reciente: una sesión abierta no dura más de 24 h, así que en un reproceso tardío (botón del admin) ya no
      // queda abierta ninguna de las que había al ocurrir el evento, y la que haya ahora es posterior y no hay que cerrarla.
      const recent = now.getTime() - event.created * 1000 < OTHER_SESSIONS_WINDOW_MS;
      if (recent && customer && session.client_reference_id) await expireOtherControlSessions(s, customer, session.client_reference_id, session.id);
      return;
    }
    case "checkout.session.expired": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === "payment") await markServicePaymentExpired(db, session);
      return;
    }
    case "checkout.session.async_payment_failed": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode === "payment") await markServicePaymentFailed(db, session);
      return;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed": {
      // Se relee de Stripe: el evento puede llegar desordenado y el estado actual es el que vale.
      const sub = event.data.object as Stripe.Subscription;
      const fresh = event.type === "customer.subscription.deleted" ? sub : await retrieveSubscription(s, sub.id);
      await syncSubscription(db, fresh, now, s);
      return;
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const subId = subscriptionIdOfInvoice(event.data.object as Stripe.Invoice);
      if (subId) await syncSubscription(db, await retrieveSubscription(s, subId), now, s);
      return;
    }
    case "charge.refunded": {
      await markServicePaymentRefunded(db, event.data.object as Stripe.Charge, now, s);
      return;
    }
    case "charge.dispute.created":
    case "radar.early_fraud_warning.created": {
      // Riesgo: queda en stripe_webhook_events (tipo del evento) y en el log para revisión humana; el equipo decide cancelar o responder.
      const o = event.data.object as { id: string };
      console.error("[billing] risk event needs human review:", event.type, o.id);
      return;
    }
    default:
      return;
  }
}

/** Intentos automáticos antes de dejar el evento para revisión humana. */
export const MAX_AUTO_ATTEMPTS = 8;
const STUCK_MS = 15 * 60_000;

/** Espera antes del siguiente intento: 2^intentos minutos, con tope de 6 horas. */
export function retryDelayMs(attempts: number): number {
  return Math.min(2 ** Math.max(attempts, 0) * 60_000, 6 * 3_600_000);
}

export interface PendingEventRow {
  event_id: string;
  type: string;
  status: string;
  attempts: number;
  updated_at: string;
  stripe_created_at?: string | null;
}

/** ¿Toca reintentar este evento ahora? Función pura (reloj inyectado). */
export function isRetryDue(e: PendingEventRow, now: Date, force: boolean): boolean {
  if (e.status === "processed") return false;
  if (force) return true;
  const age = now.getTime() - new Date(e.updated_at).getTime();
  if (e.status === "failed") return e.attempts < MAX_AUTO_ATTEMPTS && age >= retryDelayMs(e.attempts);
  // Recibido o «en proceso» sin terminar: el servidor se cayó a medias.
  return age >= STUCK_MS;
}

export interface RetryReport {
  considered: number;
  retried: number;
  succeeded: number;
  failed: number;
  /** Eventos que Stripe ya no conserva (30 días): los cubre la conciliación de suscripciones. */
  expired: number;
}

/** Eventos cuyo efecto repone la conciliación de suscripciones (releyendo Stripe): suscripciones y facturas de suscripción. */
const RECONCILED_EVENT_PREFIXES = ["customer.subscription.", "invoice."];

/** Reprocesa los eventos pendientes (en orden de creación en Stripe). `force` ignora la espera y el tope de intentos (botón del admin). */
export async function retryPendingEvents(deps: BillingDeps, opts: { limit?: number; force?: boolean; eventId?: string; newestFirst?: boolean } = {}): Promise<RetryReport> {
  const { stripe: s, db } = deps;
  const now = (deps.now ?? (() => new Date()))();
  const report: RetryReport = { considered: 0, retried: 0, succeeded: 0, failed: 0, expired: 0 };
  let q = db.from("stripe_webhook_events").select("event_id,type,status,attempts,updated_at,stripe_created_at").neq("status", "processed");
  // Los fallidos que ya agotaron los intentos se quedan fuera EN SQL (no en el filtro de después del límite): si no, 50 eventos
  // agotados y antiguos ocuparían siempre todas las plazas y los nuevos no se reintentarían nunca. `force` (botón del admin) los incluye.
  if (!opts.force) q = q.or(`status.neq.failed,attempts.lt.${MAX_AUTO_ATTEMPTS}`);
  q = q.order("stripe_created_at", { ascending: !opts.newestFirst, nullsFirst: !opts.newestFirst }).limit(Math.min(opts.limit ?? 50, 200));
  if (opts.eventId) q = q.eq("event_id", opts.eventId);
  const { data, error } = await q;
  if (error) throw new Error("Could not read the pending events");
  const due = ((data ?? []) as PendingEventRow[]).filter((e) => isRetryDue(e, now, Boolean(opts.force)));
  // `newestFirst` solo decide QUÉ eventos entran en el lote; dentro del lote se procesan SIEMPRE en orden de creación en Stripe,
  // para que un pago se aplique antes que su devolución (auditoría U8b N1). Sin fecha, primero (como nullsFirst del cron).
  const createdMs = (e: PendingEventRow) => (e.stripe_created_at ? new Date(e.stripe_created_at).getTime() : -Infinity);
  due.sort((a, b) => createdMs(a) - createdMs(b));
  report.considered = due.length;
  // Las escrituras tras un fallo de lectura solo valen si la fila sigue como se leyó (estado y updated_at, que cambia el disparador
  // en cada reclamación y cada descarte): no pisan un descarte del administrador ni un evento que otra ejecución acaba de reclamar.
  for (const e of due) {
    report.retried++;
    let event: Stripe.Event;
    try {
      event = await s.events.retrieve(e.event_id);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "resource_missing" && RECONCILED_EVENT_PREFIXES.some((p) => e.type.startsWith(p))) {
        await db.from("stripe_webhook_events").update({ status: "processed", processed_at: now.toISOString(), last_error: "expired in Stripe: covered by the reconciliation" }).eq("event_id", e.event_id).eq("status", e.status).eq("updated_at", e.updated_at);
        report.expired++;
      } else if (code === "resource_missing") {
        // Cobros de servicios (checkout.session.*, charge.refunded) y avisos de riesgo: la conciliación de suscripciones NO los
        // repone. Se deja fallido y visible para revisarlo a mano, y sin más reintentos automáticos (Stripe ya no tiene el evento).
        await db.from("stripe_webhook_events").update({ status: "failed", attempts: Math.max(e.attempts, MAX_AUTO_ATTEMPTS), last_error: "expired in Stripe and not covered by the reconciliation: review by hand" }).eq("event_id", e.event_id).eq("status", e.status).eq("updated_at", e.updated_at);
        report.failed++;
      } else {
        await db.from("stripe_webhook_events").update({ status: "failed", last_error: "could not be retrieved from Stripe" }).eq("event_id", e.event_id).eq("status", e.status).eq("updated_at", e.updated_at);
        report.failed++;
      }
      continue;
    }
    const r = await processStripeEvent(deps, event);
    if (r.outcome === "processed" || r.outcome === "duplicate") report.succeeded++;
    else report.failed++;
  }
  return report;
}
