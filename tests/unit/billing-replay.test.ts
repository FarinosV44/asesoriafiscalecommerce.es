/**
 * Reproceso forzado de eventos de Stripe (U8b, auditoría): (1) el botón «reprocesar todos» no deja sin tocar a los eventos
 * nuevos por culpa de muchos antiguos imposibles de arreglar (lo más reciente primero; el cron sigue en orden de creación);
 * (2) reprocesar un checkout.session.completed ANTIGUO no cierra el Checkout de Control abierto ahora (una sesión abierta no dura
 * más de 24 h, así que ninguna de las que había abiertas cuando ocurrió el evento puede seguir viva).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleEvent, retryPendingEvents } from "@/server/billing/events";
import { FakeDb } from "./helpers/fake-supabase";
import { eventObj, fakeStripe, sessionObj, subscriptionObj } from "./helpers/fake-stripe";

vi.mock("server-only", () => ({}));

const U = "11111111-1111-4111-8111-111111111111";
const NOW = new Date("2026-12-05T10:00:00.000Z");
const asClient = (db: FakeDb) => db as unknown as SupabaseClient;

beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe("retryPendingEvents: orden y hambruna", () => {
  const failedEvents = () => [
    ...Array.from({ length: 50 }, (_, i) => ({
      event_id: `evt_old${String(i).padStart(8, "0")}`, type: "checkout.session.completed", status: "failed", attempts: 8, last_error: "service_payment_amount_mismatch",
      stripe_created_at: `2026-11-01T00:${String(i).padStart(2, "0")}:00Z`, updated_at: "2026-11-01T00:00:00Z",
    })),
    { event_id: "evt_newone12345678", type: "invoice.paid", status: "failed", attempts: 1, last_error: "subscriptions update", stripe_created_at: "2026-12-05T09:00:00Z", updated_at: "2026-12-05T09:00:00Z" },
  ];

  it("con 50 eventos antiguos que ya no se pueden arreglar, el botón (lo más reciente primero) llega al nuevo", async () => {
    const db = new FakeDb().seed("stripe_webhook_events", failedEvents());
    const f = fakeStripe();
    const report = await retryPendingEvents({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { force: true, limit: 50, newestFirst: true });
    const asked = f.mock.events.retrieve.mock.calls.map((c: unknown[]) => c[0]);
    expect(asked).toHaveLength(50);
    expect(asked[0]).toBe("evt_newone12345678");
    expect(report.considered).toBe(50);
  });

  it("sin newestFirst (el cron y el reproceso automático) el orden sigue siendo el de creación en Stripe", async () => {
    const db = new FakeDb().seed("stripe_webhook_events", failedEvents());
    const f = fakeStripe();
    await retryPendingEvents({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { force: true, limit: 5 });
    expect(f.mock.events.retrieve.mock.calls.map((c: unknown[]) => c[0])).toEqual(["evt_old00000000", "evt_old00000001", "evt_old00000002", "evt_old00000003", "evt_old00000004"]);
  });

  it("un evento descartado por el administrador (tratado) no entra nunca en el reproceso", async () => {
    const db = new FakeDb().seed("stripe_webhook_events", [{ event_id: "evt_discarded0001", type: "invoice.paid", status: "processed", attempts: 3, last_error: "discarded_by_admin", stripe_created_at: "2026-12-05T09:00:00Z", updated_at: "2026-12-05T09:00:00Z" }]);
    const f = fakeStripe();
    const r = await retryPendingEvents({ stripe: f.stripe, db: asClient(db), now: () => NOW }, { force: true, newestFirst: true });
    expect(r.considered).toBe(0);
    expect(f.mock.events.retrieve).not.toHaveBeenCalled();
  });
});

describe("checkout.session.completed repetido: no cierra el Checkout de Control abierto ahora", () => {
  const openOther = () => ({ cs_test_other00001: { mode: "subscription" as const, status: "open" as const, customer: "cus_1", url: "https://checkout.stripe.com/c/pay/o", metadata: { ecc_user_id: U, ecc_plan: "control" } } });
  const run = async (createdMsBeforeNow: number) => {
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1", plan: "free", status: "active" }]);
    const f = fakeStripe({ subscriptions: { sub_1: subscriptionObj() }, sessions: openOther() });
    const session = sessionObj({ id: "cs_test_paid0000001", mode: "subscription", subscription: "sub_1", customer: "cus_1", client_reference_id: U });
    const event = eventObj("checkout.session.completed", session, { created: Math.floor((NOW.getTime() - createdMsBeforeNow) / 1000) });
    await handleEvent({ stripe: f.stripe, db: asClient(db), now: () => NOW }, event);
    return { f, db };
  };

  it("un evento reciente (minutos) sí cierra la otra sesión abierta, como antes", async () => {
    const { f, db } = await run(5 * 60_000);
    expect(f.mock.checkout.sessions.expire).toHaveBeenCalledWith("cs_test_other00001");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active" });
  });

  it("un evento de hace más de 24 horas (reproceso tardío) sincroniza la suscripción pero NO cierra ninguna sesión", async () => {
    const { f, db } = await run(25 * 3_600_000);
    expect(f.mock.checkout.sessions.expire).not.toHaveBeenCalled();
    expect(f.sessions.cs_test_other00001.status).toBe("open");
    expect(db.table("subscriptions")[0]).toMatchObject({ plan: "control", status: "active" });
  });
});
