/**
 * Webhook de Stripe (src/app/api/stripe/webhook/route.ts) con firma REAL (la verifica el SDK con un secreto de prueba), tope de
 * cuerpo, idempotencia por stripe_webhook_events y las transiciones de estado que aplica (src/server/billing/events.ts).
 * La base de datos es el doble en memoria; Stripe, el doble de fake-stripe.ts. Sin red ni claves.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readBodyCapped, WEBHOOK_MAX_BODY } from "@/server/billing/body";
import { handleEvent, isRetryDue, MAX_AUTO_ATTEMPTS, processStripeEvent, retryDelayMs, retryPendingEvents } from "@/server/billing/events";
import { expectedState } from "@/server/billing/sync";
import { claimStripeEventHandler, FakeDb } from "./helpers/fake-supabase";
import { eventObj, fakeStripe, PRICE_MONTH, sessionObj, subscriptionObj } from "./helpers/fake-stripe";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => holder.db }));

const SECRET = "whsec_test_secret_for_unit_tests_only";
const U = "11111111-1111-4111-8111-111111111111";
const SP = "33333333-3333-4333-8333-333333333333";
const SESSION = "cs_test_aaaaaaaaaaaa";
const NOW = new Date("2026-12-04T10:00:00.000Z");

function newDb() {
  const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW));
  holder.db = db;
  return db;
}
const asClient = (db: FakeDb) => db as unknown as SupabaseClient;

function pendingPayment(over: Record<string, unknown> = {}) {
  return { id: SP, payer_id: U, status: "pending", amount_cents: 15000, currency: "eur", stripe_checkout_session_id: SESSION, ...over };
}
const paidSession = (over: Record<string, unknown> = {}) => sessionObj({ id: SESSION, client_reference_id: U, metadata: { ecc_service_payment_id: SP }, ...over });

function signed(event: unknown, secret = SECRET, ts = Math.floor(Date.now() / 1000)) {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp: ts });
  return new Request("https://asesoriafiscalecommerce.es/api/stripe/webhook/", { method: "POST", body: payload, headers: { "stripe-signature": header, "content-type": "application/json" } });
}

beforeEach(() => {
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function post(req: Request) {
  const { POST } = await import("@/app/api/stripe/webhook/route");
  return POST(req);
}

describe("POST /api/stripe/webhook", () => {
  it("firma válida: marca el cobro pagado una sola vez y deja el evento procesado", async () => {
    const db = newDb().seed("service_payments", [pendingPayment()]);
    const ev = { ...eventObj("checkout.session.completed", paidSession()), id: "evt_paid_1" };
    const r = await post(signed(ev));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ received: true });
    expect(db.table("service_payments")[0]).toMatchObject({ status: "paid", tax_cents: 3150, stripe_payment_intent_id: "pi_1" });
    expect(db.table("stripe_webhook_events")[0]).toMatchObject({ event_id: "evt_paid_1", status: "processed", attempts: 1 });
  });

  it("el mismo evento repetido no se aplica dos veces (idempotente)", async () => {
    const db = newDb().seed("service_payments", [pendingPayment()]);
    const ev = { ...eventObj("checkout.session.completed", paidSession()), id: "evt_paid_dup" };
    expect((await post(signed(ev))).status).toBe(200);
    const paidAt = db.table("service_payments")[0].paid_at;
    const again = await post(signed(ev));
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ received: true, duplicate: true });
    expect(db.table("service_payments")[0].paid_at).toBe(paidAt);
    expect(db.table("stripe_webhook_events")).toHaveLength(1);
    expect(db.table("stripe_webhook_events")[0].attempts).toBe(1);
  });

  it("firma falsa, secreto de otra cuenta o marca de tiempo antigua: 400 y no se toca nada", async () => {
    const db = newDb().seed("service_payments", [pendingPayment()]);
    const ev = eventObj("checkout.session.completed", paidSession());
    for (const req of [signed(ev, "whsec_another_account_secret_000000"), signed(ev, SECRET, Math.floor(Date.now() / 1000) - 3600)]) {
      const r = await post(req);
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "Invalid signature" });
    }
    const tampered = signed(ev);
    const forged = new Request(tampered.url, { method: "POST", body: JSON.stringify({ ...ev, id: "evt_forged" }), headers: tampered.headers });
    expect((await post(forged)).status).toBe(400);
    expect(db.table("service_payments")[0].status).toBe("pending");
    expect(db.table("stripe_webhook_events")).toHaveLength(0);
  });

  it("sin cabecera de firma: 400; sin configurar (secreto, clave o base de datos): 503", async () => {
    newDb();
    const plain = new Request("https://asesoriafiscalecommerce.es/api/stripe/webhook/", { method: "POST", body: "{}" });
    expect((await post(plain)).status).toBe(400);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    expect((await post(signed({ id: "evt_x" }))).status).toBe(503);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    expect((await post(signed({ id: "evt_x" }))).status).toBe(503);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    holder.db = null;
    expect((await post(signed({ id: "evt_x" }))).status).toBe(503);
  });

  it("tope propio de 512 KB: 413 por Content-Length y por flujo real, sin llegar a verificar la firma", async () => {
    const db = newDb();
    const big = "x".repeat(WEBHOOK_MAX_BODY + 1);
    const declared = new Request("https://asesoriafiscalecommerce.es/api/stripe/webhook/", { method: "POST", body: big, headers: { "stripe-signature": "t=1,v1=00", "content-length": String(big.length) } });
    expect((await post(declared)).status).toBe(413);
    // Content-Length falseado a la baja: lo corta el recuento del flujo.
    const lying = new Request("https://asesoriafiscalecommerce.es/api/stripe/webhook/", { method: "POST", body: big, headers: { "stripe-signature": "t=1,v1=00", "content-length": "10" } });
    expect((await post(lying)).status).toBe(413);
    expect(db.table("stripe_webhook_events")).toHaveLength(0);
  });

  it("un evento que falla queda failed con el motivo y responde 500 para que Stripe reintente; luego se puede reprocesar", async () => {
    const db = newDb().seed("service_payments", [pendingPayment({ amount_cents: 99999 })]);
    const ev = { ...eventObj("checkout.session.completed", paidSession()), id: "evt_mismatch" };
    const r = await post(signed(ev));
    expect(r.status).toBe(500);
    expect(db.table("service_payments")[0].status).toBe("pending");
    expect(db.table("stripe_webhook_events")[0]).toMatchObject({ status: "failed", last_error: "service_payment_amount_mismatch" });
    // Corregida la causa, la reentrega de Stripe lo procesa (el reclamo permite reintentar los fallidos).
    db.table("service_payments")[0].amount_cents = 15000;
    expect((await post(signed(ev))).status).toBe(200);
    expect(db.table("stripe_webhook_events")[0]).toMatchObject({ status: "processed", attempts: 2, last_error: null });
  });

  it("un evento ya en proceso por otra entrega responde 409", async () => {
    const db = newDb();
    db.seed("stripe_webhook_events", [{ event_id: "evt_busy", type: "checkout.session.completed", status: "processing", attempts: 1, updated_at: NOW.toISOString() }]);
    // El reloj del doble está fijado en NOW: la entrega en curso no está atascada.
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    try {
      const r = await post(signed({ ...eventObj("checkout.session.completed", paidSession()), id: "evt_busy" }));
      expect(r.status).toBe(409);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la lectura del cuerpo cuenta bytes reales aunque no haya Content-Length", async () => {
    const ok = await readBodyCapped(new Request("https://x.test/", { method: "POST", body: "hola" }), 10);
    expect(ok).toEqual({ ok: true, text: "hola" });
    expect(await readBodyCapped(new Request("https://x.test/", { method: "POST", body: "demasiado largo" }), 10)).toEqual({ ok: false, reason: "too_large" });
    expect(await readBodyCapped(new Request("https://x.test/", { method: "POST" }), 10)).toEqual({ ok: true, text: "" });
  });
});

describe("cobros de servicios: transiciones de estado", () => {
  const deps = (db: FakeDb, stripe = fakeStripe().stripe) => ({ stripe, db: asClient(db), now: () => NOW });
  const run = (db: FakeDb, type: string, object: unknown) => handleEvent(deps(db), eventObj(type, object));

  it("pending -> paid con importe sin IVA igual al de la fila, y el IVA aparte", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment()]);
    await run(db, "checkout.session.completed", paidSession());
    expect(db.table("service_payments")[0]).toMatchObject({ status: "paid", paid_at: NOW.toISOString(), tax_cents: 3150 });
  });

  it.each([
    ["importe distinto", { amount_subtotal: 100 }, "service_payment_amount_mismatch"],
    ["moneda distinta", { currency: "usd" }, "service_payment_currency_mismatch"],
    ["otro pagador", { client_reference_id: "99999999-9999-4999-8999-999999999999" }, "service_payment_payer_mismatch"],
  ])("no marca pagado si hay %s", async (_n, over, error) => {
    const db = new FakeDb().seed("service_payments", [pendingPayment()]);
    await expect(run(db, "checkout.session.completed", paidSession(over))).rejects.toThrow(error);
    expect(db.table("service_payments")[0].status).toBe("pending");
  });

  it("una marca de metadatos copiada a otra sesión, o inválida, no marca nada", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment()]);
    await expect(run(db, "checkout.session.completed", paidSession({ id: "cs_test_otherother1" }))).rejects.toThrow("service_payment_session_mismatch");
    await expect(run(db, "checkout.session.completed", paidSession({ metadata: { ecc_service_payment_id: "no-es-uuid" } }))).rejects.toThrow("service_payment_metadata_invalid");
    await expect(run(db, "checkout.session.completed", paidSession({ metadata: { ecc_service_payment_id: "44444444-4444-4444-8444-444444444444" } }))).rejects.toThrow("service_payment_not_found");
    expect(db.table("service_payments")[0].status).toBe("pending");
  });

  it("sesiones sin la marca ecc (otra integración) y sesiones sin pagar se ignoran", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment()]);
    await run(db, "checkout.session.completed", paidSession({ metadata: {} }));
    await run(db, "checkout.session.completed", paidSession({ payment_status: "unpaid" }));
    expect(db.table("service_payments")[0].status).toBe("pending");
  });

  it("un cobro llegado con la fila caducada no se marca pagado: falla para revisarlo a mano", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment({ status: "expired" })]);
    await expect(run(db, "checkout.session.completed", paidSession())).rejects.toThrow("service_payment_not_pending:expired");
    expect(db.table("service_payments")[0].status).toBe("expired");
  });

  it("pagado dos veces (evento y async_payment_succeeded): idempotente, conserva la fecha original", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment()]);
    await run(db, "checkout.session.completed", paidSession());
    const first = { ...db.table("service_payments")[0] };
    await handleEvent({ ...deps(db), now: () => new Date("2027-01-01T00:00:00Z") }, eventObj("checkout.session.async_payment_succeeded", paidSession()));
    expect(db.table("service_payments")[0]).toEqual(first);
  });

  it("pending -> expired y pending -> failed; nunca pisan un cobro ya pagado", async () => {
    const a = new FakeDb().seed("service_payments", [pendingPayment()]);
    await run(a, "checkout.session.expired", paidSession({ status: "expired", payment_status: "unpaid" }));
    expect(a.table("service_payments")[0].status).toBe("expired");
    const b = new FakeDb().seed("service_payments", [pendingPayment()]);
    await run(b, "checkout.session.async_payment_failed", paidSession({ payment_status: "unpaid" }));
    expect(b.table("service_payments")[0].status).toBe("failed");
    const c = new FakeDb().seed("service_payments", [pendingPayment({ status: "paid" })]);
    await run(c, "checkout.session.expired", paidSession({ status: "expired" }));
    await run(c, "checkout.session.async_payment_failed", paidSession());
    expect(c.table("service_payments")[0].status).toBe("paid");
  });

  it("charge.refunded: devolución total -> refunded; parcial -> solo aviso; cargo ajeno -> ignorado", async () => {
    const mk = () => new FakeDb().seed("service_payments", [pendingPayment({ status: "paid", stripe_payment_intent_id: "pi_1" })]);
    const full = mk();
    await run(full, "charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: true, refunds: { data: [{ id: "re_1" }] } });
    expect(full.table("service_payments")[0]).toMatchObject({ status: "refunded", stripe_refund_id: "re_1", refunded_at: NOW.toISOString() });
    const partial = mk();
    await run(partial, "charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: false, refunds: { data: [{ id: "re_2" }] } });
    expect(partial.table("service_payments")[0].status).toBe("paid");
    const other = mk();
    await run(other, "charge.refunded", { id: "ch_9", payment_intent: "pi_other", refunded: true });
    expect(other.table("service_payments")[0].status).toBe("paid");
    // Una fila pendiente nunca pasa a devuelta: el evento falla para reintentarse cuando llegue el pago (A7).
    const pending = new FakeDb().seed("service_payments", [pendingPayment({ stripe_payment_intent_id: "pi_1" })]);
    await expect(run(pending, "charge.refunded", { id: "ch_1", payment_intent: "pi_1", refunded: true })).rejects.toThrow(/refund_before_paid/);
    expect(pending.table("service_payments")[0].status).toBe("pending");
  });

  it("disputas y avisos de fraude no cambian estado: se registran para revisión humana", async () => {
    const db = new FakeDb().seed("service_payments", [pendingPayment({ status: "paid" })]);
    await run(db, "charge.dispute.created", { id: "dp_1" });
    await run(db, "radar.early_fraud_warning.created", { id: "issfr_1" });
    expect(db.table("service_payments")[0].status).toBe("paid");
    expect(console.error).toHaveBeenCalledWith("[billing] risk event needs human review:", "charge.dispute.created", "dp_1");
  });
});

describe("suscripciones: sincronización con Stripe", () => {
  const sub = (over: Record<string, unknown> = {}, price: Record<string, unknown> = {}) => subscriptionObj(over, price);
  const seedUser = (extra: Record<string, unknown> = {}) => new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1", plan: "free", status: "active", ...extra }]);
  const run = async (db: FakeDb, type: string, object: unknown, subs: Record<string, Stripe.Subscription> = {}) =>
    handleEvent({ stripe: fakeStripe({ subscriptions: subs }).stripe, db: asClient(db), now: () => NOW }, eventObj(type, object));

  it("checkout.session.completed de suscripción: relee Stripe y deja Control activo con periodo e intervalo", async () => {
    const db = seedUser();
    const s = sub();
    await run(db, "checkout.session.completed", sessionObj({ mode: "subscription", subscription: "sub_1" }), { sub_1: s });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_1", billing_interval: "month", cancel_at_period_end: false, current_period_end: new Date(1_800_000_000 * 1000).toISOString(), reconciled_at: NOW.toISOString() });
  });

  it("un evento viejo se ignora a favor del estado actual: se relee de Stripe, no se usa el payload", async () => {
    const db = seedUser({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
    const stale = sub({ status: "active" });
    const current = sub({ status: "canceled" });
    await run(db, "customer.subscription.updated", stale, { sub_1: current });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null });
  });

  it("past_due conserva el plan guardado pero el plan efectivo no da acceso (effectivePlan); cancelar al final del periodo se refleja", async () => {
    const db = seedUser({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
    await run(db, "invoice.payment_failed", { id: "in_1", parent: { subscription_details: { subscription: "sub_1" } } }, { sub_1: sub({ status: "past_due", cancel_at_period_end: true }) });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "past_due", cancel_at_period_end: true });
    await run(db, "invoice.paid", { id: "in_2", parent: { subscription_details: { subscription: { id: "sub_1" } } } }, { sub_1: sub() });
    expect(db.table("subscriptions")[0]).toMatchObject({ status: "active", cancel_at_period_end: false });
  });

  it("customer.subscription.deleted de una suscripción ya sustituida no borra la vigente", async () => {
    const db = seedUser({ plan: "control", status: "active", stripe_subscription_id: "sub_new" });
    await run(db, "customer.subscription.deleted", sub({ id: "sub_old", status: "canceled" }));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_new" });
    await run(db, "customer.subscription.deleted", sub({ id: "sub_new", status: "canceled" }));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null });
  });

  it("un Price que no reconocemos no degrada una suscripción viva: se deja el plan y se avisa", async () => {
    const db = seedUser({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
    await run(db, "customer.subscription.updated", sub(), { sub_1: sub({ status: "past_due" }, { id: "price_unknown", metadata: {} }) });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "past_due" });
    expect(console.error).toHaveBeenCalledWith("[billing] unrecognised Stripe price on a live subscription, plan untouched", "sub_1", "price_unknown");
  });

  it("un cliente de Stripe sin usuario vinculado se ignora y se registra: el evento no entra en un bucle de reintentos (R4)", async () => {
    const db = new FakeDb();
    await expect(run(db, "customer.subscription.created", sub(), { sub_1: sub() })).resolves.toBeUndefined();
    expect(db.table("subscriptions")).toEqual([]);
    expect(console.error).toHaveBeenCalledWith("[billing] subscription of a Stripe customer without a linked user, ignored", "sub_1");
  });

  it("expectedState: trialing da plan Control; los estados de Stripe se normalizan", () => {
    expect(expectedState(sub({ status: "trialing" }))).toMatchObject({ plan: "control", status: "trialing" });
    expect(expectedState(sub({ status: "incomplete_expired" }))).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null });
  });

  it("eventos de tipos que no usamos se ignoran sin tocar nada", async () => {
    const db = seedUser();
    await run(db, "customer.created", { id: "cus_x" });
    expect(db.table("subscriptions")[0].plan).toBe("free");
  });
});

describe("reproceso de eventos pendientes", () => {
  it("espera exponencial con tope y límite de intentos; los atascados se reintentan; force lo ignora todo", () => {
    expect(retryDelayMs(0)).toBe(60_000);
    expect(retryDelayMs(3)).toBe(8 * 60_000);
    expect(retryDelayMs(20)).toBe(6 * 3_600_000);
    const row = (over: Record<string, unknown>) => ({ event_id: "e", type: "t", status: "failed", attempts: 1, updated_at: new Date(NOW.getTime() - 3 * 60_000).toISOString(), ...over });
    expect(isRetryDue(row({}), NOW, false)).toBe(true);
    expect(isRetryDue(row({ updated_at: new Date(NOW.getTime() - 60_000).toISOString() }), NOW, false)).toBe(false);
    expect(isRetryDue(row({ attempts: MAX_AUTO_ATTEMPTS }), NOW, false)).toBe(false);
    expect(isRetryDue(row({ attempts: MAX_AUTO_ATTEMPTS }), NOW, true)).toBe(true);
    expect(isRetryDue(row({ status: "processing", updated_at: new Date(NOW.getTime() - 20 * 60_000).toISOString() }), NOW, false)).toBe(true);
    expect(isRetryDue(row({ status: "processing" }), NOW, false)).toBe(false);
    expect(isRetryDue(row({ status: "processed" }), NOW, true)).toBe(false);
  });

  it("un evento de cobro que Stripe ya no conserva queda failed y visible; uno de suscripción lo cubre la conciliación", async () => {
    const old = new Date(NOW.getTime() - 3_600_000).toISOString();
    const db = new FakeDb().seed("stripe_webhook_events", [
      { event_id: "evt_pay", type: "checkout.session.completed", status: "failed", attempts: 1, updated_at: old, stripe_created_at: "2026-11-01T00:00:00Z" },
      { event_id: "evt_sub", type: "customer.subscription.updated", status: "failed", attempts: 1, updated_at: old, stripe_created_at: "2026-11-02T00:00:00Z" },
    ]);
    const report = await retryPendingEvents({ stripe: fakeStripe().stripe, db: asClient(db), now: () => NOW });
    expect(report).toMatchObject({ considered: 2, retried: 2, expired: 1, failed: 1, succeeded: 0 });
    const by = (id: string) => db.table("stripe_webhook_events").find((r) => r.event_id === id)!;
    expect(by("evt_pay")).toMatchObject({ status: "failed", attempts: MAX_AUTO_ATTEMPTS });
    expect(by("evt_sub").status).toBe("processed");
  });

  it("reprocesa con el evento releído de Stripe", async () => {
    const old = new Date(NOW.getTime() - 3_600_000).toISOString();
    const db = new FakeDb()
      .on("claim_stripe_event", claimStripeEventHandler(() => NOW))
      .seed("service_payments", [pendingPayment()])
      .seed("stripe_webhook_events", [{ event_id: "evt_retry", type: "checkout.session.completed", status: "failed", attempts: 1, updated_at: old }]);
    const f = fakeStripe();
    f.mock.events.retrieve.mockResolvedValueOnce({ ...eventObj("checkout.session.completed", paidSession()), id: "evt_retry" } as never);
    const report = await retryPendingEvents({ stripe: f.stripe, db: asClient(db), now: () => NOW });
    expect(report).toMatchObject({ retried: 1, succeeded: 1, failed: 0 });
    expect(db.table("service_payments")[0].status).toBe("paid");
  });
});

describe("processStripeEvent", () => {
  it("si el reclamo falla no se aplica nada", async () => {
    const db = new FakeDb().on("claim_stripe_event", () => {
      throw new Error("db down");
    });
    const r = await processStripeEvent({ stripe: fakeStripe().stripe, db: asClient(db) }, eventObj("checkout.session.completed", paidSession()));
    expect(r.outcome).toBe("claim_error");
  });

  it("deja constancia del precio de ECC usado en las pruebas (sin ids de AFD)", () => {
    expect(PRICE_MONTH).not.toMatch(/afd/i);
  });
});
