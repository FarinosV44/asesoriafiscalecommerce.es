/**
 * Ledger idempotente de webhooks de Stripe (stripe_webhook_events + claim_stripe_event) sobre PGlite: un evento se procesa
 * una vez, uno fallido o atascado (> 15 min) se vuelve a reclamar, y solo service_role puede reclamar o leer. El doble en
 * memoria (tests/unit/helpers/fake-supabase.ts, claimStripeEventHandler) debe comportarse igual.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { FakeDb, claimStripeEventHandler } from "./helpers/fake-supabase";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "11111111-1111-4111-8111-111111111111";
let t: TestDb;
const claim = async (id: string) =>
  (await t.asService<{ r: string }>(`select public.claim_stripe_event($1, 'customer.subscription.updated', now(), 'cus_1', 'sub_1') as r`, [id]))[0].r;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A);
}, 60_000);

describe("claim_stripe_event", () => {
  it("es idempotente: process → in_progress → already_processed", async () => {
    expect(await claim("evt_1")).toBe("process");
    expect(await claim("evt_1")).toBe("in_progress");
    await t.asService(`update public.stripe_webhook_events set status = 'processed', processed_at = now() where event_id = 'evt_1'`);
    expect(await claim("evt_1")).toBe("already_processed");
    const row = await t.one<{ attempts: number; related_customer_id: string }>(`select attempts, related_customer_id from public.stripe_webhook_events where event_id = 'evt_1'`);
    expect(row).toEqual({ attempts: 1, related_customer_id: "cus_1" });
  });

  it("un evento fallido se vuelve a reclamar y cuenta el intento", async () => {
    expect(await claim("evt_2")).toBe("process");
    await t.asService(`update public.stripe_webhook_events set status = 'failed', last_error = 'timeout' where event_id = 'evt_2'`);
    expect(await claim("evt_2")).toBe("process");
    expect((await t.one<{ attempts: number }>(`select attempts from public.stripe_webhook_events where event_id = 'evt_2'`)).attempts).toBe(2);
  });

  it("uno atascado en processing más de 15 minutos se reclama; uno reciente, no", async () => {
    expect(await claim("evt_3")).toBe("process");
    // El disparador fija updated_at = now(): se desactiva solo para envejecer la fila.
    await t.db.query(`alter table public.stripe_webhook_events disable trigger stripe_webhook_events_updated`);
    await t.db.query(`update public.stripe_webhook_events set updated_at = now() - interval '16 minutes' where event_id = 'evt_3'`);
    await t.db.query(`alter table public.stripe_webhook_events enable trigger stripe_webhook_events_updated`);
    expect(await claim("evt_3")).toBe("process");
    expect(await claim("evt_3")).toBe("in_progress");
  });

  it("solo service_role: ni clientes ni anónimos reclaman, leen o escriben el ledger", async () => {
    for (const who of [A, null]) {
      await expect(t.as(who, "aal2", `select public.claim_stripe_event('evt_x', 'x', now(), null, null)`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, "aal2", `select * from public.stripe_webhook_events`)).rejects.toThrow(/permission denied/);
      await expect(t.as(who, "aal2", `insert into public.stripe_webhook_events (event_id, type) values ('evt_y', 'x')`)).rejects.toThrow(/permission denied/);
    }
    // Defensa en profundidad: la función exige el rol del JWT aunque se llame con otro rol con EXECUTE.
    await expect(t.db.query(`select public.claim_stripe_event('evt_z', 'x', now(), null, null)`)).rejects.toThrow(/permission denied/);
  });

  it("el doble en memoria devuelve lo mismo que la función SQL", async () => {
    let now = new Date("2026-12-03T10:00:00Z");
    const fake = new FakeDb().on("claim_stripe_event", claimStripeEventHandler(() => now));
    const call = async () => (await fake.rpc("claim_stripe_event", { p_event_id: "evt_f", p_type: "x" })).data;
    expect(await call()).toBe("process");
    expect(await call()).toBe("in_progress");
    now = new Date(now.getTime() + 16 * 60_000);
    expect(await call()).toBe("process");
    fake.table("stripe_webhook_events")[0]!.status = "processed";
    expect(await call()).toBe("already_processed");
  });
});
