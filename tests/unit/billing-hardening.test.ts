/**
 * Revisión y auditoría de seguridad de U7 (R4-R7, S1, S3, S4): suscripciones ajenas o de Gestión que no tocan la fila, una sola
 * suscripción viva por usuario, reintentos sin inanición, lecturas que fallan en cerrado, sesiones de Checkout únicas y
 * con caducidad, tope por usuario y aviso del orden de puesta en marcha. Dobles de Stripe y de la base de datos, reloj inyectado.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertPriceMatches, checkoutWindow, createControlCheckout, createPortal, ensureCustomer, expireOtherControlSessions, hasLiveSubscription, PriceMismatchError,
} from "@/server/billing/checkout";
import { handleEvent, MAX_AUTO_ATTEMPTS, processStripeEvent, retryPendingEvents } from "@/server/billing/events";
import { limitsMismatch, loadBillingHealth, reconcileSubscriptions } from "@/server/billing/reconcile";
import { createServiceCheckout } from "@/server/billing/service-checkout";
import { markServicePaymentPaid } from "@/server/billing/service-payments";
import { syncSubscription } from "@/server/billing/sync";
import { claimStripeEventHandler, FakeDb } from "./helpers/fake-supabase";
import { eventObj, fakeStripe, PRICE_MONTH, PRICE_YEAR, priceObj, sessionObj, subscriptionObj } from "./helpers/fake-stripe";

vi.mock("@/content/feature-build", async (orig) => (await import("./helpers/all-built")).allBuiltFactory(orig as never));
const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SP = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-04T10:00:00.000Z");
const asClient = (db: FakeDb) => db as unknown as SupabaseClient;
const FEE_PRICE = { id: "price_gestionfee01", metadata: {}, unit_amount: 5000 };

beforeEach(() => {
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const linked = (over: Record<string, unknown> = {}) => ({
  user_id: U, plan: "free", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: null, current_period_end: null, cancel_at_period_end: false, billing_interval: null, reconciled_at: null, ...over,
});
const created = (sub: Stripe.Subscription) => eventObj("customer.subscription.created", sub);
const stripeWith = (subs: Record<string, Stripe.Subscription>) => fakeStripe({ subscriptions: subs });

describe("R4: suscripciones que no son de un plan, o de un cliente sin vincular", () => {
  it("una cuota de Gestión (Price sin ecc_plan) en un cliente vinculado se ignora y se registra: la fila no cambia", async () => {
    const fee = subscriptionObj({ id: "sub_G" }, FEE_PRICE);
    const db = new FakeDb().seed("subscriptions", [linked()]);
    const f = stripeWith({ sub_G: fee });
    await expect(handleEvent({ stripe: f.stripe, db: asClient(db), now: () => NOW }, created(fee))).resolves.toBeUndefined();
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "active", stripe_subscription_id: null, reconciled_at: null });
    expect(console.error).toHaveBeenCalledWith("[billing] unrecognised Stripe price on a live subscription, plan untouched", "sub_G", "price_gestionfee01");
  });

  it("no toma el relevo de una suscripción de Control ni hereda su plan (reproducción F1b de la auditoría)", async () => {
    const ctrl = subscriptionObj({ id: "sub_C" });
    const fee = subscriptionObj({ id: "sub_G" }, FEE_PRICE);
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_C", billing_interval: "month" })]);
    const deps = { stripe: stripeWith({ sub_C: ctrl, sub_G: fee }).stripe, db: asClient(db), now: () => NOW };
    await handleEvent(deps, created(fee));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_C" });
    // Y la baja de la de Gestión tampoco toca la fila (no es la suya).
    await handleEvent(deps, eventObj("customer.subscription.deleted", subscriptionObj({ id: "sub_G", status: "canceled" }, FEE_PRICE)));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_C" });
  });

  it("la suscripción a la que la fila ya apunta con un Price desconocido actualiza el estado pero nunca el plan", async () => {
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_1" })]);
    const out = await syncSubscription(asClient(db), subscriptionObj({ id: "sub_1", status: "past_due" }, FEE_PRICE), NOW);
    expect(out).toBe("unrecognized_price");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "past_due", stripe_subscription_id: "sub_1" });
  });

  it("cliente sin usuario vinculado: el evento queda procesado (sin 500 ni reintentos) y la base no cambia", async () => {
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW));
    const sub = subscriptionObj({ id: "sub_X", customer: "cus_nobody" });
    const f = stripeWith({ sub_X: sub });
    const r = await processStripeEvent({ stripe: f.stripe, db: asClient(db), now: () => NOW }, created(sub));
    expect(r).toEqual({ outcome: "processed" });
    expect(db.table("stripe_webhook_events")[0]).toMatchObject({ status: "processed" });
    expect(db.table("subscriptions")).toEqual([]);
  });

  it("una suscripción terminada que no es la de la fila no la limpia, tampoco con la fila sin suscripción", async () => {
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", status: "active", stripe_subscription_id: "sub_cur" })]);
    expect(await syncSubscription(asClient(db), subscriptionObj({ id: "sub_old", status: "canceled" }), NOW)).toBe("stale");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_cur" });
    const none = new FakeDb().seed("subscriptions", [linked()]);
    expect(await syncSubscription(asClient(none), subscriptionObj({ id: "sub_old", status: "canceled" }), NOW)).toBe("stale");
    expect(none.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "active", reconciled_at: null });
  });

  it("la suscripción vigente se sincroniza con normalidad", async () => {
    const db = new FakeDb().seed("subscriptions", [linked()]);
    expect(await syncSubscription(asClient(db), subscriptionObj({ id: "sub_1" }), NOW)).toBe("synced");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_1", reconciled_at: NOW.toISOString() });
  });
});

describe("S1: una sola suscripción viva por usuario", () => {
  const subA = () => subscriptionObj({ id: "sub_A" });
  const subB = () => subscriptionObj({ id: "sub_B" }, { id: PRICE_YEAR, unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } });

  it("una segunda suscripción viva no pisa la fila: duplicate_live abierto, sin datos personales, una sola vez", async () => {
    const f = stripeWith({ sub_A: subA(), sub_B: subB() });
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_A", billing_interval: "month" })]);
    expect(await syncSubscription(asClient(db), subB(), NOW, f.stripe)).toBe("duplicate_live");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_A", billing_interval: "month", reconciled_at: null });
    expect(db.table("billing_discrepancies")).toEqual([
      expect.objectContaining({ kind: "duplicate_live", status: "open", run_id: null, user_id: U, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_B", detail: { kept_subscription: "sub_A", other_subscription: "sub_B" } }),
    ]);
    // Repetido (otro evento de la misma): no se duplica.
    await syncSubscription(asClient(db), subB(), NOW, f.stripe);
    expect(db.table("billing_discrepancies")).toHaveLength(1);
  });

  it("si la anterior ya no está viva en Stripe (cancelada o inexistente) la nueva sí ocupa la fila, con SU plan", async () => {
    const dead = subscriptionObj({ id: "sub_A", status: "canceled" });
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_A", billing_interval: "month" })]);
    expect(await syncSubscription(asClient(db), subB(), NOW, stripeWith({ sub_A: dead }).stripe)).toBe("synced");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_B", billing_interval: "year" });
    const gone = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_A" })]);
    expect(await syncSubscription(asClient(gone), subB(), NOW, stripeWith({}).stripe)).toBe("synced");
    expect(gone.table("subscriptions")[0].stripe_subscription_id).toBe("sub_B");
    expect(gone.table("billing_discrepancies")).toEqual([]);
  });

  it("un fallo de Stripe al comprobar la anterior no decide nada: el error sube y el evento se reintenta", async () => {
    const f = stripeWith({});
    f.mock.subscriptions.retrieve.mockRejectedValueOnce(Object.assign(new Error("network"), { code: "api_connection_error" }));
    const db = new FakeDb().seed("subscriptions", [linked({ plan: "control", stripe_subscription_id: "sub_A" })]);
    await expect(syncSubscription(asClient(db), subB(), NOW, f.stripe)).rejects.toThrow(/network/);
    expect(db.table("subscriptions")[0].stripe_subscription_id).toBe("sub_A");
  });

  it("sin cliente de Stripe decide el estado local: viva = no se pisa; cancelada = sí", async () => {
    const live = new FakeDb().seed("subscriptions", [linked({ plan: "control", status: "past_due", stripe_subscription_id: "sub_A" })]);
    expect(await syncSubscription(asClient(live), subB(), NOW)).toBe("duplicate_live");
    const dead = new FakeDb().seed("subscriptions", [linked({ plan: "control", status: "canceled", stripe_subscription_id: "sub_A" })]);
    expect(await syncSubscription(asClient(dead), subB(), NOW)).toBe("synced");
  });

  it("reproducción F1 de la auditoría: A y B vivas; la fila no cambia con B y el borrado de B no deja a A sin plan", async () => {
    const f = stripeWith({ sub_A: subA(), sub_B: subB() });
    const db = new FakeDb().seed("subscriptions", [linked()]);
    const deps = { stripe: f.stripe, db: asClient(db), now: () => NOW };
    const done = (sub: string) => eventObj("checkout.session.completed", sessionObj({ mode: "subscription", subscription: sub, customer: "cus_1", client_reference_id: U }));
    await handleEvent(deps, done("sub_A"));
    await handleEvent(deps, done("sub_B"));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_A" });
    // La renovación de B falla: la fila (A, al corriente) no se ve afectada.
    f.subscriptions.sub_B = subscriptionObj({ id: "sub_B", status: "past_due" }, { id: PRICE_YEAR, unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } });
    await handleEvent(deps, eventObj("invoice.payment_failed", { id: "in_B", parent: { subscription_details: { subscription: "sub_B" } } }));
    expect(db.table("subscriptions")[0]).toMatchObject({ status: "active", stripe_subscription_id: "sub_A" });
    // Se da de baja B: A sigue.
    await handleEvent(deps, eventObj("customer.subscription.deleted", subscriptionObj({ id: "sub_B", status: "canceled" })));
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_A" });
  });

  describe("Checkout de Control", () => {
    const priceFor = (id: string) => priceObj({ id, unit_amount: id === PRICE_YEAR ? 29000 : 2900, recurring: { interval: id === PRICE_YEAR ? "year" : "month", interval_count: 1 } });
    const setup = () => {
      const f = fakeStripe();
      f.mock.prices.retrieve.mockImplementation(async (id: string) => priceFor(id));
      const db = new FakeDb().seed("subscriptions", [linked()]);
      return { f, db, deps: { stripe: f.stripe, db: asClient(db), now: () => NOW } };
    };
    const open = (id: string, interval: string | undefined, over: Record<string, unknown> = {}) =>
      sessionObj({ id, mode: "subscription", status: "open", url: `https://checkout.stripe.com/c/pay/${id}`, metadata: { ecc_user_id: U, ecc_plan: "control", ...(interval ? { ecc_interval: interval, ecc_price: interval === "year" ? PRICE_YEAR : PRICE_MONTH } : {}) }, ...over });
    /** Sesiones abiertas que Stripe devolvería al listar (y que además existen, para poder cerrarlas). */
    const listed = (f: ReturnType<typeof fakeStripe>, sessions: Stripe.Checkout.Session[]) => {
      for (const s of sessions) f.sessions[s.id] = s;
      f.mock.checkout.sessions.list.mockResolvedValueOnce({ data: sessions });
    };
    const input = { userId: U, email: "a@example.test", interval: "month" as const, locale: "en" as const };

    it("caducidad corta (35-65 minutos) y clave de idempotencia por usuario, periodo, idioma y ventana", async () => {
      const { f, deps } = setup();
      await createControlCheckout(deps, input);
      const [params, opts] = f.mock.checkout.sessions.create.mock.calls[0] as unknown as [{ expires_at: number }, { idempotencyKey: string }];
      const nowS = NOW.getTime() / 1000;
      expect(params.expires_at - nowS).toBeGreaterThanOrEqual(35 * 60);
      expect(params.expires_at - nowS).toBeLessThanOrEqual(65 * 60);
      expect(opts.idempotencyKey).toBe(`ecc-ctrl-${U}-month-en-${checkoutWindow(NOW).bucket}-0`);
      await createControlCheckout(deps, { ...input, interval: "year" });
      const [, optsYear] = f.mock.checkout.sessions.create.mock.calls[1] as unknown as [unknown, { idempotencyKey: string }];
      expect(optsYear.idempotencyKey).toMatch(new RegExp(`^ecc-ctrl-${U}-year-en-${checkoutWindow(NOW).bucket}-[0-9a-f]{16}$`));
    });

    it("la caducidad es siempre de 35 a 65 minutos, sea cual sea el momento de la ventana", () => {
      for (let m = 0; m < 24 * 60; m += 7) {
        const at = new Date(NOW.getTime() + m * 60_000);
        const { expiresAt } = checkoutWindow(at);
        const delta = expiresAt - at.getTime() / 1000;
        expect(delta).toBeGreaterThanOrEqual(35 * 60);
        expect(delta).toBeLessThanOrEqual(65 * 60);
      }
    });

    it("con una sesión abierta del mismo periodo se devuelve esa y no se crea otra", async () => {
      const { f, deps } = setup();
      listed(f, [open("cs_test_open00000001", "month")]);
      expect(await createControlCheckout(deps, input)).toBe("https://checkout.stripe.com/c/pay/cs_test_open00000001");
      expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
      expect(f.mock.checkout.sessions.expire).not.toHaveBeenCalled();
      expect(f.mock.checkout.sessions.list).toHaveBeenCalledWith({ customer: "cus_1", status: "open", limit: 20 });
    });

    it("las abiertas de otro periodo (o sin la marca), y las repetidas, se cierran antes de abrir la nueva", async () => {
      const { f, deps } = setup();
      listed(f, [open("cs_test_year00000001", "year"), open("cs_test_nomark000001", undefined), open("cs_test_month0000001", "month"), open("cs_test_month0000002", "month")]);
      expect(await createControlCheckout(deps, input)).toBe("https://checkout.stripe.com/c/pay/cs_test_month0000001");
      expect(f.mock.checkout.sessions.expire.mock.calls.map((c) => c[0]).sort()).toEqual(["cs_test_month0000002", "cs_test_nomark000001", "cs_test_year00000001"]);
      expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
      // Solo de otro periodo: se cierran y se abre la del periodo pedido.
      const other = setup();
      listed(other.f, [open("cs_test_year00000009", "year")]);
      await createControlCheckout(other.deps, input);
      expect(other.f.mock.checkout.sessions.expire).toHaveBeenCalledWith("cs_test_year00000009");
      expect(other.f.mock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    });

    it("sesiones de otro usuario o que no son de Control no se tocan", async () => {
      const { f, deps } = setup();
      listed(f, [
        open("cs_test_otheruser001", "month", { metadata: { ecc_user_id: OTHER, ecc_plan: "control", ecc_interval: "month" } }),
        open("cs_test_service00001", "month", { mode: "payment" }),
        open("cs_test_noplan000001", "month", { metadata: { ecc_user_id: U } }),
      ]);
      await createControlCheckout(deps, input);
      expect(f.mock.checkout.sessions.expire).not.toHaveBeenCalled();
      expect(f.mock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    });

    it("si no se puede cerrar una abierta o listarlas, no se abre otra (falla en cerrado)", async () => {
      const a = setup();
      listed(a.f, [open("cs_test_year00000001", "year")]);
      a.f.mock.checkout.sessions.expire.mockRejectedValueOnce(new Error("already completed"));
      await expect(createControlCheckout(a.deps, input)).rejects.toThrow(/already completed/);
      expect(a.f.mock.checkout.sessions.create).not.toHaveBeenCalled();
      const b = setup();
      b.f.mock.checkout.sessions.list.mockRejectedValueOnce(new Error("network"));
      await expect(createControlCheckout(b.deps, input)).rejects.toThrow(/network/);
      expect(b.f.mock.checkout.sessions.create).not.toHaveBeenCalled();
    });

    it("al activarse una suscripción por Checkout se cierran las demás sesiones de Control abiertas (otra pestaña)", async () => {
      const f = stripeWith({ sub_A: subA() });
      f.mock.checkout.sessions.list.mockResolvedValueOnce({ data: [open("cs_test_done00000001", "month"), open("cs_test_tab200000001", "year")] });
      const db = new FakeDb().seed("subscriptions", [linked()]);
      const ev = eventObj("checkout.session.completed", sessionObj({ id: "cs_test_done00000001", mode: "subscription", subscription: "sub_A", customer: "cus_1", client_reference_id: U }));
      await handleEvent({ stripe: f.stripe, db: asClient(db), now: () => NOW }, ev);
      expect(f.mock.checkout.sessions.expire.mock.calls.map((c) => c[0])).toEqual(["cs_test_tab200000001"]);
      expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_A" });
    });

    it("el cierre de cortesía nunca lanza (el evento no falla por ello)", async () => {
      const f = fakeStripe();
      f.mock.checkout.sessions.list.mockRejectedValueOnce(new Error("network"));
      await expect(expireOtherControlSessions(f.stripe, "cus_1", U)).resolves.toBeUndefined();
    });
  });

  describe("conciliación", () => {
    const setup = (rows: Record<string, unknown>[], subs: Record<string, Stripe.Subscription>, listed: Stripe.Subscription[]) => {
      const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW)).seed("subscriptions", rows);
      const f = stripeWith(subs);
      f.mock.subscriptions.list.mockResolvedValue({ data: listed });
      return { db, f, deps: { stripe: f.stripe, db: asClient(db), now: () => NOW } };
    };
    const synced = linked({ plan: "control", stripe_subscription_id: "sub_A", billing_interval: "month", current_period_end: new Date(1_800_000_000 * 1000).toISOString() });

    it("lista siempre las suscripciones del cliente y marca más de una viva de plan como duplicate_live, sin repararla", async () => {
      const { db, f, deps } = setup([synced], { sub_A: subA(), sub_B: subB() }, [subA(), subB()]);
      const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(f.mock.subscriptions.list).toHaveBeenCalledWith({ customer: "cus_1", status: "all", limit: 100 });
      expect(r).toMatchObject({ status: "discrepancies", discrepancies: 1, repaired: 0 });
      expect(db.table("billing_discrepancies")).toEqual([
        expect.objectContaining({ kind: "duplicate_live", status: "open", detail: { subscriptions: ["sub_A", "sub_B"], local_subscription: "sub_A" } }),
      ]);
      expect(db.table("subscriptions")[0]).toMatchObject({ stripe_subscription_id: "sub_A" });
    });

    it("una cuota de Gestión viva junto a Control no es un duplicado; una cancelada tampoco", async () => {
      const fee = subscriptionObj({ id: "sub_G" }, FEE_PRICE);
      const old = subscriptionObj({ id: "sub_old", status: "canceled" });
      const { db, deps } = setup([synced], { sub_A: subA() }, [subA(), fee, old]);
      const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(r).toMatchObject({ status: "ok", discrepancies: 0 });
      expect(db.table("billing_discrepancies")).toEqual([]);
    });

    it("con la fila sin suscripción, repara con la de plan y no con la de Gestión", async () => {
      const fee = subscriptionObj({ id: "sub_G" }, FEE_PRICE);
      const { db, deps } = setup([linked()], { sub_A: subA(), sub_G: fee }, [fee, subA()]);
      const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(r).toMatchObject({ discrepancies: 1, repaired: 1 });
      expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_A" });
      // Solo la de Gestión viva: no hay nada que dar de alta.
      const only = setup([linked()], { sub_G: fee }, [fee]);
      expect((await reconcileSubscriptions(only.deps, { trigger: "cron", repair: true, retryEvents: false })).discrepancies).toBe(0);
      expect(only.db.table("subscriptions")[0]).toMatchObject({ plan: "free", stripe_subscription_id: null });
    });

    it("el duplicate_live anotado por el webhook se reutiliza (no se duplica) y NO se cierra solo cuando desaparece (A6: decide una persona)", async () => {
      const { db, deps } = setup([synced], { sub_A: subA(), sub_B: subB() }, [subA(), subB()]);
      db.seed("billing_discrepancies", [{ id: "d-webhook", run_id: null, user_id: U, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_B", kind: "duplicate_live", detail: {}, status: "open" }]);
      await reconcileSubscriptions(deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(db.table("billing_discrepancies")).toHaveLength(1);
      expect(db.table("billing_discrepancies")[0]).toMatchObject({ id: "d-webhook", status: "open" });
      // Se cancela B en Stripe: sigue abierto, pendiente de la decisión sobre el reembolso.
      const next = setup([synced], { sub_A: subA() }, [subA()]);
      next.db.seed("billing_discrepancies", db.table("billing_discrepancies"));
      await reconcileSubscriptions(next.deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(next.db.table("billing_discrepancies")[0]).toMatchObject({ id: "d-webhook", status: "open" });
    });

    it("si no se puede cerrar o sellar la fila, cuenta un error en lugar de darla por reparada", async () => {
      const orphan = setup([synced], {}, []);
      orphan.db.failingWrites.add("subscriptions");
      const r = await reconcileSubscriptions(orphan.deps, { trigger: "cron", repair: true, retryEvents: false });
      expect(r.repaired).toBe(0);
      expect(r.errors).toBe(1);
      expect(orphan.db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_A" });
      const ok = setup([synced], { sub_A: subA() }, [subA()]);
      ok.db.failingWrites.add("subscriptions");
      expect((await reconcileSubscriptions(ok.deps, { trigger: "cron", repair: true, retryEvents: false })).errors).toBe(1);
    });
  });
});

describe("R5: los reintentos no pasan hambre", () => {
  it("cincuenta eventos agotados y antiguos no ocupan todas las plazas: el nuevo fallido se reintenta; con force entran todos", async () => {
    const old = new Date(NOW.getTime() - 3_600_000).toISOString();
    const exhausted = Array.from({ length: 60 }, (_, i) => ({
      event_id: `evt_dead_${i}`, type: "checkout.session.completed", status: "failed", attempts: MAX_AUTO_ATTEMPTS, updated_at: old, stripe_created_at: `2026-10-01T00:00:${String(i).padStart(2, "0")}Z`,
    }));
    const fresh = { event_id: "evt_new", type: "customer.subscription.updated", status: "failed", attempts: 1, updated_at: old, stripe_created_at: "2026-12-04T09:00:00Z" };
    const make = () => new FakeDb().seed("stripe_webhook_events", [...exhausted, fresh]);
    const db = make();
    const report = await retryPendingEvents({ stripe: fakeStripe().stripe, db: asClient(db), now: () => NOW }, { limit: 50 });
    expect(report.considered).toBe(1);
    expect(db.table("stripe_webhook_events").find((e) => e.event_id === "evt_new")!.status).toBe("processed");
    const forced = await retryPendingEvents({ stripe: fakeStripe().stripe, db: asClient(make()), now: () => NOW }, { limit: 50, force: true });
    expect(forced.considered).toBe(50);
  });

  it("los atascados (received o processing) siguen entrando aunque tengan muchos intentos", async () => {
    const old = new Date(NOW.getTime() - 3_600_000).toISOString();
    const db = new FakeDb().seed("stripe_webhook_events", [{ event_id: "evt_stuck", type: "customer.subscription.updated", status: "processing", attempts: 20, updated_at: old, stripe_created_at: "2026-12-04T09:00:00Z" }]);
    const report = await retryPendingEvents({ stripe: fakeStripe().stripe, db: asClient(db), now: () => NOW });
    expect(report.considered).toBe(1);
  });
});

describe("R6: una lectura que falla no se toma por «no hay»", () => {
  it("hasLiveSubscription, ensureCustomer y createPortal lanzan si no pueden leer", async () => {
    const db = new FakeDb();
    db.failing.add("subscriptions");
    const f = fakeStripe();
    await expect(hasLiveSubscription(asClient(db), U)).rejects.toThrow(/subscriptions lookup/);
    await expect(ensureCustomer({ stripe: f.stripe, db: asClient(db) }, U, "a@example.test", "en")).rejects.toThrow(/subscriptions lookup/);
    expect(f.mock.customers.create).not.toHaveBeenCalled();
    await expect(createPortal({ stripe: f.stripe, db: asClient(db) }, U, "en")).rejects.toThrow(/subscriptions lookup/);
    expect(f.mock.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
});

describe("assertPriceMatches exige el Price de Control", () => {
  it("un Price de otro plan o desconocido con el mismo importe no vale", () => {
    expect(() => assertPriceMatches(priceObj() as never, "month")).not.toThrow();
    expect(() => assertPriceMatches(priceObj({ metadata: { ecc_plan: "empresa" } }) as never, "month")).toThrow(PriceMismatchError);
    expect(() => assertPriceMatches(priceObj({ id: "price_otro000001", metadata: {} }) as never, "month")).toThrow(PriceMismatchError);
    // Sin metadatos, aunque sea el id del entorno: no vale (A10; el script de configuración marca todos los Prices).
    expect(() => assertPriceMatches(priceObj({ metadata: {} }) as never, "month")).toThrow(PriceMismatchError);
  });
});

describe("S3: cobro de servicios sin sesiones huérfanas", () => {
  const row = (over: Record<string, unknown> = {}) => ({ id: SP, payer_id: U, entity_id: null, item_id: "oss-registration", quantity: 1, amount_cents: 15000, currency: "eur", status: "pending", stripe_checkout_session_id: null, ...over });
  const input = { userId: U, email: "a@example.test", servicePaymentId: SP, locale: "en" as const };
  const sessionsOpen = (f: ReturnType<typeof fakeStripe>) =>
    f.mock.checkout.sessions.retrieve.mockImplementation(async (id: string) => sessionObj({ id, mode: "payment", status: "open", url: `https://checkout.stripe.com/c/pay/${id}` }));

  it("reproducción F2: dos peticiones simultáneas dejan UNA sesión pagable; la perdedora se cierra y devuelve la guardada", async () => {
    const db = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row()]);
    const f = fakeStripe();
    sessionsOpen(f);
    let n = 0;
    f.mock.checkout.sessions.create.mockImplementation(async () => {
      const id = `cs_test_svc0000000${++n}`;
      await new Promise((r) => setTimeout(r, n === 1 ? 30 : 5)); // la primera vuelve más tarde de Stripe
      return sessionObj({ id, mode: "payment", status: "open", url: `https://checkout.stripe.com/c/pay/${id}` });
    });
    const deps = { stripe: f.stripe, db: asClient(db), now: () => NOW };
    const [u1, u2] = await Promise.all([createServiceCheckout(deps, input), createServiceCheckout(deps, input)]);
    expect(u1).toBe(u2);
    const stored = db.table("service_payments")[0].stripe_checkout_session_id as string;
    expect(u1).toContain(stored);
    const loser = stored === "cs_test_svc00000001" ? "cs_test_svc00000002" : "cs_test_svc00000001";
    expect(f.mock.checkout.sessions.expire).toHaveBeenCalledTimes(1);
    expect(f.mock.checkout.sessions.expire).toHaveBeenCalledWith(loser);
    // Lo que se pague es lo guardado: el webhook lo casa.
    const paid = sessionObj({ id: stored, client_reference_id: U, amount_subtotal: 15000, metadata: { ecc_service_payment_id: SP } }) as Stripe.Checkout.Session;
    await markServicePaymentPaid(asClient(db), paid, NOW);
    expect(db.table("service_payments")[0].status).toBe("paid");
  });

  it("si Stripe devuelve la MISMA sesión a las dos (misma clave de idempotencia) no se cierra nada", async () => {
    const db = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row()]);
    const f = fakeStripe();
    f.mock.checkout.sessions.create.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 5));
      f.sessions.cs_test_same00000001 = { mode: "payment", status: "open", url: "https://checkout.stripe.com/c/pay/same" };
      return sessionObj({ id: "cs_test_same00000001", mode: "payment", status: "open", url: "https://checkout.stripe.com/c/pay/same" });
    });
    const deps = { stripe: f.stripe, db: asClient(db), now: () => NOW };
    const urls = await Promise.all([createServiceCheckout(deps, input), createServiceCheckout(deps, input)]);
    expect(urls).toEqual(["https://checkout.stripe.com/c/pay/same", "https://checkout.stripe.com/c/pay/same"]);
    expect(f.mock.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(db.table("service_payments")[0].stripe_checkout_session_id).toBe("cs_test_same00000001");
  });

  it("clave de idempotencia por fila, sesión previa, ventana e idioma, y caducidad corta", async () => {
    const f = fakeStripe({ sessions: { cs_test_expired0001: { status: "expired", url: null } } });
    const first = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row()]);
    await createServiceCheckout({ stripe: f.stripe, db: asClient(first), now: () => NOW }, input);
    const [p1, o1] = f.mock.checkout.sessions.create.mock.calls[0] as unknown as [{ expires_at: number }, { idempotencyKey: string }];
    expect(o1.idempotencyKey).toBe(`ecc-svc-${SP}-first-${checkoutWindow(NOW).bucket}-en`);
    expect(p1.expires_at - NOW.getTime() / 1000).toBeGreaterThanOrEqual(35 * 60);
    expect(p1.expires_at - NOW.getTime() / 1000).toBeLessThanOrEqual(65 * 60);
    const again = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_expired0001" })]);
    await createServiceCheckout({ stripe: f.stripe, db: asClient(again), now: () => NOW }, input);
    const [, o2] = f.mock.checkout.sessions.create.mock.calls[1] as unknown as [unknown, { idempotencyKey: string }];
    expect(o2.idempotencyKey).toBe(`ecc-svc-${SP}-cs_test_expired0001-${checkoutWindow(NOW).bucket}-en`);
  });

  it("la fila cambia a no pendiente mientras se crea la sesión: se cierra la nueva y se responde «no pendiente»", async () => {
    const db = new FakeDb().seed("subscriptions", [linked()]).seed("service_payments", [row()]);
    const f = fakeStripe();
    f.mock.checkout.sessions.create.mockImplementationOnce(async () => {
      db.table("service_payments")[0].status = "paid";
      f.sessions.cs_test_late00000001 = { mode: "payment", status: "open", url: "https://checkout.stripe.com/c/pay/late" };
      return sessionObj({ id: "cs_test_late00000001", mode: "payment", status: "open" });
    });
    await expect(createServiceCheckout({ stripe: f.stripe, db: asClient(db), now: () => NOW }, input)).rejects.toMatchObject({ code: "not_pending" });
    expect(f.mock.checkout.sessions.expire).toHaveBeenCalledWith("cs_test_late00000001");
  });
});

describe("R7: el orden de BILLING_ENABLED y enforce_limits se avisa", () => {
  it("limitsMismatch: topes sin cobro es lo peligroso; cobro sin topes, un aviso; lo coherente o desconocido, nada", () => {
    expect(limitsMismatch(false, true)).toBe("enforce_without_billing");
    expect(limitsMismatch(true, false)).toBe("billing_without_enforce");
    expect(limitsMismatch(true, true)).toBeNull();
    expect(limitsMismatch(false, false)).toBeNull();
    expect(limitsMismatch(true, null)).toBeNull();
  });

  it("loadBillingHealth lo informa con lo que lee de billing_config y el estado del cobro; si no lee, no inventa", async () => {
    const mk = (cfg: Record<string, unknown>[]) => asClient(new FakeDb().seed("billing_config", cfg));
    expect(await loadBillingHealth(mk([{ id: true, enforce_limits: true }]), NOW, false)).toMatchObject({ billingOn: false, enforceLimits: true, limitsMismatch: "enforce_without_billing" });
    expect(await loadBillingHealth(mk([{ id: true, enforce_limits: false }]), NOW, true)).toMatchObject({ billingOn: true, enforceLimits: false, limitsMismatch: "billing_without_enforce" });
    expect(await loadBillingHealth(mk([{ id: true, enforce_limits: true }]), NOW, true)).toMatchObject({ limitsMismatch: null });
    const broken = new FakeDb();
    broken.failing.add("billing_config");
    expect(await loadBillingHealth(asClient(broken), NOW, true)).toMatchObject({ enforceLimits: null, limitsMismatch: null });
  });

  it("sin pasar el estado del cobro lo lee del entorno (BILLING_ENABLED y clave)", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    const db = asClient(new FakeDb().seed("billing_config", [{ id: true, enforce_limits: false }]));
    expect(await loadBillingHealth(db, NOW)).toMatchObject({ billingOn: true, limitsMismatch: "billing_without_enforce" });
  });
});
