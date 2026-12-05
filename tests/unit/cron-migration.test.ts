/**
 * Migración de la concesión del mantenimiento (unidad CRON): 20261205130000_cron.sql sobre PGlite. Reserva atómica con
 * caducidad, liberación, exigencia del rol service_role, privilegios mínimos y reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const acquire = (t: TestDb, name = "housekeeping", ttl = 360) => t.asService<{ ok: boolean }>(`select public.cron_lease_acquire($1, $2) as ok`, [name, ttl]).then((r) => r[0]!.ok);

describe("migración cron: concesión (lease)", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  }, 60_000);

  it("la migración existe, con marca de tiempo posterior a los cimientos (y a 20261205120000 de U8)", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain("20261205130000_cron.sql");
    expect(names.indexOf("20261205130000_cron.sql")).toBeGreaterThan(names.indexOf("20261203220000_foundations.sql"));
  });

  it("la primera reserva se concede; la segunda, con la concesión vigente, no", async () => {
    expect(await acquire(t)).toBe(true);
    expect(await acquire(t)).toBe(false);
    expect(await acquire(t)).toBe(false);
  });
  it("las concesiones de nombres distintos son independientes", async () => {
    expect(await acquire(t, "otro_trabajo")).toBe(true);
    expect(await acquire(t, "otro_trabajo")).toBe(false);
  });
  it("tras liberar, se puede reservar de nuevo; liberar sin concesión no falla", async () => {
    await t.asService(`select public.cron_lease_release('housekeeping')`);
    expect(await acquire(t)).toBe(true);
    await t.asService(`select public.cron_lease_release('housekeeping')`);
    await t.asService(`select public.cron_lease_release('housekeeping')`);
    await t.asService(`select public.cron_lease_release('no_existe')`);
  });
  it("una concesión caducada se recupera (la ejecución murió sin liberarla)", async () => {
    expect(await acquire(t, "caduca")).toBe(true);
    await t.db.query(`update app_private.cron_runs set locked_until = now() - interval '1 second' where name = 'caduca'`);
    expect(await acquire(t, "caduca")).toBe(true);
    expect(await acquire(t, "caduca")).toBe(false); // y vuelve a estar vigente
    const { locked_until_ok } = await t.one<{ locked_until_ok: boolean }>(`select locked_until > now() + interval '300 seconds' as locked_until_ok from app_private.cron_runs where name = 'caduca'`);
    expect(locked_until_ok).toBe(true);
  });
  it("solo una de varias reservas simultáneas se concede", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => acquire(t, "carrera")));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it("valida el nombre y el TTL", async () => {
    for (const [name, ttl] of [["Mayus", 60], ["con espacio", 60], ["", 60], ["1abc", 60], ["x".repeat(65), 60], ["ok", 0], ["ok", -5], ["ok", 3601]] as const) {
      await expect(acquire(t, name, ttl), `${name}/${ttl}`).rejects.toThrow(/no válido|fuera de rango/);
    }
    await expect(t.asService(`select public.cron_lease_acquire(null, 60)`)).rejects.toThrow(/no válido/);
    await expect(t.asService(`select public.cron_lease_acquire('ok', null)`)).rejects.toThrow(/fuera de rango/);
  });
  it("exige el rol service_role en el JWT (además del GRANT): anon, authenticated y un JWT sin rol no pueden", async () => {
    await expect(t.as(null, "aal1", `select public.cron_lease_acquire('x', 60)`)).rejects.toThrow(/permission denied/);
    await expect(t.as("11111111-1111-4111-8111-111111111111", "aal2", `select public.cron_lease_acquire('x', 60)`)).rejects.toThrow(/permission denied/);
    await expect(t.as("11111111-1111-4111-8111-111111111111", "aal2", `select public.cron_lease_release('housekeeping')`)).rejects.toThrow(/permission denied/);
    // El propietario sin JWT con rol (pg_cron dentro de la base) tampoco: require_service_role lo rechaza.
    await expect(t.db.query(`select public.cron_lease_acquire('x', 60)`)).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select public.cron_lease_release('x')`)).rejects.toThrow(/permission denied/);
  });
  it("privilegios mínimos: solo service_role ejecuta las funciones; nadie toca la tabla directamente", async () => {
    const fns = (
      await t.db.query<{ fn: string; svc: boolean; anon: boolean; auth: boolean; pub: boolean; cfg: string[] | null; secdef: boolean }>(
        `select p.proname as fn, has_function_privilege('service_role', p.oid, 'execute') as svc,
                has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
                exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
                p.proconfig as cfg, p.prosecdef as secdef
           from pg_proc p where p.proname in ('cron_lease_acquire', 'cron_lease_release') order by 1`,
      )
    ).rows;
    expect(fns.map((f) => f.fn)).toEqual(["cron_lease_acquire", "cron_lease_release"]);
    for (const f of fns) {
      expect(f.svc, `${f.fn} service_role`).toBe(true);
      expect([f.anon, f.auth, f.pub], `${f.fn} anon/authenticated/PUBLIC`).toEqual([false, false, false]);
      expect(f.secdef, `${f.fn} security definer`).toBe(true);
      expect(f.cfg?.some((c) => c.startsWith("search_path=")), `${f.fn} search_path`).toBe(true);
    }
    const tbl = await t.one<{ any: boolean; rls: boolean }>(
      `select (has_table_privilege('anon', 'app_private.cron_runs', 'select') or has_table_privilege('authenticated', 'app_private.cron_runs', 'select')
               or has_table_privilege('service_role', 'app_private.cron_runs', 'select') or has_table_privilege('service_role', 'app_private.cron_runs', 'insert')) as any,
              (select relrowsecurity from pg_class where oid = 'app_private.cron_runs'::regclass) as rls`,
    );
    expect(tbl).toEqual({ any: false, rls: true });
  });

  it("la reversión borra funciones y tabla, y se puede volver a aplicar", async () => {
    const r = await createTestDb();
    await r.db.exec(readSql(path.join(rollbackDir, "20261205130000_cron.down.sql")));
    const left = await r.one<{ fns: number; tbl: number }>(
      `select (select count(*)::int from pg_proc where proname like 'cron_lease_%') as fns, (select count(*)::int from pg_class where relname = 'cron_runs') as tbl`,
    );
    expect(left).toEqual({ fns: 0, tbl: 0 });
    await r.db.exec(readSql(path.join(rollbackDir, "20261205130000_cron.down.sql"))); // idempotente
    await r.db.exec(readSql(migrationFiles().find((f) => f.endsWith("20261205130000_cron.sql"))!));
    expect(await acquire(r)).toBe(true);
  }, 60_000);
});
