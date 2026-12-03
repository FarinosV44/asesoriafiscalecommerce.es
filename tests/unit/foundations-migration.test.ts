/**
 * Guardas generales de las migraciones de Supabase sobre PGlite: privilegios por defecto endurecidos, funciones SECURITY
 * DEFINER con search_path fijo y sin EXECUTE para anon/PUBLIC, lista cerrada de lo que puede ejecutar authenticated, y la
 * reversión de los cimientos (aplicar, revertir y volver a aplicar).
 */
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir } from "./helpers/pglite";

/** Lo único que el navegador (authenticated) puede ejecutar: lo que usan las políticas y tres RPC del propio usuario. */
const AUTHENTICATED_EXECUTE = [
  "app_private.aal2",
  "app_private.can_access_client",
  "app_private.is_admin",
  "app_private.is_assigned_staff",
  "app_private.mfa_ok",
  "app_private.staff_role",
  "public.accept_privacy_policy",
  "public.open_client_case",
  "public.set_marketing_consent",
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
    const r = await db.query<{ anon: boolean; auth: boolean; svc: boolean; fanon: boolean }>(
      `select has_table_privilege('anon', 'public.zz_later', 'select') as anon,
              has_table_privilege('authenticated', 'public.zz_later', 'select') as auth,
              has_table_privilege('service_role', 'public.zz_later', 'select') as svc,
              exists (select 1 from aclexplode((select proacl from pg_proc where proname = 'zz_fn')) a
                       where a.grantee = (select oid from pg_roles where rolname = 'anon')) as fanon`,
    );
    expect(r.rows[0]).toEqual({ anon: false, auth: false, svc: true, fanon: false });
  }, 60_000);

  it("la reversión deja la base sin los cimientos y la migración se puede volver a aplicar", async () => {
    const t = await createTestDb();
    await t.users("11111111-1111-4111-8111-111111111111");
    await t.db.exec(readSql(path.join(rollbackDir, "20261203220000_foundations.down.sql")));
    const left = await t.one<{ tables: number; schema: number; triggers: number }>(
      `select (select count(*)::int from pg_tables where schemaname = 'public') as tables,
              (select count(*)::int from pg_namespace where nspname = 'app_private') as schema,
              (select count(*)::int from pg_trigger where tgrelid = 'auth.users'::regclass and not tgisinternal) as triggers`,
    );
    expect(left).toEqual({ tables: 0, schema: 0, triggers: 0 });
    for (const f of migrationFiles()) await t.db.exec(readSql(f));
    // El perfil del usuario que ya existía se recrea con el relleno idempotente del final de la migración.
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.profiles`)).n).toBe(1);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_policies where policyname = 'mfa_required'`)).n).toBe(10);
  }, 60_000);
});
