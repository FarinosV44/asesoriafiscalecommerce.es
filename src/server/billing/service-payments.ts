import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";

/**
 * Estado de los cobros de servicios de precio cerrado (D-045, D-057) a partir de eventos de Stripe FIRMADOS. La página de vuelta
 * del Checkout no escribe nada: solo el webhook (o la conciliación) marca un cobro como pagado. Pagar NO activa el servicio:
 * `acceptance` lo decide el personal; si no se acepta el encargo, se devuelve el importe íntegro.
 *
 * Tabla: public.service_payments (migración del dominio). Transiciones que permite su disparador y que se usan aquí:
 *   pending → paid | expired | failed        paid | refund_pending → refunded
 * Todo es idempotente: cada UPDATE lleva en el WHERE el estado de origen, así que un evento repetido o desordenado no cambia nada.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Clave de metadatos de Checkout y PaymentIntent con el id de la fila local. */
export const SERVICE_PAYMENT_METADATA_KEY = "ecc_service_payment_id";

interface PaymentRow {
  id: string;
  payer_id: string | null;
  status: string;
  amount_cents: number;
  currency: string;
  stripe_checkout_session_id: string | null;
}

const PAID_STATES = new Set(["paid", "refund_pending", "refunded"]);

const idOf = (v: string | { id: string } | null | undefined): string | null => (typeof v === "string" ? v : (v?.id ?? null));

async function loadRow(db: SupabaseClient, id: string): Promise<PaymentRow> {
  const { data, error } = await db
    .from("service_payments")
    .select("id,payer_id,status,amount_cents,currency,stripe_checkout_session_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`service_payments lookup: ${error.message}`);
  if (!data) throw new Error("service_payment_not_found");
  return data as PaymentRow;
}

/** Fila local de una sesión de Checkout en modo pago, o null si no es un cobro de servicio nuestro (sin la marca). */
async function rowForSession(db: SupabaseClient, session: Stripe.Checkout.Session): Promise<PaymentRow | null> {
  const id = session.metadata?.[SERVICE_PAYMENT_METADATA_KEY];
  if (!id) return null;
  if (!UUID.test(id)) throw new Error("service_payment_metadata_invalid");
  const row = await loadRow(db, id);
  // La sesión tiene que ser la que guardamos al abrir el Checkout: una marca copiada a otra sesión no marca nada.
  if (row.stripe_checkout_session_id !== session.id) throw new Error("service_payment_session_mismatch");
  return row;
}

/** checkout.session.completed / async_payment_succeeded en modo pago. Importe y moneda se comprueban contra la fila local. */
export async function markServicePaymentPaid(db: SupabaseClient, session: Stripe.Checkout.Session, now: Date): Promise<void> {
  if (session.payment_status !== "paid") return;
  const row = await rowForSession(db, session);
  if (!row) return;
  if (PAID_STATES.has(row.status)) return;
  // Un cobro llegado cuando la fila ya no está pendiente (caducada o fallida) hay que devolverlo a mano: no se marca pagado.
  if (row.status !== "pending") throw new Error(`service_payment_not_pending:${row.status}`);
  if (session.currency !== "eur" || row.currency !== "eur") throw new Error("service_payment_currency_mismatch");
  // amount_subtotal = importe sin IVA (el IVA lo calcula Stripe Tax y va aparte en total_details.amount_tax).
  if (session.amount_subtotal !== row.amount_cents) throw new Error("service_payment_amount_mismatch");
  if (row.payer_id && session.client_reference_id !== row.payer_id) throw new Error("service_payment_payer_mismatch");
  const tax = session.total_details?.amount_tax;
  const { data, error } = await db
    .from("service_payments")
    .update({
      status: "paid",
      paid_at: now.toISOString(),
      stripe_payment_intent_id: idOf(session.payment_intent),
      tax_cents: typeof tax === "number" && tax >= 0 ? tax : null,
    })
    .eq("id", row.id)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(`service_payments paid: ${error.message}`);
  if (!data?.length) {
    // Otro evento lo cambió entre la lectura y la escritura: vale si ya está pagado.
    const again = await loadRow(db, row.id);
    if (!PAID_STATES.has(again.status)) throw new Error(`service_payment_not_pending:${again.status}`);
  }
}

/** checkout.session.expired (modo pago): pending → expired. */
export async function markServicePaymentExpired(db: SupabaseClient, session: Stripe.Checkout.Session): Promise<void> {
  await closePending(db, session, "expired");
}

/** checkout.session.async_payment_failed (modo pago): pending → failed. */
export async function markServicePaymentFailed(db: SupabaseClient, session: Stripe.Checkout.Session): Promise<void> {
  await closePending(db, session, "failed");
}

async function closePending(db: SupabaseClient, session: Stripe.Checkout.Session, to: "expired" | "failed"): Promise<void> {
  const row = await rowForSession(db, session);
  if (!row) return;
  const { error } = await db.from("service_payments").update({ status: to }).eq("id", row.id).eq("status", "pending");
  if (error) throw new Error(`service_payments ${to}: ${error.message}`);
}

/**
 * charge.refunded: solo una devolución TOTAL (`charge.refunded` verdadero) cierra el cobro como devuelto; una parcial se
 * registra en el log y la revisa una persona. Un cargo que no es de un cobro de servicio (p. ej. una factura de suscripción) se ignora.
 */
export async function markServicePaymentRefunded(db: SupabaseClient, charge: Stripe.Charge, now: Date): Promise<"refunded" | "partial" | "ignored"> {
  const pi = idOf(charge.payment_intent);
  if (!pi) return "ignored";
  if (!charge.refunded) {
    const { data } = await db.from("service_payments").select("id").eq("stripe_payment_intent_id", pi).maybeSingle();
    if (data) console.error("[billing] partial refund on a service payment: review by hand", (data as { id: string }).id);
    return data ? "partial" : "ignored";
  }
  const refundId = charge.refunds?.data?.[0]?.id ?? null;
  const { data, error } = await db
    .from("service_payments")
    .update({ status: "refunded", refunded_at: now.toISOString(), ...(refundId ? { stripe_refund_id: refundId } : {}) })
    .eq("stripe_payment_intent_id", pi)
    .in("status", ["paid", "refund_pending"])
    .select("id");
  if (error) throw new Error(`service_payments refunded: ${error.message}`);
  return data?.length ? "refunded" : "ignored";
}
