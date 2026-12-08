/**
 * Aislamiento entre clientes (RLS) de TODAS las tablas de public sobre las migraciones reales, en PGlite.
 * Cada tabla tiene su prueba: otro usuario autenticado (con aal1 y con aal2) no lee lo ajeno, y un anónimo no lee nada.
 * Si se añade una tabla sin prueba aquí, «cubre todas las tablas» falla.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, type TestDb } from "./helpers/pglite";

const A = "11111111-1111-4111-8111-111111111111"; // titular de los datos
const B = "22222222-2222-4222-8222-222222222222"; // otro cliente
const S1 = "33333333-3333-4333-8333-333333333333"; // personal (soporte)
const S2 = "44444444-4444-4444-8444-444444444444"; // otro personal (soporte), sin rol de admin
const ADMIN = "55555555-5555-4555-8555-555555555555"; // administrador: tampoco lee datos de clientes por RLS

let t: TestDb;
let caseId: string;
let entityA: string; // empresa de A (dominio del área privada, D1)
let viesWatchA: string; // número vigilado de la empresa de A (Vigilancia VIES, D-097)
let engagementA: string; // su encargo, ya enviado (el seguimiento del alta no se ve en un borrador)

/** Consulta que, ejecutada por B, devolvería datos de A si la RLS fallara. */
const OWNED: Record<string, () => [string, unknown[]]> = {
  profiles: () => [`select id from public.profiles where id = $1`, [A]],
  cases: () => [`select id from public.cases where client_id = $1`, [A]],
  case_messages: () => [`select id from public.case_messages where case_id = $1`, [caseId]],
  subscriptions: () => [`select user_id from public.subscriptions where user_id = $1`, [A]],
  usage_counters: () => [`select user_id from public.usage_counters where user_id = $1`, [A]],
  email_log: () => [`select id from public.email_log where user_id = $1`, [A]],
  // Aceptación de condiciones (*_terms.sql): historial de solo inserción, solo lo lee su titular.
  terms_acceptances: () => [`select id from public.terms_acceptances where user_id = $1`, [A]],
  staff: () => [`select user_id from public.staff where user_id = $1`, [S1]],
  // Cobro (*_billing.sql): el titular lee su propia excepción de plan (sin la nota).
  user_plan_overrides: () => [`select user_id from public.user_plan_overrides where user_id = $1`, [A]],
  // Cambios de suscripción (PLANUI, *_subscription_events.sql): la persona lee sus filas, sin el comentario.
  subscription_events: () => [`select id from public.subscription_events where user_id = $1`, [A]],
  // Dominio (*_app_domain.sql): todo cuelga de la entidad de A.
  entities: () => [`select id from public.entities where id = $1`, [entityA]],
  entity_members: () => [`select user_id from public.entity_members where entity_id = $1`, [entityA]],
  engagements: () => [`select id from public.engagements where entity_id = $1`, [entityA]],
  country_registrations: () => [`select id from public.country_registrations where entity_id = $1`, [entityA]],
  deadline_marks: () => [`select deadline_key from public.deadline_marks where entity_id = $1`, [entityA]],
  custom_deadlines: () => [`select id from public.custom_deadlines where entity_id = $1`, [entityA]],
  sales_imports: () => [`select id from public.sales_imports where entity_id = $1`, [entityA]],
  oss_sales: () => [`select id from public.oss_sales where entity_id = $1`, [entityA]],
  documents: () => [`select id from public.documents where entity_id = $1`, [entityA]],
  service_payments: () => [`select id from public.service_payments where entity_id = $1`, [entityA]],
  deadline_alert_prefs: () => [`select topic from public.deadline_alert_prefs where entity_id = $1`, [entityA]],
  // Control EPR y GPSR (*_epr.sql, *_products.sql).
  epr_quantities: () => [`select id from public.epr_quantities where entity_id = $1`, [entityA]],
  products: () => [`select id from public.products where entity_id = $1`, [entityA]],
  // Calendario (*_calendar.sql): el enlace .ics de A (el cliente lee sus filas, nunca token_hash).
  calendar_feed_tokens: () => [`select user_id from public.calendar_feed_tokens where entity_id = $1`, [entityA]],
  // Seguimiento del alta (*_registration_tracker.sql): cuelga del encargo de A; el cliente solo lee (columnas sin updated_by), el personal escribe por funciones.
  registration_trackers: () => [`select engagement_id from public.registration_trackers where engagement_id = $1`, [engagementA]],
  registration_phases: () => [`select phase from public.registration_phases where engagement_id = $1`, [engagementA]],
  registration_checklist: () => [`select item from public.registration_checklist where engagement_id = $1`, [engagementA]],
  // Vigilancia VIES (*_vies_watch.sql): cuelga de la empresa de A; el cliente solo lee (columnas sin added_by ni attempted_at).
  vies_watches: () => [`select id from public.vies_watches where entity_id = $1`, [entityA]],
  vies_watch_checks: () => [`select id from public.vies_watch_checks where watch_id = $1`, [viesWatchA]],
};
/** Tablas sin acceso de cliente: ni lectura (permission denied), tampoco para su «titular». */
const SERVER_ONLY = ["stripe_webhook_events", "admin_audit_log", "admin_backup_attempts", "advisory_requests", "provider_capabilities", "plan_config", "billing_config", "billing_reconciliation_runs", "billing_discrepancies", "offers", "entity_invitations", "entity_team_events", "entity_account_managers", "web_leads"];

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A, B, S1, S2, ADMIN);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'support', 'Soporte 1'), ($2, 'support', 'Soporte 2'), ($3, 'admin', 'Admin')`, [S1, S2, ADMIN]);
  await t.db.query(`update public.profiles set company_name = 'Acme GmbH', country_of_establishment = 'DE', vat_number = 'DE123456789' where id = $1`, [A]);
  caseId = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'representacion-fiscal', 'Alta en España') returning id`, [A])).id;
  await t.db.query(`insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'Hola')`, [caseId, A]);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [A]);
  await t.db.query(`insert into public.usage_counters (user_id, period, metric, value) values ($1, '2026-12', 'sales_imports', 1)`, [A]);
  await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status) values ($1, 'welcome', 'welcome', 'sent')`, [A]);
  await t.db.query(`insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, '2026-12-05', true, 'accept_page')`, [A]);
  await t.db.query(`insert into public.stripe_webhook_events (event_id, type) values ('evt_a', 'checkout.session.completed')`);
  await t.db.query(`insert into public.admin_audit_log (admin_id, action) values ($1, 'overview.view')`, [S1]);
  await t.db.query(`insert into public.admin_backup_attempts (user_id) values ($1)`, [S1]);
  await t.db.query(`insert into public.user_plan_overrides (user_id, plan_override, note) values ($1, 'control', 'acuerdo')`, [A]);
  await t.db.query(`insert into public.plan_config (plan_id, limits) values ('control', '{"storageMb": 4096}')`);
  await t.db.query(`insert into public.subscription_events (user_id, kind, stripe_subscription_id, plan, period_end, reason, comment) values ($1, 'cancel_requested', 'sub_a', 'control', now() + interval '20 days', 'too_expensive', 'solo A lo ve')`, [A]);
  const run = (await t.one<{ id: string }>(`insert into public.billing_reconciliation_runs (trigger, status) values ('cron', 'ok') returning id`)).id;
  await t.db.query(`insert into public.billing_discrepancies (run_id, user_id, kind) values ($1, $2, 'state_mismatch')`, [run, A]);
  await t.asService(
    `select * from public.advisory_request_create('representacion-fiscal', 'Ana Weber', 'ana@acme.test', $1, null, 'Acme GmbH', 'DE', 'DE123456789', 'Necesitamos representante fiscal en España.', '2026-12-03')`,
    ["a".repeat(64)],
  );
  entityA = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Acme GmbH', 'DE') returning id`, [A])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [entityA, A]);
  engagementA = (await t.one<{ id: string }>(`insert into public.engagements (entity_id, reference, scopes, mode) values ($1, 'ECC-E-2026-0001', '{oss-returns}', 'direct') returning id`, [entityA])).id;
  // Seguimiento del alta: el encargo se envía y el personal (service_role, administrador) escribe SOLO por las funciones admin_registration_*.
  await t.asService(`select public.admin_engagement_transition($1, 'a@x.test', $2, 'sent', null)`, [ADMIN, engagementA]);
  await t.asService(`select public.admin_registration_type_set($1, 'a@x.test', $2, 'non_eu')`, [ADMIN, engagementA]);
  await t.asService(`select * from public.admin_registration_phase_set($1, 'a@x.test', $2, 'documents_received', 'done', (now() at time zone 'Europe/Madrid')::date, 'Recibidos')`, [ADMIN, engagementA]);
  await t.asService(`select public.admin_registration_item_set($1, 'a@x.test', $2, 'incorporation', 'received')`, [ADMIN, engagementA]);
  // Gestor de cuenta (D-081): tabla solo de servidor; el cliente la alcanza solo por entity_account_manager (account-manager-migration.test.ts).
  await t.db.query(`insert into public.entity_account_managers (entity_id, staff_user_id, assigned_by) values ($1, $2, $3)`, [entityA, S1, ADMIN]);
  await t.db.query(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'DE', 'vat')`, [entityA]);
  await t.db.query(`insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-1', 'filed', '2026.11-c3')`, [entityA]);
  await t.db.query(`insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2026-12-31', 'Renovar poder')`, [entityA]);
  await t.db.query(`insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used) values ($1, 'csv_generic', 'g1', $2, 10, '{2026-01}', 1, 1)`, [entityA, "b".repeat(64)]);
  await t.db.query(`insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 1, 'FR', 1000)`, [entityA]);
  await t.db.query(
    `insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'Certificado', 'vat_certificate', 'application/pdf', 10, $2, now())`,
    [entityA, "c".repeat(64)],
  );
  await t.db.query(`insert into public.service_payments (entity_id, payer_id, item_id, price_ref, amount_cents) values ($1, $2, 'alta-oss', 'prices:oss-ioss#0@D-047', 15000)`, [entityA, A]);
  await t.db.query(`insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'oss', 7)`, [entityA, A]);
  // Ofertas (*_offers.sql): solo servidor; ni quien la acepta la lee por RLS (tests/unit/offers-migration.test.ts).
  await t.db.query(
    `insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by) values ('ECC-O-2026-0001', 'ana@acme.test', 'Oferta', '[{"description":"x","quantity":1,"unit_amount_cents":100}]', 100, $1)`,
    [ADMIN],
  );
  // Usuarios de la empresa (*_team.sql): solo por funciones; ni el owner de la empresa las lee por RLS (tests/unit/team-migration.test.ts).
  await t.db.query(
    `insert into public.entity_invitations (entity_id, email_key, email_hint, role, token_hash, invited_by, expires_at) values ($1, $2, app_private.team_email_hint('d@x.test'), 'member', $3, $4, now() + interval '7 days')`,
    [entityA, "d".repeat(64), "e".repeat(64), A],
  );
  await t.db.query(`insert into public.entity_team_events (entity_id, actor_id, action, role) values ($1, $2, 'invite', 'member')`, [entityA, A]);
  await t.db.query(`insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'packaging', 'paper', 2026, 'Y', 'kg', 100)`, [entityA]);
  await t.db.query(`insert into public.products (entity_id, name, category) values ($1, 'Auriculares', 'electronics')`, [entityA]);
  // Solicitudes web (*_web_leads.sql): solo servidor; personas que aún no son clientes (tests/unit/web-leads-migration.test.ts).
  await t.db.query(`insert into public.web_leads (reference, received_at, payload) values ('ECC-20261207-0A1B2C', now(), '{"funnel":"quick","name":"Prueba"}')`);
  await t.db.query(`insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, $3)`, [entityA, A, "f".repeat(64)]);
  viesWatchA = (await t.one<{ id: string }>(`insert into public.vies_watches (entity_id, country, vat_number) values ($1, 'ES', 'B12345678') returning id`, [entityA])).id;
  await t.db.query(`insert into public.vies_watch_checks (watch_id, status) values ($1, 'active')`, [viesWatchA]);
}, 60_000);

describe("cobertura", () => {
  it("cubre todas las tablas de public y todas tienen RLS activada", async () => {
    const rows = (await t.db.query<{ relname: string; relrowsecurity: boolean }>(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`,
    )).rows;
    expect(rows.map((r) => r.relname).sort()).toEqual([...Object.keys(OWNED), ...SERVER_ONLY].sort());
    for (const r of rows) expect(r.relrowsecurity, r.relname).toBe(true);
  });

  it("los datos de prueba existen (la prueba de aislamiento no pasa por estar vacía)", async () => {
    for (const [table, q] of Object.entries(OWNED)) {
      const [sql, params] = q();
      expect((await t.db.query(sql, params)).rows.length, table).toBe(1);
    }
    for (const table of SERVER_ONLY) expect((await t.one<{ n: number }>(`select count(*)::int as n from public.${table}`)).n, table).toBeGreaterThan(0);
  });
});

describe("otro usuario autenticado no lee lo ajeno", () => {
  for (const table of Object.keys(OWNED)) {
    it(`${table}: ni otro cliente ni el admin, con aal1 ni con aal2`, async () => {
      const [sql, params] = OWNED[table]();
      for (const who of [B, ADMIN]) for (const aal of ["aal1", "aal2"] as const) expect(await t.as(who, aal, sql, params), `${table} ${who} ${aal}`).toEqual([]);
    });
  }

  it("staff: otro miembro del personal sin rol de admin tampoco ve la fila ajena (solo la suya)", async () => {
    expect(await t.as(S2, "aal2", `select user_id from public.staff where user_id = $1`, [S1])).toEqual([]);
    expect((await t.as<{ user_id: string }>(S2, "aal2", `select user_id from public.staff`)).map((r) => r.user_id)).toEqual([S2]);
  });

  for (const table of SERVER_ONLY) {
    it(`${table}: sin acceso para ningún cliente (permission denied)`, async () => {
      for (const who of [A, B, S1, ADMIN]) for (const aal of ["aal1", "aal2"] as const) {
        await expect(t.as(who, aal, `select * from public.${table}`), `${table} ${who} ${aal}`).rejects.toThrow(/permission denied/);
      }
    });
  }

  it("un anónimo no lee ninguna tabla", async () => {
    for (const table of [...Object.keys(OWNED), ...SERVER_ONLY]) {
      await expect(t.as(null, "aal1", `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
    }
  });
});

describe("otro usuario no escribe lo ajeno (IDOR)", () => {
  it("no modifica el perfil ajeno (0 filas) ni sus columnas reservadas", async () => {
    await t.as(B, "aal1", `update public.profiles set company_name = 'Hack' where id = $1`, [A]);
    expect((await t.one<{ company_name: string }>(`select company_name from public.profiles where id = $1`, [A])).company_name).toBe("Acme GmbH");
  });

  it("no abre un expediente a nombre de otro ni escribe en uno ajeno", async () => {
    await expect(t.as(B, "aal1", `insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'x')`, [A])).rejects.toThrow();
    await expect(t.as(B, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'x')`, [caseId, B])).rejects.toThrow();
    await expect(t.as(B, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'x')`, [caseId, A])).rejects.toThrow();
  });

  it("nadie se da un plan, uso ni correos desde el cliente, tampoco el propio titular", async () => {
    await expect(t.as(B, "aal1", `insert into public.subscriptions (user_id, plan) values ($1, 'control')`, [B])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal2", `update public.subscriptions set plan = 'empresa' where user_id = $1`, [A])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `insert into public.usage_counters (user_id, period, metric) values ($1, '2026-12', 'x')`, [A])).rejects.toThrow(/permission denied/);
    await expect(t.as(A, "aal1", `update public.usage_counters set value = 0`)).rejects.toThrow(/permission denied/);
  });
});
