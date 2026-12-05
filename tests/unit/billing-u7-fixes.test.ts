/**
 * Segunda revisión de U7 (A1-A10): cada prueba reproduce un fallo encontrado por dos revisiones independientes y falla sin su
 * corrección. El doble de Stripe (helpers/fake-stripe.ts) sigue la regla de idempotencia de Stripe (misma clave y mismos
 * parámetros devuelven la primera respuesta; misma clave y otros parámetros es un error), que es lo que ocultó varios de ellos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlreadySubscribedError, assertPriceMatches, checkoutWindow, createControlCheckout, createPortal, hasLiveSubscription, PriceMismatchError, shownCents } from "@/server/billing/checkout";
import { processStripeEvent } from "@/server/billing/events";
import { loadBillingHealth, reconcileSubscriptions } from "@/server/billing/reconcile";
import { createServiceCheckout } from "@/server/billing/service-checkout";
import { markServicePaymentRefunded } from "@/server/billing/service-payments";
import { effectivePlan } from "@/server/billing/plans";
import { expectedState, syncSubscription } from "@/server/billing/sync";
import { claimStripeEventHandler, FakeDb } from "./helpers/fake-supabase";
import { eventObj, fakeStripe, PRICE_MONTH, PRICE_YEAR, priceObj, sessionObj, subscriptionObj, type FakeStripeOptions } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const SP = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-04T10:05:00.000Z");
const MIN = 60_000;
const asClient = (db: FakeDb) => db as unknown as SupabaseClient;
const linked = (over: Record<string, unknown> = {}) => ({
  user_id: U, plan: "free", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: null, current_period_end: null, cancel_at_period_end: false, billing_interval: null, reconciled_at: null, ...over,
});
const FEE_PRICE = { id: "price_gestionfee01", metadata: {}, unit_amount: 5000 };
const YEAR_PRICE = { id: PRICE_YEAR, unit_amount: shownCents("year"), recurring: { interval: "year", interval_count: 1 } };

beforeEach(() => {
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_test");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function controlStripe(extra: FakeStripeOptions = {}, clock: () => Date = () => NOW) {
  const f = fakeStripe({ now: clock, ...extra });
  f.mock.prices.retrieve.mockImplementation(async (id: string) =>
    priceObj(id === PRICE_YEAR ? { ...YEAR_PRICE } : { id, unit_amount: shownCents("month") }),
  );
  return f;
}
const ctrlDeps = (f: ReturnType<typeof fakeStripe>, db = new FakeDb().seed("subscriptions", [linked()]), now: () => Date = () => NOW) => ({ stripe: f.stripe, db: asClient(db), now });
const input = { userId: U, email: "a@example.test", interval: "month" as const, locale: "en" as const };
const statusOf = (f: ReturnType<typeof fakeStripe>, url: string) => f.sessions[url.split("/").pop()!]?.status;

describe("A1: no abrir otro Checkout si Stripe ya tiene una suscripción de plan viva", () => {
  it.each(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"])("la fila local aún no lo sabe (webhook pendiente) y Stripe la tiene %s: se rechaza", async (status) => {
    const f = controlStripe({ subscriptions: { sub_paid: subscriptionObj({ id: "sub_paid", customer: "cus_1", status }) } });
    await expect(createControlCheckout(ctrlDeps(f), input)).rejects.toBeInstanceOf(AlreadySubscribedError);
    expect(f.mock.subscriptions.list).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_1", status: "all" }));
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("una cancelada, una caducada o la cuota de Gestión (Price sin ecc_plan) no impiden contratar", async () => {
    const f = controlStripe({
      subscriptions: {
        sub_old: subscriptionObj({ id: "sub_old", status: "canceled" }),
        sub_exp: subscriptionObj({ id: "sub_exp", status: "incomplete_expired" }),
        sub_fee: subscriptionObj({ id: "sub_fee" }, FEE_PRICE),
      },
    });
    await expect(createControlCheckout(ctrlDeps(f), input)).resolves.toMatch(/^https:\/\/checkout\.stripe\.com\//);
  });

  it("si no se puede listar, no se abre Checkout a ciegas", async () => {
    const f = controlStripe();
    f.mock.subscriptions.list.mockRejectedValueOnce(new Error("network"));
    await expect(createControlCheckout(ctrlDeps(f), input)).rejects.toThrow(/network/);
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });
});

describe("A2: la idempotencia de Stripe no devuelve sesiones cerradas ni lanza", () => {
  it("mensual -> anual -> mensual en la misma ventana: la tercera es una sesión ABIERTA y distinta de la primera", async () => {
    const f = controlStripe();
    const deps = ctrlDeps(f);
    const first = await createControlCheckout(deps, input);
    const second = await createControlCheckout(deps, { ...input, interval: "year" });
    expect(statusOf(f, first)).toBe("expired");
    const third = await createControlCheckout(deps, input);
    expect(statusOf(f, third)).toBe("open");
    expect(statusOf(f, second)).toBe("expired");
    expect(third).not.toBe(first);
    // Un cuarto clic reabre la misma abierta (no crea otra).
    expect(await createControlCheckout(deps, input)).toBe(third);
  });

  it("cambiar de idioma tras cerrar una sesión en la misma ventana no da error de idempotencia", async () => {
    const f = controlStripe();
    const deps = ctrlDeps(f);
    await createControlCheckout(deps, input);
    await createControlCheckout(deps, { ...input, interval: "year" });
    const url = await createControlCheckout(deps, { ...input, locale: "es" });
    expect(statusOf(f, url)).toBe("open");
  });

  it("si Stripe devuelve (por reproducción de la clave) una sesión que no está abierta, se crea otra con una clave derivada y nunca se entrega la cerrada", async () => {
    const f = controlStripe();
    f.mock.checkout.sessions.create.mockImplementationOnce(async () => {
      f.sessions.cs_test_stale00001 = { mode: "subscription", status: "expired", customer: "cus_1", metadata: {}, url: null };
      return sessionObj({ id: "cs_test_stale00001", mode: "subscription", status: "open", url: "https://checkout.stripe.com/c/pay/cs_test_stale00001" });
    });
    const url = await createControlCheckout(ctrlDeps(f), input);
    expect(url).not.toContain("cs_test_stale00001");
    expect(statusOf(f, url)).toBe("open");
    const keys = f.mock.checkout.sessions.create.mock.calls.map((c) => (c[1] as { idempotencyKey: string }).idempotencyKey);
    expect(new Set(keys).size).toBe(2);
    expect(Math.max(...keys.map((k) => k.length))).toBeLessThanOrEqual(255);
  });

  it("si tampoco la segunda está abierta, falla en cerrado", async () => {
    const f = controlStripe();
    f.mock.checkout.sessions.create.mockImplementation(async () => {
      const id = `cs_test_dead${f.mock.checkout.sessions.create.mock.calls.length}0000`;
      f.sessions[id] = { mode: "subscription", status: "expired", customer: "cus_1", metadata: {}, url: null };
      return sessionObj({ id, mode: "subscription", status: "open" });
    });
    await expect(createControlCheckout(ctrlDeps(f), input)).rejects.toThrow(/open checkout session/);
  });

  it("la clave lleva el usuario, el periodo, el idioma y la ventana; las sesiones cerradas por esta petición la cambian", async () => {
    const f = controlStripe({ sessions: { cs_test_yearopen0001: { mode: "subscription", status: "open", customer: "cus_1", url: "https://checkout.stripe.com/c/pay/y", metadata: { ecc_user_id: U, ecc_plan: "control", ecc_interval: "year", ecc_price: PRICE_YEAR } } } });
    await createControlCheckout(ctrlDeps(f), input);
    const key = (f.mock.checkout.sessions.create.mock.calls[0][1] as { idempotencyKey: string }).idempotencyKey;
    expect(key.startsWith(`ecc-ctrl-${U}-month-en-${checkoutWindow(NOW).bucket}-`)).toBe(true);
    expect(key.endsWith("-0")).toBe(false);
  });
});

describe("A3: la sesión abierta que se reutiliza ha de cobrar el Price vigente", () => {
  const open = (price: string | undefined) => ({
    mode: "subscription" as const, status: "open" as const, customer: "cus_1", url: "https://checkout.stripe.com/c/pay/cs_test_prev00000001",
    metadata: { ecc_user_id: U, ecc_plan: "control", ecc_interval: "month", ...(price ? { ecc_price: price } : {}) },
  });

  it("la sesión nueva lleva ecc_price", async () => {
    const f = controlStripe();
    const url = await createControlCheckout(ctrlDeps(f), input);
    expect(f.sessions[url.split("/").pop()!]?.metadata).toMatchObject({ ecc_price: PRICE_MONTH });
  });

  it("con el mismo Price se reutiliza; con otro (o sin marca, abierta antes del cambio de precio) se cierra y se abre una nueva", async () => {
    const same = controlStripe({ sessions: { cs_test_prev00000001: open(PRICE_MONTH) } });
    expect(await createControlCheckout(ctrlDeps(same), input)).toBe("https://checkout.stripe.com/c/pay/cs_test_prev00000001");
    expect(same.mock.checkout.sessions.create).not.toHaveBeenCalled();
    for (const old of ["price_old19month", undefined]) {
      const f = controlStripe({ sessions: { cs_test_prev00000001: open(old) } });
      const url = await createControlCheckout(ctrlDeps(f), input);
      expect(url).not.toContain("cs_test_prev00000001");
      expect(f.sessions.cs_test_prev00000001.status).toBe("expired");
      expect(statusOf(f, url)).toBe("open");
    }
  });
});

describe("A4: cobro de servicios con la regla de idempotencia de Stripe", () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: SP, payer_id: U, entity_id: null, item_id: "oss-registration", quantity: 1, amount_cents: 15000, currency: "eur", status: "pending", stripe_checkout_session_id: null, ...over });
  const svcInput = { userId: U, email: "a@example.test", servicePaymentId: SP, locale: "en" as const };
  const setup = (clock: { at: Date }) => {
    // El reloj de Stripe va un minuto por delante del nuestro (latencia): el margen de caducidad ha de cubrirlo.
    const f = fakeStripe({ now: () => new Date(clock.at.getTime() + MIN) });
    const db = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row()]);
    return { f, db, deps: { stripe: f.stripe, db: asClient(db), now: () => clock.at } };
  };

  it("un fallo al guardar la sesión no bloquea el cobro: el reintento, en la misma ventana o en otra, abre una sesión ABIERTA y la guarda", async () => {
    for (const later of [5, 40, 300]) {
      const clock = { at: NOW };
      const { f, db, deps } = setup(clock);
      db.failingWrites.add("service_payments");
      await expect(createServiceCheckout(deps, svcInput)).rejects.toThrow(/link the checkout session/);
      db.failingWrites.delete("service_payments");
      clock.at = new Date(NOW.getTime() + later * MIN);
      const url = await createServiceCheckout(deps, svcInput);
      expect(statusOf(f, url)).toBe("open");
      expect(url).toContain(db.table("service_payments")[0].stripe_checkout_session_id as string);
    }
  });

  it("la clave lleva la fila, la sesión previa, la ventana y el idioma", async () => {
    const clock = { at: NOW };
    const { f, deps } = setup(clock);
    await createServiceCheckout(deps, svcInput);
    const key = (f.mock.checkout.sessions.create.mock.calls[0][1] as { idempotencyKey: string }).idempotencyKey;
    expect(key).toBe(`ecc-svc-${SP}-first-${checkoutWindow(NOW).bucket}-en`);
  });

  it("no guarda ni entrega una sesión que no esté abierta: crea otra con clave derivada", async () => {
    const clock = { at: NOW };
    const { f, db, deps } = setup(clock);
    f.mock.checkout.sessions.create.mockImplementationOnce(async () => {
      f.sessions.cs_test_stale00002 = { mode: "payment", status: "expired", customer: "cus_1", url: null };
      return sessionObj({ id: "cs_test_stale00002", mode: "payment", status: "open" });
    });
    const url = await createServiceCheckout(deps, svcInput);
    expect(url).not.toContain("cs_test_stale00002");
    expect(db.table("service_payments")[0].stripe_checkout_session_id).not.toBe("cs_test_stale00002");
    expect(statusOf(f, url)).toBe("open");
  });

  it("checkout.session.expired o async_payment_failed de una sesión distinta de la guardada es un no-op registrado; un pago de otra sesión sigue siendo un error", async () => {
    const db = new FakeDb()
      .on("claim_stripe_event", claimStripeEventHandler(() => NOW))
      .seed("service_payments", [{ id: SP, payer_id: U, status: "pending", amount_cents: 15000, currency: "eur", stripe_checkout_session_id: "cs_test_current0001", stripe_payment_intent_id: null }]);
    const deps = { stripe: fakeStripe().stripe, db: asClient(db), now: () => NOW };
    const stale = (type: string, status: string) => eventObj(type, sessionObj({ id: "cs_test_previous001", mode: "payment", status, payment_status: "unpaid", metadata: { ecc_service_payment_id: SP } }), { id: `evt_${type}` });
    expect((await processStripeEvent(deps, stale("checkout.session.expired", "expired"))).outcome).toBe("processed");
    expect((await processStripeEvent(deps, stale("checkout.session.async_payment_failed", "complete"))).outcome).toBe("processed");
    expect(db.table("service_payments")[0].status).toBe("pending");
    const paid = eventObj("checkout.session.completed", sessionObj({ id: "cs_test_previous001", metadata: { ecc_service_payment_id: SP } }), { id: "evt_paid_other" });
    expect(await processStripeEvent(deps, paid)).toMatchObject({ outcome: "failed", error: "service_payment_session_mismatch" });
    // Y la sesión guardada sí cierra la fila.
    const own = eventObj("checkout.session.expired", sessionObj({ id: "cs_test_current0001", mode: "payment", status: "expired", payment_status: "unpaid", metadata: { ecc_service_payment_id: SP } }), { id: "evt_own" });
    expect((await processStripeEvent(deps, own)).outcome).toBe("processed");
    expect(db.table("service_payments")[0].status).toBe("expired");
  });
});

describe("A5: caducidad con margen sobre el mínimo de Stripe", () => {
  it("entre 35 y 65 minutos desde cualquier instante de la ventana", () => {
    for (let s = 0; s < 3600; s += 17) {
      const at = new Date(NOW.getTime() + s * 1000);
      const delta = checkoutWindow(at).expiresAt - at.getTime() / 1000;
      expect(delta).toBeGreaterThanOrEqual(35 * 60);
      expect(delta).toBeLessThanOrEqual(65 * 60);
    }
  });

  it("en el último segundo de la ventana, con un minuto de latencia, Stripe (30 minutos como mínimo) aún la acepta", async () => {
    const edge = new Date((checkoutWindow(NOW).bucket + 1) * 30 * MIN - 1000);
    const f = controlStripe({}, () => new Date(edge.getTime() + MIN));
    await expect(createControlCheckout(ctrlDeps(f, undefined, () => edge), input)).resolves.toMatch(/^https:/);
  });
});

describe("A6: duplicate_live no se resuelve solo", () => {
  const subA = () => subscriptionObj({ id: "sub_A" });
  const synced = linked({ plan: "control", stripe_subscription_id: "sub_A", billing_interval: "month", current_period_end: new Date(1_800_000_000 * 1000).toISOString() });
  const dup = { id: "d-1", run_id: null, user_id: U, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_B", kind: "duplicate_live", detail: { kept_subscription: "sub_A", other_subscription: "sub_B" }, status: "open" };
  const run = async (db: FakeDb, listed: Stripe.Subscription[]) => {
    const f = fakeStripe({ subscriptions: Object.fromEntries(listed.map((s) => [s.id, s])) });
    return reconcileSubscriptions({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { trigger: "cron", repair: true, retryEvents: false });
  };

  it("aunque Stripe ya liste una sola suscripción viva, el duplicate_live sigue abierto hasta que una persona lo cierre", async () => {
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW)).seed("subscriptions", [synced]).seed("billing_discrepancies", [dup]);
    const r = await run(db, [subA()]);
    expect(r.checked).toBe(1);
    expect(db.table("billing_discrepancies").find((d) => d.id === "d-1")).toMatchObject({ status: "open" });
    expect(r.status).toBe("ok");
  });

  it("si no se puede actualizar o resolver un desajuste, la ejecución lo dice (error) en lugar de callar", async () => {
    // Un state_mismatch abierto que se repara: el update falla.
    const mismatch = { id: "d-2", run_id: null, user_id: U, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_A", kind: "state_mismatch", detail: {}, status: "open" };
    const stale = linked({ plan: "control", status: "past_due", stripe_subscription_id: "sub_A", billing_interval: "month", current_period_end: synced.current_period_end });
    const db = new FakeDb().seed("subscriptions", [stale]).seed("billing_discrepancies", [mismatch]);
    const f = fakeStripe({ subscriptions: { sub_A: subA() } });
    f.mock.subscriptions.list.mockResolvedValue({ data: [subA()] });
    db.failingWrites.add("billing_discrepancies");
    const r = await reconcileSubscriptions({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { trigger: "cron", repair: true, retryEvents: false });
    expect(r.status).toBe("error");
    expect(r.errors + (r.status === "error" ? 1 : 0)).toBeGreaterThan(0);
  });
});

describe("A7: devolución total antes del evento de pago", () => {
  const pending = (over: Record<string, unknown> = {}) => ({ id: SP, payer_id: U, status: "pending", amount_cents: 15000, currency: "eur", stripe_checkout_session_id: "cs_test_paid000001", stripe_payment_intent_id: null, ...over });
  const charge = (over: Record<string, unknown> = {}) => ({ id: "ch_1", object: "charge", payment_intent: "pi_1", refunded: true, refunds: { data: [{ id: "re_1" }] }, metadata: { ecc_service_payment_id: SP }, ...over }) as unknown as Stripe.Charge;

  it("con la fila aún pendiente el evento falla (se reintenta) en vez de darse por tratado; llegado el pago, el reintento la devuelve", async () => {
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW)).seed("service_payments", [pending()]);
    const deps = { stripe: fakeStripe().stripe, db: asClient(db), now: () => NOW };
    const refund = eventObj("charge.refunded", charge(), { id: "evt_refund_1" });
    expect(await processStripeEvent(deps, refund)).toMatchObject({ outcome: "failed", error: "service_payment_refund_before_paid" });
    expect(db.table("service_payments")[0].status).toBe("pending");
    const paid = eventObj("checkout.session.completed", sessionObj({ id: "cs_test_paid000001", client_reference_id: U, amount_subtotal: 15000, metadata: { ecc_service_payment_id: SP } }), { id: "evt_completed_late" });
    expect((await processStripeEvent(deps, paid)).outcome).toBe("processed");
    expect((await processStripeEvent(deps, refund)).outcome).toBe("processed");
    expect(db.table("service_payments")[0]).toMatchObject({ status: "refunded", stripe_payment_intent_id: "pi_1", stripe_refund_id: "re_1" });
  });

  it("sin la marca en el cargo se lee del PaymentIntent; sin marca en ninguno es un cargo ajeno y se ignora", async () => {
    const db = new FakeDb().seed("service_payments", [pending()]);
    const f = fakeStripe();
    (f.mock as unknown as Record<string, unknown>).paymentIntents = { retrieve: vi.fn(async () => ({ id: "pi_1", metadata: { ecc_service_payment_id: SP } })) };
    await expect(markServicePaymentRefunded(asClient(db), charge({ metadata: {} }), NOW, f.stripe)).rejects.toThrow(/refund_before_paid/);
    (f.mock as unknown as { paymentIntents: { retrieve: ReturnType<typeof vi.fn> } }).paymentIntents.retrieve.mockResolvedValue({ id: "pi_1", metadata: {} });
    expect(await markServicePaymentRefunded(asClient(db), charge({ metadata: {} }), NOW, f.stripe)).toBe("ignored");
    expect(await markServicePaymentRefunded(asClient(db), charge({ metadata: {} }), NOW)).toBe("ignored");
  });

  it("una devolución parcial que llega antes del pago se ignora, pero deja rastro en el log (sin datos personales) para revisarla", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const db = new FakeDb().seed("service_payments", [pending()]);
    expect(await markServicePaymentRefunded(asClient(db), charge({ refunded: false }), NOW)).toBe("ignored");
    expect(spy).toHaveBeenCalledTimes(1);
    const line = spy.mock.calls[0].join(" ");
    expect(line).toMatch(/partial refund before the paid event/);
    expect(line).toContain(SP);
    expect(line).not.toMatch(/@|cus_|ch_1/);
    spy.mockRestore();
  });

  it("una fila ya cerrada (caducada) o de otro PaymentIntent no se devuelve", async () => {
    const db = new FakeDb().seed("service_payments", [pending({ status: "expired" }), pending({ id: "44444444-4444-4444-8444-444444444444", status: "paid", stripe_payment_intent_id: "pi_other" })]);
    expect(await markServicePaymentRefunded(asClient(db), charge(), NOW)).toBe("ignored");
    expect(await markServicePaymentRefunded(asClient(db), charge({ metadata: { ecc_service_payment_id: "44444444-4444-4444-8444-444444444444" } }), NOW)).toBe("ignored");
  });
});

describe("A8: pausa de cobro y portal", () => {
  it("una suscripción con pause_collection no da acceso de pago", () => {
    const st = expectedState(subscriptionObj({ pause_collection: { behavior: "void", resumes_at: null } }));
    expect(st.plan).toBe("control");
    expect(st.status).toBe("unpaid");
    expect(effectivePlan(st.plan!, st.status)).toBe("free");
    expect(expectedState(subscriptionObj({ pause_collection: null })).status).toBe("active");
  });

  it("cancelada gana a la pausa: una suscripción canceled con pause_collection sigue siendo Gratis y sin suscripción viva", async () => {
    const sub = subscriptionObj({ id: "sub_A", status: "canceled", pause_collection: { behavior: "void", resumes_at: null } });
    expect(expectedState(sub)).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null });
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", status: "active", stripe_subscription_id: "sub_A" })]);
    await syncSubscription(asClient(db), sub, NOW);
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null });
    expect(await hasLiveSubscription(asClient(db), U)).toBe(false);
  });

  it("con el cobro activo, el portal exige STRIPE_PORTAL_CONFIGURATION (sin ella caería en la configuración por defecto del Dashboard)", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "");
    const f = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [linked()]);
    await expect(createPortal({ stripe: f.stripe, db: asClient(db) }, U, "en")).rejects.toThrow(/STRIPE_PORTAL_CONFIGURATION/);
    expect(f.mock.billingPortal.sessions.create).not.toHaveBeenCalled();
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_test");
    await expect(createPortal({ stripe: f.stripe, db: asClient(db) }, U, "en")).resolves.toMatch(/^https:/);
  });
});

describe("A9: suscripción de plan en un cliente sin usuario vinculado", () => {
  it("de un Price nuestro queda como desajuste abierto (visible para el admin); de otro, solo se ignora", async () => {
    const db = new FakeDb();
    const own = subscriptionObj({ id: "sub_X", customer: "cus_nobody" });
    expect(await syncSubscription(asClient(db), own, NOW)).toBe("unlinked");
    expect(db.table("billing_discrepancies")).toEqual([expect.objectContaining({ kind: "unlinked_customer", status: "open", run_id: null, user_id: null, stripe_customer_id: "cus_nobody", stripe_subscription_id: "sub_X" })]);
    // Repetido: no se duplica.
    await syncSubscription(asClient(db), own, NOW);
    expect(db.table("billing_discrepancies")).toHaveLength(1);
    // Un Price que no es de un plan nuestro (cuota de Gestión): solo se ignora.
    const other = new FakeDb();
    expect(await syncSubscription(asClient(other), subscriptionObj({ id: "sub_Y", customer: "cus_nobody" }, FEE_PRICE), NOW)).toBe("unlinked");
    expect(other.table("billing_discrepancies")).toEqual([]);
    // Una terminada de un Price nuestro no necesita revisión.
    const ended = new FakeDb();
    await syncSubscription(asClient(ended), subscriptionObj({ id: "sub_Z", customer: "cus_nobody", status: "canceled" }), NOW);
    expect(ended.table("billing_discrepancies")).toEqual([]);
  });

  it("loadBillingHealth lo cuenta entre los abiertos", async () => {
    const db = new FakeDb();
    await syncSubscription(asClient(db), subscriptionObj({ id: "sub_X", customer: "cus_nobody" }), NOW);
    const health = await loadBillingHealth(asClient(db), NOW, true);
    expect(health.openDiscrepancies).toBe(1);
    expect(health.discrepancies[0]).toMatchObject({ kind: "unlinked_customer" });
  });
});

describe("A10: el Price ha de ser el de Control y el importe se redondea", () => {
  const ok = (over: Record<string, unknown>) => () => assertPriceMatches(priceObj({ unit_amount: shownCents("month"), ...over }) as never, "month");
  it("sin metadata.ecc_plan=control no vale, aunque su id sea el del entorno", () => {
    expect(ok({ metadata: { ecc_plan: "control" } })).not.toThrow();
    expect(ok({ metadata: {} })).toThrow(PriceMismatchError);
    expect(ok({ metadata: { ecc_plan: "Control" } })).toThrow(PriceMismatchError);
    expect(ok({ metadata: { ecc_plan: "empresa" } })).toThrow(PriceMismatchError);
  });
  it("el Price ha de ser plano: per_unit, sin transform_quantity, licenciado (no medido) y sin importes en otra moneda", () => {
    expect(ok({ billing_scheme: "per_unit", transform_quantity: null, currency_options: { eur: { unit_amount: 2900 } } })).not.toThrow();
    expect(ok({ currency_options: {} })).not.toThrow();
    expect(ok({ billing_scheme: "tiered" })).toThrow(PriceMismatchError);
    expect(ok({ billing_scheme: undefined })).toThrow(PriceMismatchError);
    expect(ok({ transform_quantity: { divide_by: 2, round: "up" } })).toThrow(PriceMismatchError);
    expect(ok({ recurring: { interval: "month", interval_count: 1, usage_type: "metered" } })).toThrow(PriceMismatchError);
    expect(ok({ recurring: { interval: "month", interval_count: 1, usage_type: undefined } })).toThrow(PriceMismatchError);
    expect(ok({ currency_options: { eur: { unit_amount: 2900 }, usd: { unit_amount: 3100 } } })).toThrow(PriceMismatchError);
    expect(ok({ currency_options: { usd: { unit_amount: 3100 } } })).toThrow(PriceMismatchError);
  });
  it("el Price se pide a Stripe con currency_options expandido (sin ello no se vería ninguna moneda extra)", async () => {
    const f = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [linked()]);
    f.mock.subscriptions.list.mockResolvedValue({ data: [] });
    vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
    await createControlCheckout({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { userId: U, email: undefined, interval: "month", locale: "en" });
    expect(f.mock.prices.retrieve).toHaveBeenCalledWith(PRICE_MONTH, { expand: ["currency_options"] });
  });
  it("shownCents es entero aunque el importe mostrado tenga decimales", () => {
    expect(Number.isInteger(shownCents("month"))).toBe(true);
    expect(Math.round(19.99 * 100)).toBe(1999); // 19.99 * 100 = 1998.9999999999998 sin redondear
  });
});

describe("A11: riesgo (disputas y avisos de fraude) en el estado de facturación", () => {
  it("loadBillingHealth cuenta los eventos de riesgo de los últimos 30 días", async () => {
    const day = 86_400_000;
    const ev = (id: string, type: string, ageDays: number) => ({ event_id: id, type, status: "processed", attempts: 1, received_at: new Date(NOW.getTime() - ageDays * day).toISOString(), updated_at: NOW.toISOString() });
    const db = new FakeDb().seed("stripe_webhook_events", [ev("e1", "charge.dispute.created", 2), ev("e2", "radar.early_fraud_warning.created", 10), ev("e3", "charge.dispute.created", 45), ev("e4", "invoice.paid", 1)]);
    expect((await loadBillingHealth(asClient(db), NOW, true)).riskEvents).toBe(2);
  });
});
