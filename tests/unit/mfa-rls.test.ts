/**
 * Segundo factor exigido en la base de datos (política restrictiva mfa_required) y límite de intentos de la contraseña de
 * emergencia del backoffice, solo para service_role. Portado de AFD (mfa-rls.test.ts) sobre la migración de cimientos.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { createTestDb, type TestDb } from "./helpers/pglite";

const MFA = "11111111-1111-4111-8111-111111111111"; // con factor verificado
const PLAIN = "22222222-2222-4222-8222-222222222222"; // sin factor
const HALF = "33333333-3333-4333-8333-333333333333"; // factor sin verificar
let t: TestDb;
/** Empresa de cada usuario: open_client_case es por entidad desde D1. */
const entityOf: Record<string, string> = {};

/** Todas las tablas de public salvo staff (la guarda de /admin necesita leer la propia fila con aal1). */
const MFA_TABLES = [
  "profiles", "cases", "case_messages", "subscriptions", "usage_counters", "stripe_webhook_events", "email_log",
  "admin_audit_log", "admin_backup_attempts", "advisory_requests",
  // Cobro (U7, *_billing.sql).
  "plan_config", "user_plan_overrides", "billing_config", "billing_reconciliation_runs", "billing_discrepancies",
  // Cambios de suscripción de la persona (PLANUI, *_subscription_events.sql).
  "subscription_events",
  // Dominio del área privada (D1, *_app_domain.sql).
  "entities", "entity_members", "provider_capabilities", "engagements", "country_registrations", "deadline_marks",
  "custom_deadlines", "sales_imports", "oss_sales", "documents", "service_payments", "deadline_alert_prefs",
  // Ofertas personalizadas (OFFERS, *_offers.sql).
  "offers",
  // Usuarios de la empresa (TEAM, *_team.sql).
  "entity_invitations", "entity_team_events",
  // Control EPR y GPSR (*_epr.sql, *_products.sql).
  "epr_quantities", "products",
  // Calendario (D6, *_calendar.sql).
  "calendar_feed_tokens",
  // Aceptación de condiciones (LEGAL-2, *_terms.sql).
  "terms_acceptances",
  // Seguimiento de altas (*_registration_tracker.sql).
  "registration_trackers", "registration_phases", "registration_checklist",
  // Vigilancia de números de IVA en el VIES (*_vies_watch.sql).
  "vies_watches", "vies_watch_checks",
];

beforeAll(async () => {
  t = await createTestDb();
  await t.users(MFA, PLAIN, HALF);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified'), ($2, 'unverified')`, [MFA, HALF]);
  for (const id of [MFA, PLAIN, HALF]) {
    await t.db.query(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'Alta OSS')`, [id]);
    await t.db.query(`insert into public.subscriptions (user_id) values ($1)`, [id]);
    await t.db.query(`insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'sales_imports', 1)`, [id]);
    await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status) values ($1, 'welcome', 'welcome', 'sent')`, [id]);
    entityOf[id] = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Empresa', 'DE') returning id`, [id])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [entityOf[id], id]);
  }
  await t.db.query(`insert into public.case_messages (case_id, author_id, body) select id, client_id, 'Hola' from public.cases`);
}, 60_000);

describe("segundo factor exigido en la base de datos", () => {
  it("con factor verificado y sesión aal1 no se lee ni se escribe nada propio", async () => {
    for (const table of ["profiles", "cases", "case_messages", "subscriptions", "usage_counters", "email_log"]) {
      expect(await t.as(MFA, "aal1", `select * from public.${table}`), table).toEqual([]);
    }
    await expect(t.as(MFA, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss-registration', 'x')`, [MFA, entityOf[MFA]])).rejects.toThrow();
    expect(await t.as(MFA, "aal1", `update public.profiles set full_name = 'x' where id = $1 returning id`, [MFA])).toEqual([]);
    expect((await t.one<{ full_name: string | null }>(`select full_name from public.profiles where id = $1`, [MFA])).full_name).toBeNull();
    await expect(t.as(MFA, "aal1", `select public.open_client_case($1, 'oss-registration', 'x', 'y')`, [entityOf[MFA]])).rejects.toThrow();
    expect(await t.as(MFA, "aal1", `select id from public.entities`)).toEqual([]);
  });

  it("tampoco cambia su consentimiento comercial con aal1", async () => {
    await t.as(MFA, "aal1", `select public.set_marketing_consent(true)`);
    expect((await t.one<{ m: unknown }>(`select marketing_consent_at as m from public.profiles where id = $1`, [MFA])).m).toBeNull();
    await t.as(MFA, "aal2", `select public.set_marketing_consent(true)`);
    expect((await t.one<{ m: unknown }>(`select marketing_consent_at as m from public.profiles where id = $1`, [MFA])).m).not.toBeNull();
  });

  it("con aal2 funciona con normalidad, y solo con lo propio", async () => {
    const rows = await t.as<{ client_id: string }>(MFA, "aal2", `select client_id from public.cases`);
    expect(rows.map((r) => r.client_id)).toEqual([MFA]);
    await t.as(MFA, "aal2", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss-registration', 'Segundo')`, [MFA, entityOf[MFA]]);
  });

  it("quien no tiene factor, o lo tiene sin verificar, sigue con aal1", async () => {
    expect((await t.as(PLAIN, "aal1", `select id from public.cases`)).length).toBe(1);
    expect((await t.as(HALF, "aal1", `select id from public.cases`)).length).toBe(1);
  });

  it("la política restrictiva existe en todas las tablas esperadas y en ninguna más", async () => {
    const r = await t.db.query<{ tablename: string }>(
      `select tablename from pg_policies where schemaname = 'public' and policyname = 'mfa_required' and permissive = 'RESTRICTIVE' order by 1`,
    );
    expect(r.rows.map((x) => x.tablename)).toEqual([...MFA_TABLES].sort());
  });

  it("service_role no se ve afectado (webhooks y tareas del servidor)", async () => {
    expect((await t.asService(`select id from public.cases`)).length).toBeGreaterThanOrEqual(3);
  });

  it("una sesión anónima de Supabase (is_anonymous) no lee ni escribe nada propio ni usa las RPC de cliente", async () => {
    const anon = { is_anonymous: true };
    for (const table of ["profiles", "cases", "case_messages", "subscriptions", "usage_counters", "email_log"]) {
      expect(await t.as(PLAIN, "aal1", `select * from public.${table}`, [], anon), table).toEqual([]);
    }
    expect(await t.as(PLAIN, "aal1", `update public.profiles set company_name = 'Anon Ltd' where id = $1 returning id`, [PLAIN], anon)).toEqual([]);
    await expect(t.as(PLAIN, "aal1", `insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'x')`, [PLAIN], anon)).rejects.toThrow();
    await expect(t.as(PLAIN, "aal1", `select public.open_client_case($1, 'oss', 'Anon', 'spam spam')`, [entityOf[PLAIN]], anon)).rejects.toThrow(/not authenticated/);
    await t.as(PLAIN, "aal1", `select public.set_marketing_consent(true)`, [], anon);
    expect((await t.one<{ m: unknown }>(`select marketing_consent_at as m from public.profiles where id = $1`, [PLAIN])).m).toBeNull();
    // PLAIN ya aceptó (fixture de LEGAL-2): sin la política, la RPC anónima tampoco la registra; después se repone.
    await t.db.query(`update public.profiles set privacy_accepted_at = null, privacy_policy_version = null, terms_version = null, terms_accepted_at = null, business_declared_at = null where id = $1`, [PLAIN]);
    expect((await t.as<{ ok: boolean }>(PLAIN, "aal1", `select public.accept_privacy_policy($1) as ok`, [PRIVACY_POLICY_VERSION], anon))[0].ok).toBe(false);
    expect((await t.as<{ ok: boolean }>(PLAIN, "aal1", `select public.accept_terms($1, true) as ok`, [TERMS_VERSION], anon))[0].ok).toBe(false);
    expect(await t.one(`select privacy_accepted_at as a, terms_version as v from public.profiles where id = $1`, [PLAIN])).toEqual({ a: null, v: null });
    await t.acceptCurrent(PLAIN);
    // is_anonymous = false (o ausente) es una sesión normal.
    expect((await t.as(PLAIN, "aal1", `select id from public.cases`, [], { is_anonymous: false })).length).toBe(1);
  });

  it("mfa_ok no se puede llamar desde anon", async () => {
    await expect(t.as(null, "aal1", `select app_private.mfa_ok()`)).rejects.toThrow(/permission denied/);
  });
});

describe("contraseña de emergencia: límite de intentos", () => {
  const U = "44444444-4444-4444-8444-444444444444";
  const reserve = async (u = U) => (await t.asService<{ admin_backup_reserve: boolean }>(`select public.admin_backup_reserve($1)`, [u]))[0].admin_backup_reserve;

  it("5 intentos en 15 minutos y el sexto queda bloqueado", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++) results.push(await reserve());
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("el bloqueo es por usuario", async () => {
    expect(await reserve("55555555-5555-4555-8555-555555555555")).toBe(true);
  });

  it("los intentos antiguos dejan de contar", async () => {
    await t.db.query(`update public.admin_backup_attempts set at = now() - interval '16 minutes' where user_id = $1`, [U]);
    expect(await reserve()).toBe(true);
  });

  it("al acertar se limpian los intentos", async () => {
    await t.asService(`select public.admin_backup_clear($1)`, [U]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.admin_backup_attempts where user_id = $1`, [U])).n).toBe(0);
  });

  it("anon, clientes y admins con MFA no leen la tabla ni ejecutan las funciones", async () => {
    for (const aal of ["aal1", "aal2"] as const) {
      await expect(t.as(MFA, aal, `select * from public.admin_backup_attempts`)).rejects.toThrow();
      await expect(t.as(MFA, aal, `select public.admin_backup_reserve($1)`, [MFA])).rejects.toThrow();
      await expect(t.as(MFA, aal, `select public.admin_backup_clear($1)`, [MFA])).rejects.toThrow();
      await expect(t.as(MFA, aal, `insert into public.admin_backup_attempts (user_id) values ($1)`, [MFA])).rejects.toThrow();
    }
  });
});
