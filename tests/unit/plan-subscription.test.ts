/**
 * Baja y reactivación de Control (src/server/billing/subscription.ts) y validación de los motivos (src/content/cancel-reasons.ts).
 * Sin red: Stripe y la base de datos son dobles. Lo que se exige: motivo obligatorio de una lista cerrada, baja SIEMPRE al final del
 * periodo, idempotencia (doble envío, baja tras reactivar), solo la suscripción de plan de la propia persona (nunca una cuota de oferta
 * ni la de otro cliente) y que el motivo quede guardado para el admin.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alternativesFor, CANCEL_COMMENT_MAX, CANCEL_REASONS, parseCancelInput, STRIPE_FEEDBACK } from "@/content/cancel-reasons";
import { cancelAtPeriodEnd, FREE_VIEW, loadPlanView, reactivate, SubscriptionError } from "@/server/billing/subscription";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, subscriptionObj } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const PERIOD_END = 1_800_000_000;
const NOW = new Date("2026-12-10T10:00:00Z");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

function setup(subOver: Record<string, unknown> = {}, priceOver: Record<string, unknown> = {}, row: Record<string, unknown> = {}) {
  const sub = subscriptionObj({ id: "sub_1", customer: "cus_1", ...subOver }, priceOver);
  const f = fakeStripe({ subscriptions: { sub_1: sub } });
  const db = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", cancel_at_period_end: false, ...row }]);
  return { f, db, deps: { stripe: f.stripe, db: db as never, now: () => NOW } };
}
const events = (db: FakeDb) => db.table("subscription_events");
/** Marca de Stripe de una baja pedida en la app (R1): sin ella, reactivar no deshace nada. */
const APP_MARK = { ecc_cancel: "app", ecc_prior_cancel_at: "" };
const rowOf = (db: FakeDb) => db.table("subscriptions")[0]!;

describe("parseCancelInput: motivo obligatorio, comentario opcional", () => {
  it("sin motivo, con un motivo fuera de la lista o con un valor que no es texto no es válido", () => {
    expect(parseCancelInput({ reason: undefined })).toBeNull();
    expect(parseCancelInput({ reason: "" })).toBeNull();
    expect(parseCancelInput({ reason: "no_me_gusta" })).toBeNull();
    expect(parseCancelInput({ reason: null, comment: "x" })).toBeNull();
    expect(parseCancelInput({ reason: ["other"] })).toBeNull();
  });
  it("acepta cada motivo de la lista y el comentario es opcional (null si va vacío)", () => {
    for (const reason of CANCEL_REASONS) expect(parseCancelInput({ reason })).toEqual({ reason, comment: null });
    expect(parseCancelInput({ reason: "other", comment: "   " })).toEqual({ reason: "other", comment: null });
    expect(parseCancelInput({ reason: "other", comment: "  Cierro la tienda  " })).toEqual({ reason: "other", comment: "Cierro la tienda" });
  });
  it("recorta el comentario al tope y quita caracteres de control", () => {
    const long = parseCancelInput({ reason: "other", comment: "a".repeat(CANCEL_COMMENT_MAX + 50) });
    expect(long?.comment).toHaveLength(CANCEL_COMMENT_MAX);
    expect(parseCancelInput({ reason: "other", comment: "hola\u0000\u0007 mundo\nlínea" })?.comment).toBe("hola mundo\nlínea");
  });
  it("cada motivo tiene su retroalimentación de Stripe y las alternativas encajan: Gratis para precio, poco uso y pausa; ayuda para fallos y carencias", () => {
    for (const r of CANCEL_REASONS) expect(STRIPE_FEEDBACK[r]).toBeTruthy();
    expect(alternativesFor("too_expensive")).toEqual(["free"]);
    expect(alternativesFor("low_volume")).toEqual(["free"]);
    expect(alternativesFor("temporary")).toEqual(["free"]);
    expect(alternativesFor("technical")).toEqual(["help"]);
    expect(alternativesFor("missing_feature")).toEqual(["help"]);
    expect(alternativesFor("other_solution")).toEqual(["help"]);
    expect(alternativesFor("other")).toEqual([]);
    expect(alternativesFor(null)).toEqual([]);
  });
});

describe("cancelAtPeriodEnd", () => {
  it("cancela SIEMPRE al final del periodo (nunca de golpe), con el motivo en Stripe y guardado para el admin", async () => {
    const { f, db, deps } = setup();
    const r = await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: "Vendo poco" });
    expect(r).toEqual({ periodEnd: new Date(PERIOD_END * 1000).toISOString(), alreadyCancelling: false });
    const [id, params] = f.mock.subscriptions.update.mock.calls[0] as [string, Record<string, unknown>];
    expect(id).toBe("sub_1");
    // A Stripe solo va el código del motivo; el comentario libre (puede llevar datos personales) se queda en nuestra tabla.
    expect(params).toEqual({ cancel_at_period_end: true, metadata: APP_MARK, cancellation_details: { feedback: "too_expensive" } });
    expect(params).not.toHaveProperty("cancel_at");
    expect(f.mock.subscriptions.update.mock.calls).toHaveLength(1);
    expect(events(db)).toHaveLength(1);
    expect(events(db)[0]).toMatchObject({ user_id: U, kind: "cancel_requested", stripe_subscription_id: "sub_1", plan: "control", billing_interval: "month", reason: "too_expensive", comment: "Vendo poco", period_end: new Date(PERIOD_END * 1000).toISOString() });
    // La fila local refleja la baja programada (el mismo código que el webhook) y el plan sigue siendo Control hasta el fin del periodo.
    expect(rowOf(db)).toMatchObject({ cancel_at_period_end: true, plan: "control", status: "active" });
  });
  it("sin comentario no manda comentario a Stripe", async () => {
    const { f, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "technical", comment: null });
    expect(f.mock.subscriptions.update.mock.calls.at(-1)![1]).toEqual({ cancel_at_period_end: true, metadata: APP_MARK, cancellation_details: { feedback: "low_quality" } });
  });
  it("idempotente: repetir la baja no llama otra vez a Stripe ni duplica la fila; solo se queda el último motivo", async () => {
    const { f, db, deps } = setup();
    await cancelAtPeriodEnd(deps, U, { reason: "too_expensive", comment: null });
    const again = await cancelAtPeriodEnd(deps, U, { reason: "other", comment: "otro" });
    expect(again.alreadyCancelling).toBe(true);
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
    expect(events(db)).toHaveLength(1);
    expect(events(db)[0]).toMatchObject({ reason: "other", comment: "otro" });
  });
  it("la clave de idempotencia lleva suscripción, fin de periodo y el nonce del formulario: dos envíos simultáneos del mismo formulario comparten clave", async () => {
    const { f, deps } = setup();
    const nonce = "c".repeat(32);
    await Promise.all([cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, nonce), cancelAtPeriodEnd(deps, U, { reason: "other", comment: null }, nonce)]);
    const keys = f.mock.subscriptions.update.mock.calls.map((c) => (c[2] as { idempotencyKey: string }).idempotencyKey);
    expect(new Set(keys)).toEqual(new Set([`ecc-cancel-sub_1-${PERIOD_END}-${nonce}`]));
  });
  it("baja, reactivación y baja otra vez en el mismo periodo: la segunda baja SÍ se aplica en Stripe (no recibe la respuesta cacheada de la primera)", async () => {
    const { f, db, deps } = setup();
    const [a, b, c] = ["a", "b", "c"].map((x) => x.repeat(32));
    await cancelAtPeriodEnd(deps, U, { reason: "temporary", comment: null }, a);
    await reactivate(deps, U, b);
    expect(f.subscriptions.sub_1!.cancel_at_period_end).toBe(false);
    await cancelAtPeriodEnd(deps, U, { reason: "other_solution", comment: null }, c);
    expect(f.subscriptions.sub_1!.cancel_at_period_end).toBe(true);
    const keys = f.mock.subscriptions.update.mock.calls.map((c) => (c[2] as { idempotencyKey: string }).idempotencyKey);
    expect(keys).toEqual([`ecc-cancel-sub_1-${PERIOD_END}-${a}`, `ecc-reactivate-sub_1-${PERIOD_END}-${b}`, `ecc-cancel-sub_1-${PERIOD_END}-${c}`]);
    // Una sola fila de baja (el último motivo) y una de reactivación.
    expect(events(db).filter((e) => e.kind === "cancel_requested")).toHaveLength(1);
    expect(events(db).find((e) => e.kind === "cancel_requested")).toMatchObject({ reason: "other_solution" });
    expect(events(db).filter((e) => e.kind === "reactivated")).toHaveLength(1);
  });
  it("sin suscripción, o con una ya terminada, no hay nada que dar de baja", async () => {
    const none = new FakeDb().seed("subscriptions", [{ user_id: U, plan: "free", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: null }]);
    await expect(cancelAtPeriodEnd({ stripe: fakeStripe().stripe, db: none as never }, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "not_subscribed" });
    const { deps } = setup({ status: "canceled" });
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "not_subscribed" });
  });
  it("NUNCA toca una cuota de oferta (ecc_offer_id) ni una suscripción que no es de un plan nuestro, aunque la fila apunte a ella", async () => {
    const offer = setup({ metadata: { ecc_offer_id: "off_1" } });
    await expect(cancelAtPeriodEnd(offer.deps, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "not_cancellable" });
    expect(offer.f.mock.subscriptions.update).not.toHaveBeenCalled();
    expect(events(offer.db)).toHaveLength(0);
    const noPlan = setup({}, { metadata: {}, id: "price_unknown_0001" });
    await expect(cancelAtPeriodEnd(noPlan.deps, U, { reason: "other", comment: null })).rejects.toMatchObject({ code: "not_cancellable" });
    expect(noPlan.f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("no cancela la suscripción de otro cliente de Stripe (la fila y Stripe no coinciden)", async () => {
    const { f, deps } = setup({ customer: "cus_OTHER" });
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).rejects.toBeInstanceOf(SubscriptionError);
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
  it("si Stripe falla no se guarda ningún motivo ni se toca la fila", async () => {
    const { f, db, deps } = setup();
    const down = Object.assign(new Error("stripe down"), { code: "api_connection_error" });
    const failing = fakeStripe({ subscriptions: f.subscriptions, failUpdate: down });
    await expect(cancelAtPeriodEnd({ ...deps, stripe: failing.stripe }, U, { reason: "other", comment: null })).rejects.toThrow("stripe down");
    expect(events(db)).toHaveLength(0);
    expect(rowOf(db).cancel_at_period_end).toBe(false);
  });
  it("si falla guardar el motivo la baja ya está hecha en Stripe: no lanza (se registra el error)", async () => {
    const { f, db, deps } = setup();
    db.failingWrites.add("subscription_events");
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).resolves.toMatchObject({ alreadyCancelling: false });
    expect(f.subscriptions.sub_1!.cancel_at_period_end).toBe(true);
  });
  it("un fallo de lectura de la fila se propaga (no se supone «sin suscripción»)", async () => {
    const { db, deps } = setup();
    db.failing.add("subscriptions");
    await expect(cancelAtPeriodEnd(deps, U, { reason: "other", comment: null })).rejects.toThrow(/subscriptions lookup/);
  });
});

describe("reactivate", () => {
  it("deshace la baja programada y lo anota; sin baja programada no hace nada", async () => {
    const { f, db, deps } = setup({ cancel_at_period_end: true, cancel_at: PERIOD_END, metadata: APP_MARK }, {}, { cancel_at_period_end: true });
    db.seed("subscription_events", [{ id: 99, user_id: U, kind: "cancel_requested", stripe_subscription_id: "sub_1", period_end: new Date(PERIOD_END * 1000).toISOString(), reason: "other" }]);
    expect(await reactivate(deps, U)).toEqual({ reactivated: true });
    // Se quita la baja y la marca en la MISMA actualización.
    expect(f.mock.subscriptions.update.mock.calls.at(-1)![1]).toEqual({ cancel_at_period_end: false, metadata: { ecc_cancel: "", ecc_prior_cancel_at: "" } });
    expect(rowOf(db).cancel_at_period_end).toBe(false);
    expect(events(db).map((e) => e.kind)).toEqual(["cancel_requested", "reactivated"]);
    expect(await reactivate(deps, U)).toEqual({ reactivated: false });
    expect(f.mock.subscriptions.update).toHaveBeenCalledTimes(1);
  });
  it("no promete una reactivación si el equipo dejó un fin programado (cancel_at) fuera de la aplicación", async () => {
    const { deps } = setup({ cancel_at_period_end: false, cancel_at: PERIOD_END, metadata: APP_MARK });
    // isCancelling es cierto por cancel_at; tras poner cancel_at_period_end=false, cancel_at sigue fijado: el doble no lo borra,
    // como Stripe cuando el fin no es de periodo. Se simula dejando el valor.
    const f = fakeStripe({ subscriptions: { sub_1: subscriptionObj({ cancel_at_period_end: false, cancel_at: PERIOD_END, metadata: APP_MARK }) } });
    const real = f.mock.subscriptions.update.getMockImplementation()!;
    f.mock.subscriptions.update.mockImplementation(async (id: string, p: Record<string, unknown>, o?: { idempotencyKey?: string }) => {
      const s = await real(id, p, o);
      (s as unknown as Record<string, unknown>).cancel_at = PERIOD_END;
      return s;
    });
    await expect(reactivate({ ...deps, stripe: f.stripe }, U)).rejects.toMatchObject({ code: "unavailable" });
  });
  it("tampoco reactiva una cuota de oferta", async () => {
    const { f, deps } = setup({ cancel_at_period_end: true, metadata: { ecc_offer_id: "off_1" } });
    await expect(reactivate(deps, U)).rejects.toMatchObject({ code: "not_cancellable" });
    expect(f.mock.subscriptions.update).not.toHaveBeenCalled();
  });
});

describe("loadPlanView", () => {
  const view = (rows: Record<string, unknown>[] | null, error: string | null = null) =>
    loadPlanView(
      { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: rows?.[0] ?? null, error: error ? { message: error } : null }) }) }) }) } as never,
      U,
    );
  it("sin fila, Gratis", async () => {
    expect(await view([])).toEqual(FREE_VIEW);
  });
  it("Control al corriente: plan, periodo y fecha de renovación; con baja programada lo dice", async () => {
    const row = { plan: "control", status: "active", billing_interval: "year", current_period_end: "2027-12-01T00:00:00Z", cancel_at_period_end: false, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" };
    expect(await view([row])).toMatchObject({ plan: "control", interval: "year", live: true, cancelAtPeriodEnd: false, periodEnd: "2027-12-01T00:00:00Z", hasCustomer: true });
    expect(await view([{ ...row, cancel_at_period_end: true }])).toMatchObject({ plan: "control", cancelAtPeriodEnd: true, live: true });
  });
  it("impagada: sigue viva (se puede dar de baja) pero ya no da el plan de pago", async () => {
    const row = { plan: "control", status: "past_due", billing_interval: "month", current_period_end: "2026-12-01T00:00:00Z", cancel_at_period_end: false, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1" };
    expect(await view([row])).toMatchObject({ plan: "free", live: true, status: "past_due" });
  });
  it("terminada: Gratis, sin suscripción viva, con cliente (el portal sigue sirviendo para las facturas)", async () => {
    const row = { plan: "free", status: "canceled", billing_interval: null, current_period_end: null, cancel_at_period_end: false, stripe_customer_id: "cus_1", stripe_subscription_id: null };
    expect(await view([row])).toMatchObject({ plan: "free", live: false, hasCustomer: true, periodEnd: null });
  });
  it("un fallo de lectura se propaga (no se dice «Gratis» sin saberlo)", async () => {
    await expect(view(null, "boom")).rejects.toThrow(/subscriptions lookup/);
  });
});
