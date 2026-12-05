/**
 * Conciliación periódica con Stripe (src/server/billing/reconcile.ts) y su ruta de cron (POST /api/stripe/reconcile/):
 * autenticación por secreto en tiempo constante, desajustes detectados y reparados, y el informe. Dobles de Stripe y base de datos.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cronAuthorised, diffState, loadBillingHealth, ReconcileBusyError, reconcileSubscriptions, type LocalRow } from "@/server/billing/reconcile";
import { expectedState } from "@/server/billing/sync";
import { claimStripeEventHandler, FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, subscriptionObj } from "./helpers/fake-stripe";

const holder = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => holder.db }));

const U = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-04T10:00:00.000Z");
const SECRET = "cron-secret-with-more-than-24-characters";
const client = (db: FakeDb) => db as unknown as SupabaseClient;
const PERIOD_END = new Date(1_800_000_000 * 1000).toISOString();

const local = (over: Partial<LocalRow> = {}): LocalRow => ({
  user_id: U, plan: "control", status: "active", stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", current_period_end: PERIOD_END, cancel_at_period_end: false, billing_interval: "month", ...over,
});

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("cronAuthorised", () => {
  it("solo pasa con el secreto exacto (Bearer), de 24 caracteres o más", () => {
    expect(cronAuthorised(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(cronAuthorised(`bearer ${SECRET}`, SECRET)).toBe(true);
    expect(cronAuthorised(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(cronAuthorised(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe(false);
    expect(cronAuthorised(null, SECRET)).toBe(false);
    expect(cronAuthorised("", SECRET)).toBe(false);
  });
  it("sin secreto configurado, o demasiado corto, nadie pasa (ni con cabecera vacía)", () => {
    expect(cronAuthorised("", undefined)).toBe(false);
    expect(cronAuthorised("Bearer ", "")).toBe(false);
    expect(cronAuthorised("Bearer corto", "corto")).toBe(false);
  });
});

describe("diffState", () => {
  it("sin diferencias: vacío; con ellas, cada campo", () => {
    const exp = expectedState(subscriptionObj());
    expect(diffState(local(), exp)).toEqual([]);
    const fields = diffState(local({ plan: "free", status: "past_due", cancel_at_period_end: true, stripe_subscription_id: null, billing_interval: "year" }), exp).map((d) => d.field);
    expect(fields.sort()).toEqual(["billing_interval", "cancel_at_period_end", "plan", "status", "subscription_id"]);
  });
  it("un Price no reconocido no compara el plan", () => {
    const exp = expectedState(subscriptionObj({}, { id: "price_x", metadata: {} }));
    expect(exp.plan).toBeNull();
    expect(diffState(local({ plan: "empresa" }), exp).find((d) => d.field === "plan")).toBeUndefined();
  });
});

describe("reconcileSubscriptions", () => {
  const setup = (rows: Record<string, unknown>[], subs: Record<string, ReturnType<typeof subscriptionObj>> = {}) => {
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW)).seed("subscriptions", rows);
    const f = fakeStripe({ subscriptions: subs });
    return { db, f, deps: { stripe: f.stripe, db: client(db), now: () => NOW } };
  };
  const row = (over: Record<string, unknown> = {}) => ({ ...local(), ...over });

  it("todo al día: ok, sin desajustes, y marca la fila como comprobada", async () => {
    const { db, deps } = setup([row()], { sub_1: subscriptionObj() });
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r).toMatchObject({ status: "ok", checked: 1, discrepancies: 0, repaired: 0, errors: 0 });
    expect(db.table("subscriptions")[0].reconciled_at).toBe(NOW.toISOString());
    expect(db.table("billing_reconciliation_runs")[0]).toMatchObject({ status: "ok", checked: 1, trigger: "cron" });
  });

  it("con repair corrige el estado local con el de Stripe y deja el desajuste como reparado", async () => {
    const { db, deps } = setup([row({ plan: "free", status: "active" })], { sub_1: subscriptionObj({ status: "past_due" }) });
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r).toMatchObject({ status: "ok", discrepancies: 1, repaired: 1 });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "past_due" });
    expect(db.table("billing_discrepancies")[0]).toMatchObject({ kind: "state_mismatch", status: "repaired", stripe_customer_id: "cus_1" });
  });

  it("sin repair solo informa: no toca la suscripción y deja el desajuste abierto", async () => {
    const { db, deps } = setup([row({ status: "active" })], { sub_1: subscriptionObj({ status: "canceled" }) });
    const r = await reconcileSubscriptions(deps, { trigger: "admin", repair: false, adminId: U });
    expect(r).toMatchObject({ status: "discrepancies", discrepancies: 1, repaired: 0 });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active", stripe_subscription_id: "sub_1" });
    expect(db.table("billing_discrepancies")[0]).toMatchObject({ status: "open" });
    expect(db.table("billing_reconciliation_runs")[0]).toMatchObject({ trigger: "admin", repair: false, admin_id: U });
  });

  it("si no se pueden leer los desajustes abiertos, la ejecución termina en error en vez de darlo por bueno", async () => {
    const { db, deps } = setup([row()], { sub_1: subscriptionObj() });
    db.failing.add("billing_discrepancies");
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true, retryEvents: false });
    expect(r.status).toBe("error");
    expect(db.table("billing_reconciliation_runs")[0]).toMatchObject({ status: "error" });
    expect(String(db.table("billing_reconciliation_runs")[0].error)).toMatch(/billing_discrepancies/);
  });

  it("suscripción local que Stripe ya no tiene (orphan_local): la cierra como Gratis", async () => {
    const { db, deps } = setup([row()], {});
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r).toMatchObject({ discrepancies: 1, repaired: 1 });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "free", status: "canceled", stripe_subscription_id: null, billing_interval: null });
    expect(db.table("billing_discrepancies")[0].kind).toBe("orphan_local");
  });

  it("Stripe tiene una suscripción viva que aquí no consta (missing_local): la da de alta", async () => {
    const { db, deps, f } = setup([row({ plan: "free", stripe_subscription_id: null, current_period_end: null, billing_interval: null })], { sub_1: subscriptionObj() });
    f.mock.subscriptions.list.mockResolvedValueOnce({ data: [subscriptionObj()] });
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r).toMatchObject({ discrepancies: 1, repaired: 1 });
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", stripe_subscription_id: "sub_1" });
    expect(db.table("billing_discrepancies")[0].kind).toBe("missing_local");
  });

  it("un Price desconocido se informa pero nunca se repara ni degrada el plan", async () => {
    const { db, deps } = setup([row()], { sub_1: subscriptionObj({}, { id: "price_unknown", metadata: {} }) });
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r).toMatchObject({ status: "discrepancies", discrepancies: 1, repaired: 0 });
    expect(db.table("subscriptions")[0].plan).toBe("control");
    expect(JSON.stringify(db.table("billing_discrepancies")[0].detail)).toContain("unrecognized_price");
  });

  it("un desajuste que sigue abierto no se duplica, y uno que ya no aparece se da por resuelto", async () => {
    const { db, deps } = setup([row({ status: "active" })], { sub_1: subscriptionObj({ status: "canceled" }) });
    await reconcileSubscriptions(deps, { trigger: "cron", repair: false });
    // El runs queda terminado (status distinto de running), así que la siguiente ejecución puede empezar.
    await reconcileSubscriptions(deps, { trigger: "cron", repair: false });
    expect(db.table("billing_discrepancies")).toHaveLength(1);
    // Llega el webhook y corrige: la siguiente conciliación lo resuelve.
    Object.assign(db.table("subscriptions")[0], { status: "canceled", plan: "free", stripe_subscription_id: null, current_period_end: null, cancel_at_period_end: false, billing_interval: null });
    deps.stripe = fakeStripe({ subscriptions: { sub_1: subscriptionObj({ status: "canceled" }) } }).stripe;
    await reconcileSubscriptions(deps, { trigger: "cron", repair: false });
    expect(db.table("billing_discrepancies")[0].status).toBe("repaired");
  });

  it("si Stripe falla con una fila, sigue con las demás y lo cuenta como error", async () => {
    const { db, deps, f } = setup([row(), row({ user_id: "22222222-2222-4222-8222-222222222222", stripe_customer_id: "cus_2", stripe_subscription_id: "sub_2" })], { sub_1: subscriptionObj(), sub_2: subscriptionObj({ id: "sub_2", customer: "cus_2" }) });
    f.mock.subscriptions.retrieve.mockRejectedValueOnce(Object.assign(new Error("boom"), { code: "api_connection_error" }));
    const r = await reconcileSubscriptions(deps, { trigger: "cron", repair: true });
    expect(r.errors).toBe(1);
    expect(r.checked).toBe(1);
    expect(db.table("billing_reconciliation_runs")[0].error).toMatch(/1 suscripciones/);
  });

  it("una conciliación en curso bloquea la siguiente; una abandonada hace más de 10 minutos no", async () => {
    const { db, deps } = setup([], {});
    db.seed("billing_reconciliation_runs", [{ id: "run-old", status: "running", started_at: new Date(NOW.getTime() - 60_000).toISOString() }]);
    await expect(reconcileSubscriptions(deps, { trigger: "cron", repair: true })).rejects.toBeInstanceOf(ReconcileBusyError);
    db.table("billing_reconciliation_runs")[0].started_at = new Date(NOW.getTime() - 11 * 60_000).toISOString();
    expect((await reconcileSubscriptions(deps, { trigger: "cron", repair: true })).status).toBe("ok");
    expect(db.table("billing_reconciliation_runs")[0]).toMatchObject({ status: "error", error: "abandonada" });
  });

  it("loadBillingHealth cuenta eventos fallidos y atascados, desajustes abiertos y el último informe", async () => {
    const db = new FakeDb()
      .seed("stripe_webhook_events", [
        { event_id: "a", status: "failed", updated_at: NOW.toISOString() },
        { event_id: "b", status: "processing", updated_at: new Date(NOW.getTime() - 3_600_000).toISOString() },
        { event_id: "c", status: "processed", updated_at: NOW.toISOString() },
      ])
      .seed("billing_discrepancies", [{ id: "d1", status: "open", detected_at: NOW.toISOString() }, { id: "d2", status: "repaired", detected_at: NOW.toISOString() }])
      .seed("billing_reconciliation_runs", [{ id: "r1", started_at: NOW.toISOString(), status: "ok" }]);
    const h = await loadBillingHealth(client(db), NOW);
    expect(h).toMatchObject({ failedEvents: 1, stuckEvents: 1, openDiscrepancies: 1, lastRun: { id: "r1" } });
    expect(h.events.map((e) => e.event_id).sort()).toEqual(["a", "b"]);
  });
});

describe("POST /api/stripe/reconcile", () => {
  const post = async (headers: Record<string, string> = {}, url = "https://asesoriafiscalecommerce.es/api/stripe/reconcile/") => {
    const { POST } = await import("@/app/api/stripe/reconcile/route");
    return POST(new Request(url, { method: "POST", headers }));
  };

  it("sin secreto configurado, con cabecera ausente o con un secreto equivocado: 401 y no toca nada", async () => {
    const db = new FakeDb();
    holder.db = db;
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    vi.stubEnv("BILLING_CRON_SECRET", "");
    expect((await post({ authorization: `Bearer ${SECRET}` })).status).toBe(401);
    vi.stubEnv("BILLING_CRON_SECRET", SECRET);
    expect((await post()).status).toBe(401);
    expect((await post({ authorization: "Bearer otro-secreto-distinto-de-24-caracteres" })).status).toBe(401);
    expect(db.table("billing_reconciliation_runs")).toHaveLength(0);
  });

  it("autorizada pero sin Stripe o base de datos configurados: 503", async () => {
    vi.stubEnv("BILLING_CRON_SECRET", SECRET);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    holder.db = new FakeDb();
    expect((await post({ authorization: `Bearer ${SECRET}` })).status).toBe(503);
  });

  it("autorizada: ejecuta la conciliación (con ?repair=0 solo informa) y devuelve el resumen sin datos personales", async () => {
    vi.stubEnv("BILLING_CRON_SECRET", SECRET);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    const db = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => NOW));
    holder.db = db;
    const r = await post({ authorization: `Bearer ${SECRET}` }, "https://asesoriafiscalecommerce.es/api/stripe/reconcile/?repair=0");
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, status: "ok", checked: 0, repaired: 0 });
    expect(db.table("billing_reconciliation_runs")[0].repair).toBe(false);
  });

  it("con una conciliación ya en curso: 409", async () => {
    vi.stubEnv("BILLING_CRON_SECRET", SECRET);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
    const db = new FakeDb().seed("billing_reconciliation_runs", [{ id: "r", status: "running", started_at: new Date().toISOString() }]);
    holder.db = db;
    expect((await post({ authorization: `Bearer ${SECRET}` })).status).toBe(409);
  });
});
