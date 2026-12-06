/**
 * Migración de los eventos de suscripción (PLANUI): 20261205140000_subscription_events.sql sobre PGlite. Motivos de baja
 * validados por la base de datos, una baja por suscripción y periodo, RLS (cada persona solo lo suyo, sin comentario, sin
 * escribir), la lectura del admin y la reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const ANA = "c0000000-0000-4000-8000-000000000001";
const BEN = "c0000000-0000-4000-8000-000000000002";
const MIGRATION = "20261205140000_subscription_events";

let t: TestDb;
const insert = (user: string, over: Record<string, unknown> = {}) => {
  const row = { kind: "cancel_requested", stripe_subscription_id: "sub_1", plan: "control", billing_interval: "month", period_end: "2026-12-31T00:00:00Z", reason: "too_expensive", comment: null, ...over };
  return t.asService(
    `insert into public.subscription_events (user_id, kind, stripe_subscription_id, plan, billing_interval, period_end, reason, comment) values ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [user, row.kind, row.stripe_subscription_id, row.plan, row.billing_interval, row.period_end, row.reason, row.comment],
  );
};

describe("migración subscription_events (PLANUI)", () => {
  beforeAll(async () => {
    t = await createTestDb();
    await t.users(ANA, BEN);
    await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
  }, 60_000);

  it("la migración existe, después de la de cobro, y la reversión está fuera de supabase/migrations", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261204100000_billing"));
    expect(names.filter((n) => n.includes("down"))).toEqual([]);
  });

  it("acepta cada motivo de la lista cerrada y rechaza uno desconocido o ninguno en una baja", async () => {
    let i = 0;
    for (const reason of ["too_expensive", "low_volume", "missing_feature", "other_solution", "temporary", "technical", "other"]) {
      await insert(ANA, { reason, stripe_subscription_id: `sub_reason_${++i}` });
    }
    await expect(insert(ANA, { reason: "fraud", stripe_subscription_id: "sub_bad_1" })).rejects.toThrow();
    await expect(insert(ANA, { reason: null, stripe_subscription_id: "sub_bad_2" })).rejects.toThrow(/cancel_has_reason|check/);
  });

  it("limita el comentario a 500 caracteres y solo lo admite en una baja", async () => {
    await insert(ANA, { comment: "x".repeat(500), stripe_subscription_id: "sub_c1" });
    await expect(insert(ANA, { comment: "x".repeat(501), stripe_subscription_id: "sub_c2" })).rejects.toThrow();
    await expect(insert(ANA, { kind: "reactivated", reason: null, comment: "hola", stripe_subscription_id: "sub_c3" })).rejects.toThrow();
    await expect(insert(ANA, { kind: "reactivated", reason: "other", comment: null, stripe_subscription_id: "sub_c4" })).rejects.toThrow();
    await insert(ANA, { kind: "reactivated", reason: null, comment: null, stripe_subscription_id: "sub_c5" });
  });

  it("una sola baja por suscripción y periodo (la repetición no se duplica); otro periodo sí es otra fila", async () => {
    await insert(BEN, { stripe_subscription_id: "sub_dup", period_end: "2027-01-31T00:00:00Z" });
    await expect(insert(BEN, { stripe_subscription_id: "sub_dup", period_end: "2027-01-31T00:00:00Z", reason: "other" })).rejects.toThrow(/duplicate|unique/);
    await insert(BEN, { stripe_subscription_id: "sub_dup", period_end: "2027-02-28T00:00:00Z" });
    // Reactivar y cancelar de nuevo no choca: la reactivación no es una baja.
    await insert(BEN, { kind: "reactivated", reason: null, stripe_subscription_id: "sub_dup", period_end: "2027-01-31T00:00:00Z" });
    await insert(BEN, { kind: "reactivated", reason: null, stripe_subscription_id: "sub_dup", period_end: "2027-01-31T00:00:00Z" });
  });

  it("RLS: cada persona lee solo sus filas, sin el comentario, y no escribe nada", async () => {
    const mine = await t.as<{ user_id: string }>(ANA, "aal1", `select user_id from public.subscription_events`);
    expect(mine.length).toBeGreaterThan(0);
    expect(new Set(mine.map((r) => r.user_id))).toEqual(new Set([ANA]));
    await expect(t.as(ANA, "aal1", `select comment from public.subscription_events`)).rejects.toThrow(/permission denied/);
    await expect(t.as(ANA, "aal1", `insert into public.subscription_events (user_id, kind, stripe_subscription_id) values ('${ANA}', 'reactivated', 'sub_x')`)).rejects.toThrow(/permission denied/);
    await expect(t.as(ANA, "aal1", `update public.subscription_events set reason = 'other'`)).rejects.toThrow(/permission denied/);
    await expect(t.as(ANA, "aal1", `delete from public.subscription_events`)).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select id from public.subscription_events`)).rejects.toThrow(/permission denied/);
  });

  it("RLS: con un segundo factor verificado, una sesión aal1 no lee nada (mfa_required)", async () => {
    const mfa = "c0000000-0000-4000-8000-000000000003";
    await t.users(mfa);
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [mfa]);
    await insert(mfa, { stripe_subscription_id: "sub_mfa", period_end: "2027-03-31T00:00:00Z" });
    await t.db.query(`insert into auth.mfa_factors (id, user_id, factor_type, status) values ('c1000000-0000-4000-8000-000000000001', $1, 'totp', 'verified')`, [mfa]);
    expect(await t.as(mfa, "aal1", `select id from public.subscription_events`)).toEqual([]);
    expect((await t.as(mfa, "aal2", `select id from public.subscription_events`)).length).toBe(1);
  });

  it("el admin lee los motivos con admin_list_cancellations (solo service_role) y solo las bajas", async () => {
    await insert(ANA, { comment: "demasiado caro para mi volumen", stripe_subscription_id: "sub_adm", period_end: "2027-04-30T00:00:00Z", reason: "too_expensive" });
    const rows = await t.asService<{ email: string; reason: string; comment: string | null }>(`select email, reason, comment from public.admin_list_cancellations(500)`);
    expect(rows.length).toBeGreaterThan(5);
    expect(rows.find((r) => r.comment === "demasiado caro para mi volumen")).toMatchObject({ reason: "too_expensive", email: `${ANA}@example.test` });
    expect(rows.every((r) => r.reason)).toBe(true);
    await expect(t.as(ANA, "aal1", `select * from public.admin_list_cancellations()`)).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select * from public.admin_list_cancellations()`)).rejects.toThrow(/permission denied/);
  });

  it("borrar la cuenta borra sus eventos (el comentario es dato personal)", async () => {
    const gone = "c0000000-0000-4000-8000-000000000009";
    await t.users(gone);
    await insert(gone, { stripe_subscription_id: "sub_gone", period_end: "2027-05-31T00:00:00Z", comment: "adiós" });
    await t.db.query(`delete from public.profiles where id = $1`, [gone]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.subscription_events where user_id = $1`, [gone])).n).toBe(0);
  });

  it("subscriptions.cancel_at (R3): la persona lee el suyo y no puede escribirlo; nulo por defecto", async () => {
    await t.db.query(`insert into public.subscriptions (user_id) values ($1) on conflict (user_id) do nothing`, [ANA]);
    const row = (await t.as<{ cancel_at: string | null }>(ANA, "aal1", `select cancel_at from public.subscriptions`))[0];
    expect(row?.cancel_at).toBeNull();
    await t.asService(`update public.subscriptions set cancel_at = '2027-03-01T00:00:00Z' where user_id = $1`, [ANA]);
    expect((await t.as<{ cancel_at: string | null }>(ANA, "aal1", `select cancel_at from public.subscriptions`))[0]?.cancel_at).not.toBeNull();
    await expect(t.as(ANA, "aal1", `update public.subscriptions set cancel_at = null`)).rejects.toThrow(/permission denied/);
  });

  it("la reversión borra la tabla y la función, y se puede volver a aplicar la migración", async () => {
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await t.db.exec(down);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from information_schema.columns where table_name = 'subscriptions' and column_name = 'cancel_at'`)).n).toBe(0);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_tables where schemaname = 'public' and tablename = 'subscription_events'`)).n).toBe(0);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_proc where proname = 'admin_list_cancellations'`)).n).toBe(0);
    await t.db.exec(readSql(path.join(path.dirname(migrationFiles()[0]!), `${MIGRATION}.sql`)));
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_tables where schemaname = 'public' and tablename = 'subscription_events'`)).n).toBe(1);
  });
});
