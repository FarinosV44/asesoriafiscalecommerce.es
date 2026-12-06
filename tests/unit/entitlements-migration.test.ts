/**
 * Derechos por plan en la base de datos (unidad D3, supabase/migrations/20261207120000_app_entitlements.sql) sobre PGlite:
 *  - paridad TS ↔ SQL de TODAS las claves: los cuatro límites numéricos (`plan_limit`) y las funciones de pago
 *    (`feature_min_plan`, `plan_allows`) frente a `resolveEntitlements`, `planAllows` y `FEATURE_MIN_PLAN`;
 *  - los disparadores que hacen cumplir las funciones de pago que se escriben en la base (EPR, productos, avisos por correo,
 *    importaciones) con `plan_limit:<clave>`, por propietario de facturación y solo con `enforce_limits`;
 *  - cuenta por propietario de facturación (todas sus empresas) en las cuatro claves numéricas;
 *  - residual de D1: el tope por empresa (`entity_row_cap`) ya no corre antes de la RLS. Quien no puede escribir recibe el
 *    error de la RLS, sin saber si la empresa está llena y sin tomar su bloqueo consultivo (sonda con un espía);
 *  - reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  DB_FEATURE_GATES,
  FEATURE_MIN_PLAN,
  NUMERIC_LIMIT_KEYS,
  planAllows,
  resolveEntitlements,
  type FeatureId,
} from "@/content/plan-limits";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207120000_app_entitlements";

const ADMIN = "d3000000-0000-4000-8000-000000000001"; // administrador del despacho (acepta encargos)
const OWNER = "d3000000-0000-4000-8000-000000000002"; // propietario de facturación de la empresa A
const OUTSIDER = "d3000000-0000-4000-8000-000000000003"; // cliente de otra empresa
const ADM = "d3000000-0000-4000-8000-000000000004"; // admin de la empresa A (con su propia suscripción Control)
const VIEWER = "d3000000-0000-4000-8000-000000000005"; // viewer de la empresa A

let t: TestDb;
let seq = 100;
const uid = () => `d3100000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
let EA: string; // empresa de OWNER
let EO: string; // empresa de OUTSIDER

const setEnforce = (db: TestDb, on: boolean) => db.db.query(`update public.billing_config set enforce_limits = $1`, [on]);
const subscribe = (db: TestDb, user: string, plan: string, status = "active") =>
  db.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, $2, $3) on conflict (user_id) do update set plan = excluded.plan, status = excluded.status`, [user, plan, status]);

async function entityFor(db: TestDb, owner: string, name = "Empresa"): Promise<string> {
  const id = (await db.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
  await db.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}

let refSeq = 7000;
async function activeEngagement(db: TestDb, entity: string) {
  await db.db.query(
    `insert into public.engagements (entity_id, reference, status, scopes, mode, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, accepted_at, accepted_by, includes_app)
     values ($1, $2, 'active', '{oss-returns}', 'direct', now(), now(), now(), now(), $3, true)`,
    [entity, `ECC-E-2026-${++refSeq}`, ADMIN],
  );
}

/** Altas de cada tabla con una función de pago, como el cliente (authenticated) o como el servidor. */
const insertEpr = (db: TestDb, who: string, entity: string, category = "paper") =>
  db.as(who, "aal1", `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'packaging', $2, 2026, 'Y', 'kg', 1)`, [entity, category]);
const insertProduct = (db: TestDb, who: string, entity: string, name = "Lámpara") =>
  db.as(who, "aal1", `insert into public.products (entity_id, name, category, countries_sold) values ($1, $2, 'general', '{}')`, [entity, name]);
const insertAlert = (db: TestDb, who: string, entity: string, topic = "oss") =>
  db.as(who, "aal1", `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, $3, 7)`, [entity, who, topic]);
let shaSeq = 0;
const commitImport = (db: TestDb, entity: string, user: string) =>
  db.asService(`select * from public.sales_import_commit($1, $2, 'csv_generic', 'g1', $3, 10, '{2026-01}', 1, 1, '{}'::jsonb, '[]'::jsonb)`, [
    entity,
    user,
    (++shaSeq).toString(16).padStart(64, "0"),
  ]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, OWNER, OUTSIDER, ADM, VIEWER);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
  EA = await entityFor(t, OWNER, "Acme GmbH");
  EO = await entityFor(t, OUTSIDER, "Otra SARL");
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'viewer')`, [EA, ADM, VIEWER]);
  await subscribe(t, ADM, "control");
}, 60_000);

describe("estructura", () => {
  it("va después del cobro, de EPR, de productos y del panel de planes, y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names).toContain(MIGRATION);
    for (const before of ["20261204100000_billing", "20261206130000_epr", "20261206140000_products", "20261206160000_admin_planes"]) {
      expect(names.indexOf(MIGRATION), before).toBeGreaterThan(names.indexOf(before));
    }
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function if exists app_private\.plan_allows/);
  });

  it("las funciones nuevas no las ejecuta ningún cliente y llevan search_path fijo", async () => {
    const rows = (
      await t.db.query<{ fn: string; pub: boolean; anon: boolean; auth: boolean; svc: boolean; cfg: string[] | null }>(
        `select n.nspname || '.' || p.proname as fn,
                has_function_privilege('public', p.oid, 'execute') as pub, has_function_privilege('anon', p.oid, 'execute') as anon,
                has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('service_role', p.oid, 'execute') as svc,
                p.proconfig as cfg
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app_private' and p.proname in ('feature_min_plan', 'plan_allows', 'plan_feature_guard', 'sales_imports_plan_guard', 'entity_row_cap')`,
      )
    ).rows;
    expect(rows.map((r) => r.fn).sort()).toEqual(
      ["app_private.entity_row_cap", "app_private.feature_min_plan", "app_private.plan_allows", "app_private.plan_feature_guard", "app_private.sales_imports_plan_guard"].sort(),
    );
    for (const r of rows) {
      expect([r.pub, r.anon, r.auth, r.svc], r.fn).toEqual([false, false, false, false]);
      expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
    }
  });
});

describe("paridad TS ↔ SQL de todas las claves", () => {
  it("feature_min_plan coincide con FEATURE_MIN_PLAN en cada función; una función desconocida es un error", async () => {
    for (const [f, plan] of Object.entries(FEATURE_MIN_PLAN)) {
      expect((await t.one<{ p: string }>(`select app_private.feature_min_plan($1) as p`, [f])).p, f).toBe(plan);
    }
    expect((await t.one<{ p: string | null }>(`select app_private.feature_min_plan('asistente') as p`)).p).toBeNull();
    await expect(t.db.query(`select app_private.plan_allows($1, 'asistente')`, [OWNER])).rejects.toThrow(/plan_feature_invalid/);
    await expect(t.db.query(`select app_private.plan_allows($1, null)`, [OWNER])).rejects.toThrow(/plan_feature_invalid/);
  });

  it("las funciones que vigila la base son funciones de pago conocidas", () => {
    for (const f of DB_FEATURE_GATES) expect(FEATURE_MIN_PLAN[f], f).not.toBe("free");
    expect([...DB_FEATURE_GATES].sort()).toEqual(["avisos_correo", "csv_generico", "csv_marketplaces", "epr", "productos"]);
  });

  interface Case {
    name: string;
    subscription?: { plan: string; status: string };
    override?: { plan_override: string | null; limits?: object };
    engagement?: boolean;
  }
  const cases: Case[] = [
    { name: "Gratis" },
    { name: "Control al corriente", subscription: { plan: "control", status: "active" } },
    { name: "Control con pago pendiente", subscription: { plan: "control", status: "past_due" } },
    { name: "Empresa al corriente", subscription: { plan: "empresa", status: "active" } },
    { name: "excepción a Control", override: { plan_override: "control" } },
    { name: "excepción solo de límites", override: { plan_override: null, limits: { entities: 4, seats: null, storageMb: 300, importsPerMonth: 2 } } },
    { name: "encargo activo con la app", engagement: true },
    { name: "encargo y excepción a Empresa", engagement: true, override: { plan_override: "empresa" } },
  ];

  for (const c of cases) {
    it(`${c.name}: plan_limit de cada clave numérica y plan_allows de cada función, con y sin enforce_limits`, async () => {
      const u = uid();
      await t.users(u);
      if (c.subscription) await subscribe(t, u, c.subscription.plan, c.subscription.status);
      if (c.override) await t.db.query(`insert into public.user_plan_overrides (user_id, plan_override, limits) values ($1, $2, $3)`, [u, c.override.plan_override, JSON.stringify(c.override.limits ?? {})]);
      if (c.engagement) await activeEngagement(t, await entityFor(t, u));
      const ts = resolveEntitlements({
        subscription: c.subscription ?? null,
        override: c.override ? { plan_override: c.override.plan_override, limits: c.override.limits, expires_at: null } : null,
        engagementActive: Boolean(c.engagement),
      });
      for (const enforced of [false, true]) {
        await setEnforce(t, enforced);
        try {
          for (const k of NUMERIC_LIMIT_KEYS) {
            const v = (await t.one<{ v: string | number | null }>(`select app_private.plan_limit($1, $2) as v`, [u, k])).v;
            expect(v === null ? null : Number(v), `${k} enforced=${enforced}`).toBe(enforced ? ts.limits[k] : null);
          }
          for (const f of Object.keys(FEATURE_MIN_PLAN) as FeatureId[]) {
            const v = (await t.one<{ v: boolean }>(`select app_private.plan_allows($1, $2) as v`, [u, f])).v;
            expect(v, `${f} enforced=${enforced}`).toBe(planAllows(ts.plan, f, enforced));
          }
        } finally {
          await setEnforce(t, false);
        }
      }
    });
  }

  it("sin propietario y con enforce_limits: plan_allows falla cerrado (plan_limit sigue en null, como en U7)", async () => {
    await setEnforce(t, true);
    try {
      expect((await t.one<{ v: boolean }>(`select app_private.plan_allows(null, 'epr') as v`)).v).toBe(false);
      expect((await t.one<{ v: boolean }>(`select app_private.plan_allows(null, 'diagnostico') as v`)).v).toBe(false);
    } finally {
      await setEnforce(t, false);
    }
    expect((await t.one<{ v: boolean }>(`select app_private.plan_allows(null, 'epr') as v`)).v).toBe(true);
  });
});

describe("funciones de pago que se escriben en la base: plan_limit:<función>", () => {
  it("con enforce_limits apagado, una cuenta Gratis escribe en todo (solo topes duros)", async () => {
    await insertEpr(t, OWNER, EA, "off-1");
    await insertProduct(t, OWNER, EA, "Sin límite");
    await insertAlert(t, OWNER, EA, "349");
    await commitImport(t, EA, OWNER);
  });

  it("con enforce_limits, Gratis no da de alta EPR, productos, avisos ni importaciones; Control sí", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(t, u);
    await setEnforce(t, true);
    try {
      await expect(insertEpr(t, u, e)).rejects.toThrow(/plan_limit:epr/);
      await expect(insertProduct(t, u, e)).rejects.toThrow(/plan_limit:productos/);
      await expect(insertAlert(t, u, e)).rejects.toThrow(/plan_limit:avisos_correo/);
      // Importar: Gratis tiene 0 importaciones al mes, que salta primero.
      await expect(commitImport(t, e, u)).rejects.toThrow(/plan_limit:importsPerMonth/);
      // Aunque el admin dé cupo de importaciones a Gratis en plan_config, la importación sigue siendo de Control.
      await t.db.query(`insert into public.plan_config (plan_id, limits) values ('free', '{"importsPerMonth": 5}')`);
      try {
        await expect(commitImport(t, e, u)).rejects.toThrow(/plan_limit:csv_generico/);
        expect((await t.one<{ n: number }>(`select count(*)::int as n from public.usage_counters where user_id = $1`, [u])).n, "sin consumir cupo").toBe(0);
      } finally {
        await t.db.query(`delete from public.plan_config`);
      }
      // Nada a medias.
      for (const tbl of ["epr_quantities", "products", "deadline_alert_prefs", "sales_imports"]) {
        expect((await t.one<{ n: number }>(`select count(*)::int as n from public.${tbl} where entity_id = $1`, [e])).n, tbl).toBe(0);
      }
      await subscribe(t, u, "control");
      await insertEpr(t, u, e);
      await insertProduct(t, u, e);
      await insertAlert(t, u, e);
      await commitImport(t, e, u);
    } finally {
      await setEnforce(t, false);
    }
  });

  it("también con el servidor (service_role): el plan es de la cuenta, no de quién escribe", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(t, u);
    await setEnforce(t, true);
    try {
      await expect(t.asService(`insert into public.products (entity_id, name, category) values ($1, 'X', 'general')`, [e])).rejects.toThrow(/plan_limit:productos/);
      await expect(t.asService(`insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'other', 'x', 2026, 'Y', 'kg', 1)`, [e])).rejects.toThrow(/plan_limit:epr/);
    } finally {
      await setEnforce(t, false);
    }
  });

  it("un admin de la empresa opera con el plan del propietario de facturación, no con el suyo", async () => {
    await setEnforce(t, true);
    try {
      // ADM paga Control, pero la empresa A es de OWNER (Gratis).
      await expect(insertEpr(t, ADM, EA, "adm-1")).rejects.toThrow(/plan_limit:epr/);
      await subscribe(t, OWNER, "control");
      await insertEpr(t, ADM, EA, "adm-1");
    } finally {
      await t.db.query(`delete from public.subscriptions where user_id = $1`, [OWNER]);
      await setEnforce(t, false);
    }
  });

  it("al bajar de plan los datos se conservan: se editan y se borran, pero no hay altas nuevas (APP-DESIGN §3.4)", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(t, u);
    await subscribe(t, u, "control");
    await setEnforce(t, true);
    try {
      const [{ id }] = await t.as<{ id: string }>(u, "aal1", `insert into public.products (entity_id, name, category, countries_sold) values ($1, 'Guardado', 'general', '{}') returning id`, [e]);
      await subscribe(t, u, "control", "canceled");
      await t.as(u, "aal1", `update public.products set name = 'Editado' where id = $1`, [id]);
      await expect(insertProduct(t, u, e, "Nuevo")).rejects.toThrow(/plan_limit:productos/);
      await t.as(u, "aal1", `delete from public.products where id = $1`, [id]);
      expect((await t.one<{ n: number }>(`select count(*)::int as n from public.products where entity_id = $1`, [e])).n).toBe(0);
    } finally {
      await setEnforce(t, false);
    }
  });

  it("un encargo activo con la app incluida desbloquea las funciones de Control (D-065)", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(t, u);
    await activeEngagement(t, e);
    await setEnforce(t, true);
    try {
      await insertEpr(t, u, e);
      await insertProduct(t, u, e);
    } finally {
      await setEnforce(t, false);
    }
  });
});

describe("límites numéricos: cuenta el propietario de facturación con todas sus empresas", () => {
  it("entities, seats, storageMb e importsPerMonth en Control", async () => {
    const u = uid();
    await t.users(u);
    await t.db.query(`update public.profiles set privacy_accepted_at = now() where id = $1`, [u]);
    await subscribe(t, u, "control");
    await setEnforce(t, true);
    try {
      // entities = 2
      const e1 = (await t.as<{ id: string }>(u, "aal1", `select public.create_entity('Una', 'DE', null) as id`))[0].id;
      const e2 = (await t.as<{ id: string }>(u, "aal1", `select public.create_entity('Dos', 'FR', null) as id`))[0].id;
      await expect(t.as(u, "aal1", `select public.create_entity('Tres', 'IT', null)`)).rejects.toThrow(/plan_limit:entities/);
      // seats = 3 usuarios distintos entre las dos empresas (el propietario cuenta).
      const [m1, m2, m3] = [uid(), uid(), uid()];
      await t.users(m1, m2, m3);
      await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [e1, m1]);
      await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [e2, m2]);
      await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [e2, m1]); // ya cuenta
      await expect(t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [e1, m3])).rejects.toThrow(/plan_limit:seats/);
      // storageMb, sumando los documentos de las dos empresas. Un documento pesa 10 MB como mucho: para no subir 205, la
      // cuenta Control lleva una excepción solo de almacenamiento (20 MB); el resto de claves siguen siendo las de Control.
      expect(Number((await t.one<{ v: string }>(`select app_private.plan_limit($1, 'storageMb') as v`, [u])).v)).toBe(2048);
      await t.db.query(`insert into public.user_plan_overrides (user_id, limits) values ($1, '{"storageMb": 20}')`, [u]);
      const doc = (entity: string, bytes: number, sha: string) =>
        t.asService(`insert into public.documents (entity_id, storage_path, title, category, mime_type, size_bytes, sha256, verified_at) values ($1::uuid, $1::text || '/' || gen_random_uuid() || '.pdf', 'D', 'other', 'application/pdf', $2, $3, now())`, [entity, bytes, sha]);
      await doc(e1, 10 * 1048576, "a".repeat(64));
      await doc(e2, 10 * 1048576, "b".repeat(64));
      await expect(doc(e2, 1, "c".repeat(64))).rejects.toThrow(/plan_limit:storageMb/);
      // importsPerMonth = 20 por cuenta: el cupo gastado en una empresa vale para la otra.
      const month = (await t.one<{ m: string }>(`select to_char(now() at time zone 'Europe/Madrid', 'YYYY-MM') as m`)).m;
      await t.db.query(`insert into public.usage_counters (user_id, period, metric, value) values ($1, $2, 'sales_imports', 19)`, [u, month]);
      await commitImport(t, e1, u);
      await expect(commitImport(t, e2, u)).rejects.toThrow(/plan_limit:importsPerMonth/);
    } finally {
      await setEnforce(t, false);
    }
  }, 60_000);
});

/** Altas de cliente en cada tabla con tope por empresa. sales_imports no tiene INSERT de cliente (solo sales_import_commit). */
const CAP_TABLES: Record<string, { cap: number; insert: string }> = {
  country_registrations: { cap: 200, insert: `insert into public.country_registrations (entity_id, country, kind) values ($1, 'FR', 'vat')` },
  deadline_marks: { cap: 2000, insert: `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, '303-9999', 'filed', '2026.11-c3')` },
  custom_deadlines: { cap: 200, insert: `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, current_date, 'Recordatorio')` },
  sales_imports: { cap: 1000, insert: `insert into public.sales_imports (entity_id, source, parser_version, file_sha256, file_bytes, periods, rows_read, rows_used) values ($1, 'csv_generic', 'g1', repeat('e', 64), 1, '{2026-01}', 1, 1)` },
  oss_sales: { cap: 5000, insert: `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 1, 'FR', 1)` },
  epr_quantities: { cap: 5000, insert: `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'other', 'sonda', 2026, 'Y', 'kg', 1)` },
  products: { cap: 2000, insert: `insert into public.products (entity_id, name, category) values ($1, 'Sonda', 'general')` },
};
const RLS_REJECT = /row-level security|permission denied/;

describe("residual de D1: el tope por empresa no corre antes de la RLS", () => {
  it("todos los disparadores de topes y de funciones de pago son AFTER INSERT FOR EACH STATEMENT", async () => {
    const rows = (
      await t.db.query<{ rel: string; tgname: string; fn: string; row: boolean; before: boolean; insert: boolean; def: string }>(
        `select tg.tgrelid::regclass::text as rel, tg.tgname, p.proname as fn,
                (tg.tgtype & 1) <> 0 as row, (tg.tgtype & 2) <> 0 as before, (tg.tgtype & 4) <> 0 as insert, pg_get_triggerdef(tg.oid) as def
           from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid join pg_namespace n on n.oid = p.pronamespace
          where not tg.tgisinternal and n.nspname = 'app_private' and p.proname in ('entity_row_cap', 'plan_feature_guard', 'sales_imports_plan_guard')
          order by 1, 2`,
      )
    ).rows;
    const caps = rows.filter((r) => r.fn === "entity_row_cap");
    expect(caps.map((r) => r.rel.replace(/^public\./, "")).sort()).toEqual(Object.keys(CAP_TABLES).sort());
    for (const r of caps) expect(r.def, r.tgname).toContain(`entity_row_cap('${CAP_TABLES[r.rel.replace(/^public\./, "")].cap}')`);
    const gates = rows.filter((r) => r.fn !== "entity_row_cap");
    expect(gates.map((r) => `${r.rel.replace(/^public\./, "")}:${r.fn}`).sort()).toEqual(
      ["deadline_alert_prefs:plan_feature_guard", "epr_quantities:plan_feature_guard", "products:plan_feature_guard", "sales_imports:sales_imports_plan_guard"].sort(),
    );
    for (const r of rows) expect({ t: r.tgname, row: r.row, before: r.before, insert: r.insert }).toEqual({ t: r.tgname, row: false, before: false, insert: true });
  });

  it("quien no es de la empresa recibe el mismo error de la RLS esté la empresa llena o vacía", async () => {
    // Una empresa con su tope de recordatorios lleno y otra vacía, del mismo propietario.
    const u = uid();
    await t.users(u);
    const eFull = await entityFor(t, u, "Llena");
    const eEmpty = await entityFor(t, u, "Vacía");
    await t.asService(`insert into public.custom_deadlines (entity_id, due_on, title) select $1, current_date + i, 'R' || i from generate_series(1, 200) i`, [eFull]);
    const errorOf = async (who: string, entity: string) => {
      try {
        await t.as(who, "aal1", CAP_TABLES.custom_deadlines.insert, [entity]);
        return "sin error";
      } catch (e) {
        return String((e as Error).message).replaceAll(entity, "<entidad>");
      }
    };
    const onFull = await errorOf(OUTSIDER, eFull);
    expect(onFull).toMatch(RLS_REJECT);
    expect(onFull).not.toMatch(/hard_limit/);
    expect(onFull).toBe(await errorOf(OUTSIDER, eEmpty));
    // Un viewer de la empresa tampoco escribe: mismo error de la RLS, aunque él sí puede leer cuántas filas hay.
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'viewer')`, [eFull, VIEWER]);
    expect(await errorOf(VIEWER, eFull)).toMatch(RLS_REJECT);
    // El propietario sí llega al tope.
    await expect(t.as(u, "aal1", CAP_TABLES.custom_deadlines.insert, [eFull])).rejects.toThrow(/hard_limit:custom_deadlines/);
  });

  it("con enforce_limits, quien no es de la empresa no averigua el plan del propietario: error de la RLS, no plan_limit", async () => {
    await setEnforce(t, true);
    try {
      for (const ins of [() => insertEpr(t, OUTSIDER, EA, "sonda"), () => insertProduct(t, OUTSIDER, EA, "Sonda")]) {
        const err = await ins().then(
          () => "sin error",
          (e: Error) => e.message,
        );
        expect(err).toMatch(RLS_REJECT);
        expect(err).not.toMatch(/plan_limit/);
      }
      // En sus propias filas de avisos, con una empresa ajena: tampoco.
      const err = await insertAlert(t, OUTSIDER, EA).then(
        () => "sin error",
        (e: Error) => e.message,
      );
      expect(err).toMatch(RLS_REJECT);
    } finally {
      await setEnforce(t, false);
    }
  });

  it("sonda con espía: para quien no es de la empresa el tope ni siquiera se ejecuta (no toma el bloqueo consultivo)", async () => {
    // Base propia: aquí se sustituyen las funciones de los disparadores por espías que fallan con un mensaje propio.
    const spy = await createTestDb();
    await spy.users(OWNER, OUTSIDER);
    const ownEntity = await entityFor(spy, OWNER);
    await entityFor(spy, OUTSIDER);
    await spy.db.exec(`
      create or replace function app_private.entity_row_cap() returns trigger
      language plpgsql security definer set search_path = public, pg_temp as $$ begin raise exception 'cap_fired:%', tg_table_name; end $$;`);
    for (const [table, { insert }] of Object.entries(CAP_TABLES)) {
      // Quien no es de la empresa: la RLS (o la falta de GRANT) responde antes que cualquier código del tope.
      const err = await spy.as(OUTSIDER, "aal1", insert, [ownEntity]).then(
        () => "sin error",
        (e: Error) => e.message,
      );
      expect(err, `${table}: fuera de la empresa`).toMatch(RLS_REJECT);
      expect(err, `${table}: fuera de la empresa`).not.toMatch(/cap_fired/);
      // El espía está bien enganchado: el propietario (o el servidor, en sales_imports) sí llega a él.
      const own = table === "sales_imports" ? spy.db.query(insert, [ownEntity]) : spy.as(OWNER, "aal1", insert, [ownEntity]);
      await expect(own, `${table}: propietario`).rejects.toThrow(new RegExp(`cap_fired:${table}`));
    }
  }, 60_000);

  it("el tope y la guarda de plan se niegan a funcionar como BEFORE o FOR EACH ROW (una migración futura no puede reabrir la fuga)", async () => {
    const db = await createTestDb();
    await db.users(OWNER);
    const e = await entityFor(db, OWNER);
    await db.db.exec(`create table public.zz_sonda (id serial primary key, entity_id uuid not null)`);
    await db.db.exec(`create trigger zz_sonda_cap before insert on public.zz_sonda for each row execute function app_private.entity_row_cap('5')`);
    await expect(db.db.query(`insert into public.zz_sonda (entity_id) values ($1)`, [e])).rejects.toThrow(/after_statement_only/);
    await db.db.exec(`drop trigger zz_sonda_cap on public.zz_sonda`);
    await db.db.exec(`create trigger zz_sonda_plan after insert on public.zz_sonda for each row execute function app_private.plan_feature_guard('epr')`);
    await expect(db.db.query(`insert into public.zz_sonda (entity_id) values ($1)`, [e])).rejects.toThrow(/after_statement_only/);
  }, 60_000);

  it("el tope sigue valiendo en un INSERT de muchas filas y repartido entre empresas en la misma sentencia", async () => {
    const u = uid();
    await t.users(u);
    const a = await entityFor(t, u, "A");
    const b = await entityFor(t, u, "B");
    await expect(
      t.asService(`insert into public.custom_deadlines (entity_id, due_on, title) select case when i % 2 = 0 then $1::uuid else $2::uuid end, current_date + i, 'R' || i from generate_series(1, 402) i`, [a, b]),
    ).rejects.toThrow(/hard_limit:custom_deadlines/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.custom_deadlines where entity_id in ($1, $2)`, [a, b])).n).toBe(0);
    await t.asService(`insert into public.custom_deadlines (entity_id, due_on, title) select case when i % 2 = 0 then $1::uuid else $2::uuid end, current_date + i, 'R' || i from generate_series(1, 400) i`, [a, b]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.custom_deadlines where entity_id in ($1, $2)`, [a, b])).n).toBe(400);
  });
});

/** Mensaje de error (o «sin error») con los identificadores dados cambiados por marcadores: para comparar dos respuestas. */
const errorText = async (p: Promise<unknown>, ids: string[] = []) =>
  p.then(
    () => "sin error",
    (e: Error) => ids.reduce((m, id, i) => m.replaceAll(id, `<id${i}>`), String(e.message)),
  );

describe("auditoría de seguridad de D3 (7d204f6)", () => {
  it("1. todo plan que admiten los CHECK de la base tiene rango y límites por defecto", async () => {
    const rows = (
      await t.db.query<{ rel: string; col: string; def: string }>(
        `select c.conrelid::regclass::text as rel, a.attname as col, pg_get_constraintdef(c.oid) as def
           from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
          where c.contype = 'c' and c.connamespace = 'public'::regnamespace
            and a.attname in ('plan', 'pending_plan', 'plan_override', 'plan_id', 'grants_plan')`,
      )
    ).rows;
    const plans = new Set(rows.flatMap((r) => [...r.def.matchAll(/'([a-z_]+)'::text/g)].map((m) => m[1])));
    expect(rows.map((r) => `${r.rel}.${r.col}`)).toEqual(expect.arrayContaining(["subscriptions.plan", "user_plan_overrides.plan_override", "plan_config.plan_id"]));
    expect([...plans].sort()).toEqual(["control", "empresa", "free"]);
    for (const p of plans) {
      const r = await t.one<{ rank: number | null; lim: unknown }>(`select app_private.plan_rank($1) as rank, app_private.plan_default_limits($1) as lim`, [p]);
      expect(r.rank, p).not.toBeNull();
      expect(r.lim, p).not.toBeNull();
    }
  });

  it("1. un plan que la base no conoce falla cerrado: plan_allows false (nunca null), guardas plan_limit:<función> y plan_limit 0", async () => {
    const u = uid();
    await t.users(u);
    const e = await entityFor(t, u);
    const original = (await t.one<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'subscriptions_plan_check'`)).def;
    // Lo que haría una migración futura que añade un plan al CHECK y olvida plan_rank y plan_default_limits.
    await t.db.exec(`alter table public.subscriptions drop constraint subscriptions_plan_check;
                     alter table public.subscriptions add constraint subscriptions_plan_check check (plan in ('free', 'control', 'empresa', 'starter'));`);
    await subscribe(t, u, "starter");
    await setEnforce(t, true);
    try {
      for (const f of Object.keys(FEATURE_MIN_PLAN)) {
        expect((await t.one<{ v: boolean | null }>(`select app_private.plan_allows($1, $2) as v`, [u, f])).v, f).toBe(false);
      }
      await expect(insertEpr(t, u, e)).rejects.toThrow(/plan_limit:epr/);
      await expect(insertProduct(t, u, e)).rejects.toThrow(/plan_limit:productos/);
      for (const k of NUMERIC_LIMIT_KEYS) expect(Number((await t.one<{ v: string | null }>(`select app_private.plan_limit($1, $2) as v`, [u, k])).v), k).toBe(0);
    } finally {
      await setEnforce(t, false);
      await t.db.query(`delete from public.subscriptions where user_id = $1`, [u]);
      await t.db.exec(`alter table public.subscriptions drop constraint subscriptions_plan_check; alter table public.subscriptions add constraint subscriptions_plan_check ${original};`);
    }
    // Con enforce_limits apagado sigue todo abierto.
    expect((await t.one<{ v: boolean }>(`select app_private.plan_allows($1, 'epr') as v`, [u])).v).toBe(true);
  });

  const MOVABLE = ["country_registrations", "deadline_marks", "custom_deadlines", "sales_imports", "oss_sales", "epr_quantities", "products", "deadline_alert_prefs", "documents"];

  it("2. nadie cambia entity_id en las tablas con tope o guarda de plan (ni el servidor): no se mueven filas a otra empresa", async () => {
    for (const tbl of MOVABLE) {
      for (const role of ["authenticated", "service_role"]) {
        const ok = (await t.one<{ ok: boolean }>(`select has_column_privilege($1, $2, 'entity_id', 'UPDATE') as ok`, [role, `public.${tbl}`])).ok;
        expect(ok, `${role} UPDATE(entity_id) en ${tbl}`).toBe(false);
      }
    }
    const u = uid();
    await t.users(u);
    const [a, b] = [await entityFor(t, u, "A"), await entityFor(t, u, "B")];
    await t.asService(`insert into public.custom_deadlines (entity_id, due_on, title) select $1, current_date, 'B' || i from generate_series(1, 3) i`, [b]);
    await expect(t.asService(`update public.custom_deadlines set entity_id = $1 where entity_id = $2`, [a, b])).rejects.toThrow(/permission denied/);
    // El resto de columnas que el servidor ya escribía siguen disponibles.
    await t.asService(`update public.custom_deadlines set title = 'Renombrado' where entity_id = $1`, [b]);
    for (const tbl of MOVABLE.filter((x) => x !== "sales_imports")) {
      // Todas las columnas salvo entity_id (GRANT por columnas en lugar del de tabla).
      const missing = await t.one<{ cols: string[] | null }>(
        `select array_agg(column_name::text order by column_name) as cols from information_schema.columns
          where table_schema = 'public' and table_name = $1 and column_name <> 'entity_id' and not has_column_privilege('service_role', $2, column_name, 'UPDATE')`,
        [tbl, `public.${tbl}`],
      );
      expect(missing.cols, `service_role sigue actualizando el resto de columnas de ${tbl}`).toBeNull();
    }
  });

  describe("3. disparadores anteriores que corrían antes de la RLS", () => {
    let RA: string;
    let RO: string;
    let BUSY: string;
    let STRANGER: string;
    beforeAll(async () => {
      RA = (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'IT', 'vat') returning id`, [EA])).id;
      RO = (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'IT', 'vat') returning id`, [EO])).id;
      [BUSY, STRANGER] = [uid(), uid()];
      await t.users(BUSY, STRANGER);
      const c = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'Ocupado') returning id`, [BUSY])).id;
      await t.db.query(`insert into public.case_messages (case_id, author_id, body) select $1, $2, 'm' || i from generate_series(1, 20) i`, [c, BUSY]);
    });

    it("ninguno es ya BEFORE ROW salvo el límite de mensajes, que sale antes si el autor no es quien escribe", async () => {
      const rows = (
        await t.db.query<{ tgname: string; before: boolean }>(
          `select tg.tgname, (tg.tgtype & 2) <> 0 as before from pg_trigger tg join pg_proc p on p.oid = tg.tgfoid
            where not tg.tgisinternal and p.proname in ('same_entity_refs', 'cases_domain_guard', 'country_registrations_guard') order by 1`,
        )
      ).rows;
      expect(rows.map((r) => r.tgname)).toEqual(["cases_domain_guard", "country_registrations_guard", "custom_deadlines_refs", "documents_refs", "oss_sales_refs", "service_payments_refs"]);
      for (const r of rows) expect(r.before, r.tgname).toBe(false);
    });

    it("same_entity_refs: quien no es de la empresa no averigua de quién es un registro (mismo error de la RLS)", async () => {
      const ins = (reg: string) => errorText(t.as(OUTSIDER, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title, registration_id) values ($1, current_date, 'x', $2)`, [EA, reg]), [reg]);
      const inA = await ins(RA);
      expect(inA).toMatch(RLS_REJECT);
      expect(await ins(RO)).toBe(inA);
      expect(await ins("00000000-0000-4000-8000-00000000abcd")).toBe(inA);
      // Quien sí escribe sigue sin poder enlazar un registro de otra empresa.
      await expect(t.as(OWNER, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title, registration_id) values ($1, current_date, 'x', $2)`, [EA, RO])).rejects.toThrow(/cross_entity_reference:registration_id/);
    });

    it("cases_domain_guard: quien no es de la empresa no averigua si alguien es miembro (mismo error de la RLS)", async () => {
      const ins = (client: string) => errorText(t.as(OUTSIDER, "aal1", `insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'sonda')`, [client, EA]), [client]);
      const member = await ins(ADM);
      expect(member).toMatch(RLS_REJECT);
      expect(await ins(STRANGER)).toBe(member);
      // El servidor sigue sin poder abrir un expediente de una empresa para quien no es miembro.
      await expect(t.asService(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'x')`, [STRANGER, EA])).rejects.toThrow(/case_client_not_member/);
    });

    it("case_messages_client_limit: nadie averigua cuántos mensajes escribió otro ni toma su bloqueo (sale antes de contar)", async () => {
      const ins = (author: string) =>
        errorText(t.as(OUTSIDER, "aal1", `insert into public.case_messages (case_id, author_id, body) values ('00000000-0000-4000-8000-0000000000ff', $1, 'sonda')`, [author]), [author]);
      const busy = await ins(BUSY);
      // Si el disparador hubiera pasado del primer `if`, habría tomado el bloqueo 7002 del autor y fallado con message_rate_limit.
      expect(busy).toMatch(RLS_REJECT);
      expect(busy).not.toMatch(/message_rate_limit/);
      expect(await ins(STRANGER)).toBe(busy);
      // El límite propio sigue: el autor ocupado no escribe más en su expediente.
      const c = (await t.one<{ id: string }>(`select id from public.cases where client_id = $1`, [BUSY])).id;
      await expect(t.as(BUSY, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'otro')`, [c, BUSY])).rejects.toThrow(/message_rate_limit/);
    });

    it("country_registrations_guard: la misma respuesta para una empresa ajena y para una que no existe", async () => {
      const ins = (entity: string) => errorText(t.as(OUTSIDER, "aal1", `insert into public.country_registrations (entity_id, country, kind, representative) values ($1, 'ES', 'vat', 'ecc')`, [entity]), [entity]);
      const a = await ins(EA);
      expect(a).toBe(await ins("00000000-0000-4000-8000-00000000beef"));
      expect(a).not.toMatch(/registration_capability_not_confirmed|cross_entity_reference/);
    });
  });
});

describe("reversión", () => {
  const snapshot = async (db: TestDb) => ({
    triggers: (await db.db.query(`select tgrelid::regclass::text as rel, tgname, pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal order by 1, 2`)).rows,
    columnGrants: (
      await db.db.query(
        `select grantee, table_name, column_name, privilege_type from information_schema.column_privileges
          where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role') order by 1, 2, 3, 4`,
      )
    ).rows,
    tableGrants: (await db.db.query(`select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3`)).rows,
    functions: (
      await db.db.query(
        `select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args, replace(p.prosrc, chr(13), '') as prosrc, p.prosecdef, p.proconfig::text as cfg,
                has_function_privilege('authenticated', p.oid, 'execute') as auth
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private') order by 1, 2, 3`,
      )
    ).rows,
  });

  it("deja el esquema exactamente como sin esta migración y se puede volver a aplicar", async () => {
    const base = await createTestDb({ migrate: false });
    for (const f of migrationFiles().filter((f) => !f.includes(MIGRATION))) await base.db.exec(readSql(f));
    const expected = await snapshot(base);

    const db = await createTestDb();
    await db.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    expect(await snapshot(db)).toEqual(expected);
    await db.db.exec(readSql(migrationFiles().find((f) => f.includes(MIGRATION))!));
    expect(await snapshot(db)).toEqual(await snapshot(await createTestDb()));
  }, 120_000);
});
