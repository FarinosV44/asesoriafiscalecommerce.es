/**
 * supabase/migrations/20261207180000_auth_rate_persist.sql (R1, D-077) sobre PGlite: la función `auth_access_sends_today`, el recuento
 * PERSISTENTE (en email_log) de los correos de acceso que lleva una dirección en las últimas 24 h, que `src/server/auth/email-access.ts`
 * consulta antes de rotar el token con generateLink.
 *  - Solo cuenta lo que se llegó a reservar (pending, sent, failed), del tipo pedido, de esa cuenta y de las últimas 24 h.
 *  - SECURITY DEFINER con search_path fijado; solo service_role (nunca anon ni authenticated, ni un JWT de otro rol).
 *  - Sin datos personales nuevos: ninguna tabla ni columna nueva.
 *  - Reversión exacta (la base queda como sin la migración) y se puede volver a aplicar.
 */
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, migrationsDir, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207180000_auth_rate_persist";
const A = "a1000000-0000-4000-8000-000000000001";
const B = "a1000000-0000-4000-8000-000000000002";
const NOBODY_EMAIL = "nadie@example.test";

let t: TestDb;

const sends = (email: string | null, kind = "auth_recovery") =>
  t.asService<{ n: number }>(`select public.auth_access_sends_today($1, $2) as n`, [email, kind]).then((r) => r[0]!.n);
const log = (user: string, kind: string, status: string, ageHours: number, key: string) =>
  t.db.query(`insert into public.email_log (user_id, kind, dedupe_key, status, created_at) values ($1, $2, $3, $4, now() - make_interval(hours => $5))`, [user, kind, key, status, ageHours]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(A, B);
  await t.db.query(`update auth.users set email = 'ana.perez@example.com' where id = $1`, [A]);
  await t.db.query(`update auth.users set email = 'otra@example.com' where id = $1`, [B]);
}, 60_000);

describe("estructura", () => {
  it("la migración va después de D8 (20261207170000) y de lo aplicado en producción, y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(MIGRATION > "20261207170000").toBe(true);
    expect(names.indexOf(`${MIGRATION}.sql`)).toBe(names.length - 1);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function if exists public\.auth_access_sends_today/);
  });
});

describe("auth_access_sends_today", () => {
  it("cuenta los correos de acceso reservados en las últimas 24 h de ESA cuenta y de ESE tipo", async () => {
    await log(A, "auth_recovery", "sent", 1, "r1");
    await log(A, "auth_recovery", "pending", 2, "r2");
    await log(A, "auth_recovery", "failed", 3, "r3"); // la clave se rotó aunque el envío fallara
    await log(A, "auth_recovery", "suppressed", 1, "r4"); // sin envío
    await log(A, "auth_recovery", "sent", 25, "r5"); // fuera de las 24 h
    await log(A, "auth_signup", "sent", 1, "s1"); // otro tipo
    await log(A, "welcome", "sent", 1, "w1"); // no es de acceso
    await log(B, "auth_recovery", "sent", 1, "b1"); // otra cuenta
    expect(await sends("ana.perez@example.com")).toBe(3);
    expect(await sends("ana.perez@example.com", "auth_signup")).toBe(1);
    expect(await sends("otra@example.com")).toBe(1);
  });

  it("la dirección se normaliza como la guarda GoTrue (minúsculas y sin espacios en los extremos)", async () => {
    expect(await sends("  Ana.Perez@EXAMPLE.com ")).toBe(3);
  });

  it("una dirección sin cuenta, vacía, nula o absurdamente larga da 0 (sin error: no revela nada)", async () => {
    expect(await sends(NOBODY_EMAIL)).toBe(0);
    expect(await sends("")).toBe(0);
    expect(await sends(null)).toBe(0);
    expect(await sends(`${"a".repeat(400)}@example.com`)).toBe(0);
  });

  it("un tipo que no es de acceso se rechaza (la función no es un contador general de email_log)", async () => {
    for (const kind of ["welcome", "login_alert", "", "auth_recovery; drop table x"]) {
      await expect(sends("ana.perez@example.com", kind), kind).rejects.toThrow(/tipo|kind|invalid/i);
    }
    await expect(t.asService(`select public.auth_access_sends_today('ana.perez@example.com', null)`)).rejects.toThrow();
  });

  it("el recuento sale del registro persistente: no depende de ningún estado del proceso", async () => {
    const before = await sends("otra@example.com");
    await log(B, "auth_recovery", "sent", 0, "b2");
    expect(await sends("otra@example.com")).toBe(before + 1);
    await t.db.query(`update public.email_log set created_at = now() - interval '25 hours' where user_id = $1`, [B]);
    expect(await sends("otra@example.com")).toBe(0);
  });
});

describe("permisos", () => {
  it("solo service_role puede ejecutarla: ni anon, ni authenticated, ni un JWT de otro rol", async () => {
    const r = await t.one<{ anon: boolean; auth: boolean; svc: boolean; pub: boolean; secdef: boolean; cfg: string[] | null }>(
      `select has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('service_role', p.oid, 'execute') as svc,
              exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as pub,
              p.prosecdef as secdef, p.proconfig as cfg
         from pg_proc p where p.proname = 'auth_access_sends_today' and p.pronamespace = 'public'::regnamespace`,
    );
    expect(r).toMatchObject({ anon: false, auth: false, svc: true, pub: false, secdef: true });
    expect(r.cfg?.some((c) => c.startsWith("search_path="))).toBe(true);
    await expect(t.as(null, "aal1", `select public.auth_access_sends_today('otra@example.com', 'auth_recovery')`)).rejects.toThrow(/permission denied/i);
    await expect(t.as(A, "aal2", `select public.auth_access_sends_today('otra@example.com', 'auth_recovery')`)).rejects.toThrow(/permission denied/i);
  });

  it("defensa en profundidad: aunque el rol de base de datos pudiera ejecutarla, un JWT que no es de service_role se rechaza", async () => {
    await expect(
      t.db.transaction(async (tx) => {
        await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: "authenticated", sub: A })]);
        await tx.query(`select public.auth_access_sends_today('otra@example.com', 'auth_recovery')`);
      }),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("sin datos personales nuevos", () => {
  it("la migración no crea tablas ni columnas (solo la función)", async () => {
    const without = await createTestDb({ migrate: false });
    for (const f of migrationFiles()) if (!f.endsWith(`${MIGRATION}.sql`)) await without.db.exec(readSql(f));
    const shape = async (db: PGlite) => (await db.query(`select table_schema, table_name, column_name, data_type from information_schema.columns where table_schema in ('public', 'app_private', 'auth') order by 1, 2, 3`)).rows;
    expect(await shape(t.db)).toEqual(await shape(without.db));
    expect(readSql(path.join(migrationsDir, `${MIGRATION}.sql`))).not.toMatch(/create\s+table|add\s+column/i);
  }, 120_000);
});

/** Huella de lo que la migración puede tocar: funciones (cuerpo, atributos y privilegios), tablas, columnas, restricciones, índices y concesiones. */
async function snapshot(db: PGlite) {
  const q = async (sql: string) => (await db.query(sql)).rows;
  return {
    functions: await q(`select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args, replace(p.prosrc, chr(13), '') as prosrc, p.prosecdef, p.proconfig::text as cfg,
                               has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('service_role', p.oid, 'execute') as svc,
                               p.proacl::text as acl
                          from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private') order by 1, 2, 3`),
    columns: await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`),
    constraints: await q(`select conrelid::regclass::text as rel, conname, pg_get_constraintdef(oid) as def from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`),
    indexes: await q(`select tablename, indexname, indexdef from pg_indexes where schemaname = 'public' order by 1, 2`),
    tableGrants: await q(`select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3`),
    policies: await q(`select tablename, policyname, permissive, cmd, qual, with_check from pg_policies order by 1, 2`),
  };
}

describe("reversión", () => {
  it("aplicar → revertir deja exactamente la base sin la migración, es idempotente y se puede volver a aplicar", async () => {
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    const base = await createTestDb({ migrate: false });
    for (const f of migrationFiles()) if (!f.endsWith(`${MIGRATION}.sql`)) await base.db.exec(readSql(f));
    const expected = await snapshot(base.db);

    const full = await createTestDb();
    await full.users(A);
    await full.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'auth_recovery', 'keep')`, [A]);
    expect(await snapshot(full.db)).not.toEqual(expected);
    await full.db.exec(down);
    await full.db.exec(down); // idempotente
    expect(await snapshot(full.db)).toEqual(expected);
    // No borra datos: el registro de envíos sigue como estaba.
    expect((await full.one<{ n: number }>(`select count(*)::int as n from public.email_log`)).n).toBe(1);

    await full.db.exec(readSql(path.join(migrationsDir, `${MIGRATION}.sql`)));
    const fresh = await createTestDb();
    expect(await snapshot(full.db)).toEqual(await snapshot(fresh.db));
  }, 120_000);

  it("la reversión no está en supabase/migrations (el CLI nunca la ejecuta)", () => {
    expect(migrationFiles().some((f) => f.includes(".down."))).toBe(false);
  });
});
