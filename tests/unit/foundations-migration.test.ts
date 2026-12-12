/**
 * Guardas generales de las migraciones de Supabase sobre PGlite: privilegios por defecto endurecidos, funciones SECURITY
 * DEFINER con search_path fijo y sin EXECUTE para anon/PUBLIC, lista cerrada de lo que puede ejecutar authenticated, y la
 * reversión de todas las migraciones en orden inverso (aplicar, revertir y volver a aplicar). La reversión del dominio
 * por separado, comparada con el esquema de los cimientos, está en app-domain-migration.test.ts.
 */
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir } from "./helpers/pglite";
import { seedUserData } from "./helpers/seed-user";

/**
 * Lo único que el navegador (authenticated) puede ejecutar: lo que llaman las políticas (también las de storage.objects)
 * y las RPC del propio usuario. Desde D1 (*_app_domain.sql), las de pertenencia a la entidad y las de empresas.
 */
const AUTHENTICATED_EXECUTE = [
  "app_private.can_access_client",
  "app_private.can_edit_entity",
  "app_private.is_assigned_staff",
  "app_private.is_reserved_provider_name",
  "app_private.mfa_ok",
  "app_private.my_accessible_entity_ids",
  "app_private.my_entity_ids",
  "app_private.not_anonymous",
  "app_private.terms_ok", // LEGAL-2: la evalúan las políticas terms_required_*
  "public.accept_privacy_policy",
  "public.accept_terms",
  "public.create_entity",
  "public.delete_entity",
  "public.document_delete",
  "public.document_delete_begin",
  "public.entity_account_manager", // CONTROL-INCLUDED (D-081): gestor de cuenta del plan Empresa, nombre y credencial
  "public.entity_contacts",
  "public.entity_entitlements",
  "public.my_entitlements",
  "public.open_client_case",
  "public.set_marketing_consent",
  // Usuarios de la empresa (TEAM, *_team.sql).
  "public.team_accept",
  "public.team_change_role",
  "public.team_invite",
  "public.team_leave",
  "public.team_list",
  "public.team_remove_member",
  "public.team_revoke_invitation",
  // Vigilancia de números de IVA en el VIES (20261208170000_vies_watch.sql): alta y baja por el propio usuario, con MFA y sobre su entidad.
  "public.vies_watch_add",
  "public.vies_watch_remove",
];

describe("migraciones de Supabase", () => {
  // Base compartida para las comprobaciones de solo lectura (las que modifican el esquema crean la suya).
  let db: PGlite;
  beforeAll(async () => {
    db = (await createTestDb()).db;
  }, 60_000);

  it("el directorio solo tiene la migración consolidada de cimientos y nombres con marca de tiempo", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
    expect(names[0]).toBe("20261203220000_foundations.sql");
  });

  it("todas las funciones SECURITY DEFINER fijan search_path y ninguna es ejecutable por PUBLIC o anon", async () => {
    const rows = (await db.query<{ fn: string; cfg: string[] | null; anon: boolean; pub: boolean }>(
      `select n.nspname || '.' || p.proname as fn, p.proconfig as cfg,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'app_private') and p.prosecdef`,
    )).rows;
    expect(rows.length).toBeGreaterThan(15);
    for (const r of rows) {
      expect(r.cfg?.some((c) => c.startsWith("search_path=")), `${r.fn} search_path`).toBe(true);
      expect(r.anon, `${r.fn} anon`).toBe(false);
      expect(r.pub, `${r.fn} PUBLIC`).toBe(false);
    }
  });

  it("authenticated solo ejecuta la lista cerrada de funciones", async () => {
    const rows = (await db.query<{ fn: string }>(
      `select distinct n.nspname || '.' || p.proname as fn
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('public', 'app_private') and has_function_privilege('authenticated', p.oid, 'execute')
        order by 1`,
    )).rows;
    expect(rows.map((r) => r.fn)).toEqual(AUTHENTICATED_EXECUTE);
  });

  it("anon no tiene privilegios sobre ninguna tabla ni función de public", async () => {
    const tables = (await db.query<{ t: string }>(
      `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('r', 'p')
          and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
               or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))`,
    )).rows;
    expect(tables).toEqual([]);
  });

  it("lo que se cree después en public ya no nace con privilegios para anon ni authenticated", async () => {
    const { db } = await createTestDb();
    await db.exec(`create table public.zz_later (id int primary key); create function public.zz_fn() returns int language sql as $$ select 1 $$;`);
    // Privilegio EFECTIVO (has_*_privilege), no solo la entrada explícita de la ACL: incluye lo heredado de PUBLIC.
    const r = await db.query<{ anon: boolean; auth: boolean; svc: boolean; fanon: boolean; fauth: boolean }>(
      `select has_table_privilege('anon', 'public.zz_later', 'select') as anon,
              has_table_privilege('authenticated', 'public.zz_later', 'select') as auth,
              has_table_privilege('service_role', 'public.zz_later', 'select') as svc,
              has_function_privilege('anon', 'public.zz_fn()', 'execute') as fanon,
              has_function_privilege('authenticated', 'public.zz_fn()', 'execute') as fauth`,
    );
    expect(r.rows[0]).toEqual({ anon: false, auth: false, svc: true, fanon: false, fauth: false });
    // Y de verdad: anon no puede llamarla.
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`set local role anon`);
        await tx.query(`select public.zz_fn()`);
      }),
    ).rejects.toThrow(/permission denied/);
  }, 60_000);

  it("no instala extensiones (pgcrypto no hace falta: gen_random_uuid es del núcleo)", async () => {
    const r = await db.query<{ extname: string }>(`select extname from pg_extension where extname <> 'plpgsql'`);
    expect(r.rows).toEqual([]);
  });

  it("el sembrado de datos de un titular (para las pruebas de derechos de datos) encaja con el esquema", async () => {
    const t = await createTestDb();
    const U = "12121212-1212-4212-8212-121212121212";
    await t.users(U);
    await seedUserData(t.db, U, "DE811907980");
    const n = await t.one(
      `select (select count(*)::int from public.cases where client_id = $1) as cases,
              (select count(*)::int from public.case_messages where author_id = $1) as messages,
              (select plan from public.subscriptions where user_id = $1) as plan,
              (select count(*)::int from public.usage_counters where user_id = $1) as usage,
              (select count(*)::int from public.email_log where user_id = $1) as emails,
              (select vat_number from public.profiles where id = $1) as vat,
              (select count(*)::int from public.entities e join public.entity_members m on m.entity_id = e.id
                where e.billing_owner_id = $1 and m.user_id = $1 and m.role = 'owner') as entities,
              (select count(*)::int from public.cases c join public.entities e on e.id = c.entity_id where e.billing_owner_id = $1) as entity_cases,
              (select count(*)::int from public.country_registrations r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.deadline_marks r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.custom_deadlines r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.oss_sales r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.documents r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.service_payments r where r.payer_id = $1)
                + (select count(*)::int from public.deadline_alert_prefs r where r.user_id = $1)
                + (select count(*)::int from public.calendar_feed_tokens r where r.user_id = $1)
                + (select count(*)::int from public.epr_quantities r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.products r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.sales_imports r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1)
                + (select count(*)::int from public.engagements r join public.entities e on e.id = r.entity_id where e.billing_owner_id = $1) as domain_rows`,
      [U],
    );
    // 2 registros (IVA y persona responsable de GPSR), marca, plazo propio, venta, documento, pago, aviso, enlace .ics, cantidad EPR,
    // producto, importación y encargo.
    expect(n).toEqual({ cases: 1, messages: 1, plan: "control", usage: 1, emails: 1, vat: "DE811907980", entities: 1, entity_cases: 1, domain_rows: 13 });
  }, 60_000);

  it("F7: el sembrado cubre TODA tabla pública con entity_id o created_by (una tabla nueva sin sembrar rompe esta prueba)", async () => {
    const t = await createTestDb();
    const U = "13131313-1313-4313-8313-131313131313";
    await t.users(U);
    await seedUserData(t.db, U, "DE811907980");
    const tables = (
      await t.db.query<{ table_name: string }>(
        `select distinct c.table_name from information_schema.columns c
           join information_schema.tables tt on tt.table_schema = c.table_schema and tt.table_name = c.table_name and tt.table_type = 'BASE TABLE'
          where c.table_schema = 'public' and c.column_name in ('entity_id', 'created_by') order by 1`,
      )
    ).rows.map((r) => r.table_name);
    // Las nuevas unidades deben estar en la lista: si el esquema las pierde, la prueba también falla.
    expect(tables).toEqual(expect.arrayContaining(["epr_quantities", "products", "country_registrations", "documents", "oss_sales", "custom_deadlines"]));
    const empty: string[] = [];
    for (const name of tables) {
      const n = (await t.one<{ n: number }>(`select count(*)::int as n from public.${name}`)).n;
      if (n === 0) empty.push(name);
    }
    expect(empty, `tablas con entity_id o created_by sin filas en el sembrado (añádelas a tests/unit/helpers/seed-user.ts): ${empty.join(", ")}`).toEqual([]);
  }, 60_000);

  it("la reversión deja la base sin los cimientos y la migración se puede volver a aplicar", async () => {
    const t = await createTestDb();
    await t.users("11111111-1111-4111-8111-111111111111");
    const policies = async () => (await t.one<{ n: number }>(`select count(*)::int as n from pg_policies where policyname = 'mfa_required'`)).n;
    const before = await policies();
    expect(before).toBeGreaterThanOrEqual(10);
    // Cada migración tiene su reversión; se revierten en orden inverso (la de dominio antes que la de cimientos). El
    // bucket del dominio se borra antes, como haría la API de Storage (la reversión lo exige).
    await t.db.query(`delete from storage.buckets where id = 'entity-documents'`);
    for (const f of [...migrationFiles()].reverse()) {
      await t.db.exec(readSql(path.join(rollbackDir, path.basename(f).replace(/\.sql$/, ".down.sql"))));
    }
    const left = await t.one<{ tables: number; schema: number; triggers: number; storage: number; buckets: number }>(
      `select (select count(*)::int from pg_tables where schemaname = 'public') as tables,
              (select count(*)::int from pg_namespace where nspname = 'app_private') as schema,
              (select count(*)::int from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) as triggers,
              (select count(*)::int from pg_policies where schemaname = 'storage') as storage,
              (select count(*)::int from storage.buckets) as buckets`,
    );
    expect(left).toEqual({ tables: 0, schema: 0, triggers: 0, storage: 0, buckets: 0 });
    for (const f of migrationFiles()) await t.db.exec(readSql(f));
    // El perfil del usuario que ya existía se recrea con el relleno idempotente del final de la migración.
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.profiles`)).n).toBe(1);
    expect(await policies()).toBe(before);
  }, 60_000);
});
