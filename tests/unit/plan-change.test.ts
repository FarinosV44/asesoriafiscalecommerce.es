/**
 * Cambio de periodo de Control de mensual a anual (src/server/billing/plan-change.ts). Sin red. Lo que se exige: el importe con IVA se
 * calcula en el servidor y se enseña antes; confirmar usa la MISMA fecha de prorrateo; el importe del formulario solo se compara;
 * si el cobro falla no cambia nada; solo mensual → anual; nunca sobre una baja programada ni sobre un Price que no coincide.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPeriodChange, moneyOf, PeriodChangeError, previewPeriodChange } from "@/server/billing/plan-change";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, PRICE_MONTH, PRICE_YEAR, subscriptionObj } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-10T10:00:00Z");
const NOW_S = Math.floor(NOW.getTime() / 1000);
const YEAR_PRICE = { unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } };

beforeEach(() => {
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setup(subOver: Record<string, unknown> = {}, opts: Parameters<typeof fakeStripe>[0] = {}, itemOver: Record<string, unknown> = {}) {
  const sub = subscriptionObj({ id: "sub_1", customer: "cus_1", ...subOver });
  (sub.items.data[0] as unknown as Record<string, unknown>).id = "si_1";
  Object.assign(sub.items.data[0]!, itemOver);
  const f = fakeStripe({ subscriptions: { sub_1: sub }, price: YEAR_PRICE, ...opts });
  const db = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "control", status: "active", billing_interval: "month", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false }]);
  return { f, db, deps: { stripe: f.stripe, db: db as never, now: () => NOW } };
}
const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof PeriodChangeError) return e.code;
    throw e;
  }
  return "ok";
};

describe("moneyOf", () => {
  it("separa base, IVA y total de una factura (y el porcentaje efectivo)", () => {
    expect(moneyOf({ total: 28_000, total_excluding_tax: 23_141 })).toEqual({ baseCents: 23_141, taxCents: 4_859, totalCents: 28_000, taxPercent: 21 });
    expect(moneyOf({ total: 23_141, total_excluding_tax: 23_141 })).toMatchObject({ taxCents: 0, taxPercent: null });
  });
});

describe("previewPeriodChange", () => {
  it("calcula en el servidor lo que se cobra hoy (con IVA), el detalle y la próxima renovación anual, sin tocar nada", async () => {
    const { f, deps } = setup();
    const p = await previewPeriodChange(deps, U);
    expect(p.prorationDate).toBe(NOW_S);
    expect(p.dueNow).toEqual({ baseCents: 23_141, taxCents: 4_859, totalCents: 28_000, taxPercent: 21 });
    expect(p.confirmCents).toBe(28_000);
    expect(p.lines).toHaveLength(2);
    expect(p.then).toMatchObject({ baseCents: 29_000, taxPercent: 21, taxCents: 6_090, totalCents: 35_090 });
    expect(p.then.at.slice(0, 10)).toBe("2027-12-10");
    const [params] = f.mock.invoices.createPreview.mock.calls[0] as [Record<string, unknown>];
    expect(params).toMatchObject({ customer: "cus_1", subscription: "sub_1", subscription_details: { proration_behavior: "always_invoice", proration_date: NOW_S, items: [{ id: "si_1", price: PRICE_YEAR, quantity: 1 }] } });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("sin IVA calculado todavía, la renovación se enseña sin total (no se inventa un tipo)", async () => {
    const { deps } = setup({}, { preview: { total: 23_141, total_excluding_tax: 23_141 } });
    const p = await previewPeriodChange(deps, U);
    expect(p.then).toMatchObject({ baseCents: 29_000, taxCents: null, totalCents: null, taxPercent: null });
  });
  it("solo de mensual a anual: ya anual → same; con baja programada → cancelling; sin suscripción → not_subscribed", async () => {
    expect(await code(previewPeriodChange(setup({}, {}, { price: { id: PRICE_YEAR, metadata: { ecc_plan: "control" }, recurring: { interval: "year", interval_count: 1, usage_type: "licensed" } } }).deps, U))).toBe("same");
    expect(await code(previewPeriodChange(setup({ cancel_at_period_end: true, cancel_at: 1_800_000_000 }).deps, U))).toBe("cancelling");
    expect(await code(previewPeriodChange(setup({ status: "past_due" }).deps, U))).toBe("not_subscribed");
    const none = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "free", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: null }]);
    expect(await code(previewPeriodChange({ stripe: fakeStripe().stripe, db: none as never }, U))).toBe("not_subscribed");
  });
  it("no cambia una cuota de oferta ni una suscripción gobernada por un calendario o con varias líneas", async () => {
    expect(await code(previewPeriodChange(setup({ metadata: { ecc_offer_id: "off_1" } }).deps, U))).toBe("unavailable");
    expect(await code(previewPeriodChange(setup({ schedule: "sub_sched_1" }).deps, U))).toBe("unavailable");
  });
  it("mostrado = cobrado: un Price anual que no coincide con CONTROL_PRICE, o sin id en el entorno, no se ofrece", async () => {
    expect(await code(previewPeriodChange(setup({}, { price: { ...YEAR_PRICE, unit_amount: 19000 } }).deps, U))).toBe("price");
    vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", "");
    expect(await code(previewPeriodChange(setup().deps, U))).toBe("price");
  });
  it("si Stripe no puede calcular la vista previa, no se enseña un importe inventado", async () => {
    const { deps } = setup({}, { failPreview: new Error("boom") });
    expect(await code(previewPeriodChange(deps, U))).toBe("preview");
  });
  it("una fecha de prorrateo caducada (15 minutos) o futura se rechaza", async () => {
    const { deps } = setup();
    expect(await code(previewPeriodChange(deps, U, NOW_S - 16 * 60))).toBe("expired");
    expect(await code(previewPeriodChange(deps, U, NOW_S + 3600))).toBe("expired");
    expect(await code(previewPeriodChange(deps, U, NOW_S - 60))).toBe("ok");
  });
});

describe("applyPeriodChange", () => {
  it("aplica el cambio con la MISMA fecha de prorrateo que se enseñó, sin reintentar el cobro si falla y con clave de idempotencia", async () => {
    const { f, db, deps } = setup();
    await applyPeriodChange(deps, { userId: U, prorationDate: NOW_S - 120, expectedCents: 28_000 });
    const [id, params, o] = f.mock.subscriptions.update.mock.calls[0] as [string, Record<string, unknown>, { idempotencyKey: string }];
    expect(id).toBe("sub_1");
    expect(params).toEqual({ items: [{ id: "si_1", price: PRICE_YEAR, quantity: 1 }], proration_behavior: "always_invoice", proration_date: NOW_S - 120, payment_behavior: "error_if_incomplete" });
    expect(o.idempotencyKey).toBe(`ecc-period-sub_1-${PRICE_YEAR}-${NOW_S - 120}`);
    expect(db.table("subscription_events")).toEqual([expect.objectContaining({ user_id: U, kind: "interval_changed", billing_interval: "year", meta: { from: "month", to: "year", charged_cents: 28_000 } })]);
    expect(db.table("subscriptions")[0]).toMatchObject({ billing_interval: "year" });
  });
  it("el importe del formulario nunca se cobra: si el servidor calcula otro, no se hace nada", async () => {
    const { f, deps } = setup();
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 1 }))).toBe("amount_changed");
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 29_000 }))).toBe("amount_changed");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("un cobro rechazado deja el plan como estaba y se dice (payment_failed)", async () => {
    const decline = Object.assign(new Error("Your card was declined."), { type: "StripeCardError", code: "card_declined" });
    const { f, db, deps } = setup({}, { failUpdate: decline });
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 28_000 }))).toBe("payment_failed");
    expect(db.table("subscription_events")).toHaveLength(0);
    expect(db.table("subscriptions")[0]).toMatchObject({ billing_interval: "month" });
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
  it("otro fallo de Stripe es «unavailable» y no se anota nada", async () => {
    const { db, deps } = setup({}, { failUpdate: Object.assign(new Error("down"), { code: "api_connection_error" }) });
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 28_000 }))).toBe("unavailable");
    expect(db.table("subscription_events")).toHaveLength(0);
  });
  it("si el cambio ya está hecho en Stripe pero no se puede reflejar aquí, se avisa (sync_failed) y queda anotado", async () => {
    const { db, deps } = setup();
    db.failingWrites.add("subscriptions");
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 28_000 }))).toBe("sync_failed");
    expect(db.table("subscription_events")).toHaveLength(1);
  });
  it("repetir la confirmación (doble clic) no cobra dos veces: misma clave, misma respuesta", async () => {
    const { f, deps } = setup();
    await applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 28_000 });
    // Tras el primer cambio la suscripción ya es anual: la segunda confirmación no encuentra nada que cambiar.
    expect(await code(applyPeriodChange(deps, { userId: U, prorationDate: NOW_S, expectedCents: 28_000 }))).toBe("same");
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
});
