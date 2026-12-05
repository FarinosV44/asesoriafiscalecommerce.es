/**
 * Migración de la concesión del mantenimiento (unidad CRON): 20261205130000_cron.sql sobre PGlite. Reserva atómica con
 * caducidad, liberación, exigencia del rol service_role, privilegios mínimos y reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const H1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const H2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const H3 = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const acquire = (t: TestDb, name = "housekeeping", ttl = 360, holder: string | null = H1) =>
  t.asService<{ ok: boolean }>(`select public.cron_lease_acquire($1, $2, $3) as ok`, [name, ttl, holder]).then((r) => r[0]!.ok);
const release = (t: TestDb, name = "housekeeping", holder: string | null = H1) =>
  t.asService<{ ok: boolean }>(`select public.cron_lease_release($1, $2) as ok`, [name, holder]).then((r) => r[0]!.ok);
const expire = (t: TestDb, name: string) => t.db.query(`update app_private.cron_runs set locked_until = now() - interval '1 second' where name = $1`, [name]);
const holderOf = async (t: TestDb, name: string) => (await t.db.query<{ holder: string }>(`select holder from app_private.cron_runs where name = $1`, [name])).rows[0]?.holder;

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
    expect(await release(t)).toBe(true);
    expect(await acquire(t)).toBe(true);
    expect(await release(t)).toBe(true);
    expect(await release(t)).toBe(false); // ya no existe: no falla, devuelve false
    expect(await release(t, "no_existe")).toBe(false);
  });
  it("una concesión caducada se recupera (la ejecución murió sin liberarla)", async () => {
    expect(await acquire(t, "caduca")).toBe(true);
    await expire(t, "caduca");
    expect(await acquire(t, "caduca")).toBe(true);
    expect(await acquire(t, "caduca")).toBe(false); // y vuelve a estar vigente
    const { locked_until_ok } = await t.one<{ locked_until_ok: boolean }>(`select locked_until > now() + interval '300 seconds' as locked_until_ok from app_private.cron_runs where name = 'caduca'`);
    expect(locked_until_ok).toBe(true);
  });
  it("solo una de varias reservas sucesivas sin esperar entre ellas se concede (serializadas en PGlite; la atomicidad real es la del on conflict)", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => acquire(t, "carrera")));
    expect(results.filter(Boolean)).toHaveLength(1);
  });
  it("valida el nombre y el TTL", async () => {
    for (const [name, ttl] of [["Mayus", 60], ["con espacio", 60], ["", 60], ["1abc", 60], ["x".repeat(65), 60], ["ok", 0], ["ok", -5], ["ok", 3601]] as const) {
      await expect(acquire(t, name, ttl), `${name}/${ttl}`).rejects.toThrow(/no válido|fuera de rango/);
    }
    await expect(t.asService(`select public.cron_lease_acquire(null, 60, '${H1}')`)).rejects.toThrow(/no válido/);
    await expect(t.asService(`select public.cron_lease_acquire('ok', null, '${H1}')`)).rejects.toThrow(/fuera de rango/);
  });
  it("sin titular (null) la reserva y la liberación se rechazan con 22023, y no dejan filas", async () => {
    await expect(acquire(t, "sin_titular", 60, null)).rejects.toMatchObject({ code: "22023" });
    await expect(release(t, "sin_titular", null)).rejects.toMatchObject({ code: "22023" });
    await expect(release(t, "Mal Nombre", H1)).rejects.toMatchObject({ code: "22023" });
    await expect(t.asService(`select public.cron_lease_release(null, '${H1}')`)).rejects.toMatchObject({ code: "22023" });
    expect(await holderOf(t, "sin_titular")).toBeUndefined();
  });
  it("la liberación es solo del titular: tras caducar y ser tomada por otro, la de la primera ejecución no borra la nueva", async () => {
    const n = "titular";
    expect(await acquire(t, n, 360, H1)).toBe(true); // A
    await expire(t, n);
    expect(await acquire(t, n, 360, H2)).toBe(true); // B toma la caducada
    expect(await release(t, n, H1)).toBe(false); // la liberación tardía de A no hace nada
    expect(await holderOf(t, n)).toBe(H2); // la fila de B sigue
    expect(await acquire(t, n, 360, H3)).toBe(false); // C sigue sin poder
    expect(await release(t, n, H2)).toBe(true); // B libera la suya
    expect(await acquire(t, n, 360, H3)).toBe(true); // ahora C sí
    expect(await holderOf(t, n)).toBe(H3);
  });
  it("una reserva vigente no cambia de titular aunque otro la pida con otro uuid", async () => {
    expect(await acquire(t, "fijo", 360, H1)).toBe(true);
    expect(await acquire(t, "fijo", 360, H2)).toBe(false);
    expect(await acquire(t, "fijo", 360, H1)).toBe(false); // ni siquiera el mismo titular la renueva
    expect(await holderOf(t, "fijo")).toBe(H1);
  });
  it("exige el rol service_role en el JWT (además del GRANT): anon, authenticated y un JWT sin rol no pueden", async () => {
    await expect(t.as(null, "aal1", `select public.cron_lease_acquire('x', 60, '${H1}')`)).rejects.toThrow(/permission denied/);
    await expect(t.as("11111111-1111-4111-8111-111111111111", "aal2", `select public.cron_lease_acquire('x', 60, '${H1}')`)).rejects.toThrow(/permission denied/);
    await expect(t.as("11111111-1111-4111-8111-111111111111", "aal2", `select public.cron_lease_release('housekeeping', '${H1}')`)).rejects.toThrow(/permission denied/);
    // El propietario sin JWT con rol (pg_cron dentro de la base) tampoco: require_service_role lo rechaza.
    await expect(t.db.query(`select public.cron_lease_acquire('x', 60, '${H1}')`)).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select public.cron_lease_release('x', '${H1}')`)).rejects.toThrow(/permission denied/);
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
    expect(fns.map((f) => f.fn)).toEqual(["cron_lease_acquire", "cron_lease_release"]); // una sola firma de cada una (sin sobrecargas antiguas)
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
