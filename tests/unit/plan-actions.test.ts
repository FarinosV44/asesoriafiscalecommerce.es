/**
 * Acciones de servidor de PLANUI (src/server/billing/actions.ts): baja, reactivación y cambio de periodo. Sin red: la sesión, Stripe y
 * la base de datos son dobles; redirect() lanza como en Next. Lo que se exige: sin motivo no se llama a Stripe, la baja y la
 * reactivación NO dependen de la puerta de lanzamiento, el cambio de periodo sí, y cada error vuelve a la pantalla con su código.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, PRICE_MONTH, PRICE_YEAR, subscriptionObj } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const h = vi.hoisted(() => ({ session: vi.fn(), deps: null as null | { stripe: unknown; db: unknown }, built: true }));
// FEATURE_BUILT como un Proxy que lee `h.built` en cada acceso: una prueba puede cerrar la puerta de lanzamiento sin recargar módulos.
// Con `h.built = false` simula una función de Control sin construir (control.import), aunque en el código real ya estén todas.
vi.mock("@/content/feature-build", async (orig) => {
  const real = (await orig()) as { FEATURE_BUILT: Record<string, boolean> };
  return { ...real, FEATURE_BUILT: new Proxy(real.FEATURE_BUILT, { get: (t, k) => (h.built ? true : k === "control.import" ? false : t[k as string]) }) };
});
vi.mock("@/server/session", () => ({ requireSessionUser: h.session }));
vi.mock("@/server/billing/deps", () => ({ billingDeps: () => h.deps }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
async function dest(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    const to = (e as { to?: string }).to;
    if (to) return to;
    throw e;
  }
  throw new Error("la acción no redirigió");
}

let clockStep = 0;
let f: ReturnType<typeof fakeStripe>;
let db: FakeDb;

function seed(subOver: Record<string, unknown> = {}, opts: Parameters<typeof fakeStripe>[0] = {}) {
  const sub = subscriptionObj({ id: "sub_1", customer: "cus_1", ...subOver });
  (sub.items.data[0] as unknown as Record<string, unknown>).id = "si_1";
  f = fakeStripe({ subscriptions: { sub_1: sub }, ...opts });
  db = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "control", status: "active", billing_interval: "month", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false }]);
  h.deps = { stripe: f.stripe, db };
}

beforeEach(() => {
  h.built = true;
  vi.stubEnv("BILLING_ENABLED", "true");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 5) + ++clockStep * 11 * 60_000));
  h.session.mockReset();
  h.session.mockResolvedValue({ supabase: {}, user: { id: U, email: "a@example.test" }, amr: [], sessionId: null });
  seed();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const actions = () => import("@/server/billing/actions");
beforeAll(async () => {
  await actions();
}, 60_000);

describe("cancelSubscription", () => {
  it("exige sesión (la política de sesión corta antes de llegar a Stripe)", async () => {
    h.session.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { to: "/acceso/?next=%2Fapp%2Fplan%2F" }));
    const { cancelSubscription } = await actions();
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/acceso/?next=%2Fapp%2Fplan%2F");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("sin motivo, o con uno fuera de la lista, vuelve con ?error=reason y no llama a Stripe", async () => {
    const { cancelSubscription } = await actions();
    expect(await dest(() => cancelSubscription(form({})))).toBe("/app/plan/?error=reason");
    expect(await dest(() => cancelSubscription(form({ reason: "" })))).toBe("/app/plan/?error=reason");
    expect(await dest(() => cancelSubscription(form({ reason: "me_aburro", comment: "x" })))).toBe("/app/plan/?error=reason");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    expect(f.mock.subscriptions.retrieve).not.toHaveBeenCalled();
  });
  it("con motivo cancela al final del periodo, guarda motivo y comentario y vuelve con ?r=cancelled", async () => {
    const { cancelSubscription } = await actions();
    expect(await dest(() => cancelSubscription(form({ reason: "missing_feature", comment: "Falta Intrastat" })))).toBe("/app/plan/?r=cancelled");
    expect(f.mock.subscriptions.update.mock.calls[0]![1]).toMatchObject({ cancel_at_period_end: true, cancellation_details: { feedback: "missing_features" } });
    // El texto libre no sale hacia Stripe (queda en nuestra tabla).
    expect(JSON.stringify(f.mock.subscriptions.update.mock.calls)).not.toContain("Intrastat");
    expect(db.table("subscription_events")).toEqual([expect.objectContaining({ user_id: U, kind: "cancel_requested", reason: "missing_feature", comment: "Falta Intrastat" })]);
  });
  it("no depende de la puerta de lanzamiento: con el cobro cerrado quien tiene una suscripción viva puede darse de baja", async () => {
    h.built = false; // alguna función de Control sin construir → billingEnabled() = false
    const { cancelSubscription } = await actions();
    const { billingEnabled } = await import("@/server/billing/stripe");
    expect(billingEnabled()).toBe(false);
    expect(await dest(() => cancelSubscription(form({ reason: "temporary" })))).toBe("/app/plan/?r=cancelled");
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
  it("repetirla (doble envío) no vuelve a llamar a Stripe y sigue llevando a ?r=cancelled", async () => {
    const { cancelSubscription } = await actions();
    await dest(() => cancelSubscription(form({ reason: "other" })));
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?r=cancelled");
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
  it("sin Stripe configurado → ?error=unavailable; sin suscripción → ?error=not_subscribed; oferta → ?error=not_cancellable", async () => {
    const { cancelSubscription } = await actions();
    h.deps = null;
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?error=unavailable");
    seed({ metadata: { ecc_offer_id: "off_1" } });
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?error=not_cancellable");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    db.table("subscriptions")[0]!.stripe_subscription_id = null;
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?error=not_subscribed");
  });
  it("un fallo de Stripe vuelve con ?error=cancel y no guarda nada", async () => {
    seed({}, { failUpdate: Object.assign(new Error("down"), { code: "api_connection_error" }) });
    const { cancelSubscription } = await actions();
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?error=cancel");
    expect(db.table("subscription_events")).toHaveLength(0);
  });
  it("tiene tope por usuario (6 en 10 minutos): al pasarlo, ?error=rate sin llegar a Stripe", async () => {
    const { cancelSubscription } = await actions();
    const { BILLING_LIMITS } = await import("@/server/billing/rate-limits");
    for (let i = 0; i < BILLING_LIMITS.cancel; i++) expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?r=cancelled");
    expect(await dest(() => cancelSubscription(form({ reason: "other" })))).toBe("/app/plan/?error=rate");
  });
});

describe("reactivateSubscription", () => {
  it("deshace la baja programada y vuelve con ?r=reactivated; sin baja es un no-op con el mismo destino", async () => {
    seed({ cancel_at_period_end: true, cancel_at: 1_800_000_000, metadata: { ecc_cancel: "app", ecc_prior_cancel_at: "" } });
    const { reactivateSubscription } = await actions();
    expect(await dest(() => reactivateSubscription())).toBe("/app/plan/?r=reactivated");
    expect(f.mock.subscriptions.update.mock.calls[0]![1]).toEqual({ cancel_at_period_end: false, metadata: { ecc_cancel: "", ecc_prior_cancel_at: "" } });
    expect(await dest(() => reactivateSubscription())).toBe("/app/plan/?r=reactivated");
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
  it("una baja programada por el equipo no se deshace desde la app: ?error=staff_scheduled y Stripe intacto", async () => {
    seed({ cancel_at_period_end: true, cancel_at: 1_800_000_000 });
    const { reactivateSubscription } = await actions();
    expect(await dest(() => reactivateSubscription())).toBe("/app/plan/?error=staff_scheduled");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("el nonce del formulario (hexadecimal acotado) entra en la clave de idempotencia; uno inválido se ignora", async () => {
    const { cancelSubscription } = await actions();
    const nonce = "d".repeat(32);
    await dest(() => cancelSubscription(form({ reason: "other", nonce })));
    expect((f.mock.subscriptions.update.mock.calls[0]![2] as { idempotencyKey: string }).idempotencyKey).toBe(`ecc-cancel-sub_1-1800000000-${nonce}`);
    seed({});
    await dest(() => cancelSubscription(form({ reason: "other", nonce: "../../etc/passwd" })));
    expect((f.mock.subscriptions.update.mock.calls[0]![2] as { idempotencyKey: string }).idempotencyKey).toBe("ecc-cancel-sub_1-1800000000-0");
  });
  it("sin Stripe → ?error=unavailable; una cuota de oferta → ?error=not_cancellable", async () => {
    const { reactivateSubscription } = await actions();
    seed({ cancel_at_period_end: true, metadata: { ecc_offer_id: "off_1" } });
    expect(await dest(() => reactivateSubscription())).toBe("/app/plan/?error=not_cancellable");
    h.deps = null;
    expect(await dest(() => reactivateSubscription())).toBe("/app/plan/?error=unavailable");
  });
});

describe("confirmPeriodChange", () => {
  const NOW_S = () => Math.floor(Date.now() / 1000);
  const yearly = { price: { unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } } };
  it("con el cobro cerrado, o con datos manipulados, vuelve al plan sin llamar a Stripe", async () => {
    const { confirmPeriodChange } = await actions();
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: "abc", expectedCents: "28000" })))).toBe("/app/plan/");
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S()), expectedCents: "-5" })))).toBe("/app/plan/");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
    h.built = false;
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S()), expectedCents: "28000" })))).toBe("/app/plan/");
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("confirma el cambio a anual con la fecha y el importe que se vieron, y vuelve con ?r=changed", async () => {
    seed({}, yearly);
    const { confirmPeriodChange } = await actions();
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S() - 60), expectedCents: "28000" })))).toBe("/app/plan/?r=changed");
    expect(f.mock.subscriptions.update.mock.calls[0]![1]).toMatchObject({ proration_behavior: "always_invoice", payment_behavior: "error_if_incomplete" });
  });
  it("importe distinto, fecha caducada o pago rechazado vuelven a la confirmación con su código; el resto, al plan", async () => {
    seed({}, yearly);
    const { confirmPeriodChange } = await actions();
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S()), expectedCents: "100" })))).toBe("/app/plan/cambiar/?error=amount_changed");
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S() - 3600), expectedCents: "28000" })))).toBe("/app/plan/cambiar/?error=expired");
    seed({}, { ...yearly, failUpdate: Object.assign(new Error("declined"), { type: "StripeCardError", code: "card_declined" }) });
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S()), expectedCents: "28000" })))).toBe("/app/plan/cambiar/?error=payment_failed");
    seed({ cancel_at_period_end: true, cancel_at: 1_800_000_000 }, yearly);
    expect(await dest(() => confirmPeriodChange(form({ prorationDate: String(NOW_S()), expectedCents: "28000" })))).toBe("/app/plan/?error=change-cancelling");
  });
});
