/**
 * supabase/migrations/20261207210000_admin_backup_hardening.sql (D-085) sobre PGlite: la reserva de intentos de la contraseña de
 * emergencia del segundo factor de /admin y su registro de auditoría.
 *  - `admin_backup_reserve` / `admin_backup_clear` / `admin_backup_record`: SECURITY DEFINER con search_path vacío; solo service_role
 *    (nunca anon ni authenticated, ni un JWT de otro rol).
 *  - 5 intentos en 15 minutos por persona; el sexto, bloqueado; los antiguos dejan de contar.
 *  - `admin_backup_record` deja la fila de auditoría (`admin.backup.ok|fail|locked`, sin metadatos) y, en el acierto, borra los intentos
 *    en la misma transacción; solo para personal admin activo.
 *  - La tabla ya existía (cimientos): sigue con RLS y sin acceso para anon ni authenticated; no se crea ninguna tabla nueva.
 *  - Reversión: vuelve a la definición de los cimientos y quita `admin_backup_record`; la migración se puede volver a aplicar.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { AUDIT_ACTIONS } from "@/server/admin/audit-meta";
import { createTestDb, migrationFiles, migrationsDir, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207210000_admin_backup_hardening";
const ADMIN = "b1000000-0000-4000-8000-000000000001";
const ADMIN2 = "b1000000-0000-4000-8000-000000000002";
const PRO = "b1000000-0000-4000-8000-000000000003";
const OFF = "b1000000-0000-4000-8000-000000000004";
const CLIENT = "b1000000-0000-4000-8000-000000000005";

let t: TestDb;

const reserve = async (u: string) => (await t.asService<{ r: boolean }>(`select public.admin_backup_reserve($1) as r`, [u]))[0]!.r;
const record = (u: string, outcome: string) => t.asService(`select public.admin_backup_record($1, $2)`, [u, outcome]);
const attempts = async (u: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.admin_backup_attempts where user_id = $1`, [u])).n;
const audit = async (action: string, u: string) => (await t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = $1 and admin_id = $2`, [action, u])).n;

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, ADMIN2, PRO, OFF, CLIENT);
  await t.db.query(`update auth.users set email = 'admin@example.test' where id = $1`, [ADMIN]);
  await t.db.query(
    `insert into public.staff (user_id, role, display_name, active) values ($1, 'admin', 'Admin', true), ($2, 'admin', 'Admin 2', true), ($3, 'professional', 'Pro', true), ($4, 'admin', 'Baja', false)`,
    [ADMIN, ADMIN2, PRO, OFF],
  );
}, 60_000);

describe("estructura", () => {
  it("la migración va después de lo último aplicado, no crea tablas y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(MIGRATION > "20261207200000").toBe(true);
    const sql = readSql(path.join(migrationsDir, `${MIGRATION}.sql`));
    expect(sql).not.toMatch(/create table/i);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop function if exists public\.admin_backup_record/);
  });

  it("las tres funciones: SECURITY DEFINER, search_path vacío, solo service_role", async () => {
    const rows = await t.db.query<{ proname: string; def: boolean; cfg: string[] | null; anon: boolean; auth: boolean; pub: boolean; svc: boolean }>(
      `select p.proname, p.prosecdef as def, p.proconfig as cfg,
              has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth,
              has_function_privilege('public', p.oid, 'execute') as pub, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('admin_backup_reserve', 'admin_backup_clear', 'admin_backup_record') order by 1`,
    );
    expect(rows.rows.map((r) => r.proname)).toEqual(["admin_backup_clear", "admin_backup_record", "admin_backup_reserve"]);
    for (const r of rows.rows) {
      expect(r.def, r.proname).toBe(true);
      expect((r.cfg ?? []).join(","), r.proname).toMatch(/search_path=""/);
      expect([r.anon, r.auth, r.pub, r.svc], r.proname).toEqual([false, false, false, true]);
    }
  });

  it("la tabla de intentos sigue con RLS y sin acceso para anon ni authenticated", async () => {
    const r = await t.one<{ rls: boolean }>(`select relrowsecurity as rls from pg_class where oid = 'public.admin_backup_attempts'::regclass`);
    expect(r.rls).toBe(true);
    for (const role of ["anon", "authenticated"]) {
      const g = await t.one<{ s: boolean; i: boolean; u: boolean; d: boolean }>(
        `select has_table_privilege($1, 'public.admin_backup_attempts', 'select') as s, has_table_privilege($1, 'public.admin_backup_attempts', 'insert') as i, has_table_privilege($1, 'public.admin_backup_attempts', 'update') as u, has_table_privilege($1, 'public.admin_backup_attempts', 'delete') as d`,
        [role],
      );
      expect(g, role).toEqual({ s: false, i: false, u: false, d: false });
    }
  });

  it("las acciones que escribe la función están en el catálogo de auditoría del panel", () => {
    for (const a of ["admin.backup.ok", "admin.backup.fail", "admin.backup.locked"]) expect(AUDIT_ACTIONS as readonly string[]).toContain(a);
  });
});

describe("reserva de intentos", () => {
  it("5 intentos en 15 minutos y el sexto queda bloqueado, por persona", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 6; i++) results.push(await reserve(ADMIN));
    expect(results).toEqual([true, true, true, true, true, false]);
    expect(await attempts(ADMIN)).toBe(5); // el bloqueado no suma
    expect(await reserve(ADMIN2)).toBe(true); // otra persona no se ve afectada
  });

  it("los intentos de hace más de 15 minutos dejan de contar", async () => {
    await t.db.query(`update public.admin_backup_attempts set at = now() - interval '16 minutes' where user_id = $1`, [ADMIN]);
    expect(await reserve(ADMIN)).toBe(true);
  });

  it("clear borra los intentos de esa persona y de nadie más", async () => {
    await t.asService(`select public.admin_backup_clear($1)`, [ADMIN]);
    expect(await attempts(ADMIN)).toBe(0);
    expect(await attempts(ADMIN2)).toBe(1);
  });

  it("anon, authenticated (con y sin aal2) y un JWT de otro rol no ejecutan nada ni tocan la tabla", async () => {
    for (const aal of ["aal1", "aal2"] as const) {
      await expect(t.as(ADMIN, aal, `select public.admin_backup_reserve($1)`, [ADMIN])).rejects.toThrow();
      await expect(t.as(ADMIN, aal, `select public.admin_backup_clear($1)`, [ADMIN])).rejects.toThrow();
      await expect(t.as(ADMIN, aal, `select public.admin_backup_record($1, 'ok')`, [ADMIN])).rejects.toThrow();
      await expect(t.as(ADMIN, aal, `select * from public.admin_backup_attempts`)).rejects.toThrow();
    }
    await expect(t.as(null, "aal1", `select public.admin_backup_record($1, 'ok')`, [ADMIN])).rejects.toThrow();
    // El rol del JWT también se comprueba dentro: la función ejecutada como propietario sin claims de service_role se niega.
    await expect(t.db.query(`select public.admin_backup_reserve($1)`, [ADMIN])).rejects.toThrow(/permission denied/);
    await expect(t.db.query(`select public.admin_backup_record($1, 'ok')`, [ADMIN])).rejects.toThrow(/permission denied/);
  });
});

describe("admin_backup_record", () => {
  it("fail y locked dejan su fila de auditoría (sin metadatos, con el correo del titular y la ruta fija) y no tocan los intentos", async () => {
    const before = await attempts(ADMIN2);
    await record(ADMIN2, "fail");
    await record(ADMIN2, "locked");
    expect(await audit("admin.backup.fail", ADMIN2)).toBe(1);
    expect(await audit("admin.backup.locked", ADMIN2)).toBe(1);
    expect(await attempts(ADMIN2)).toBe(before);
    const row = await t.one<{ path: string; meta: unknown; admin_email: string | null }>(`select path, meta, admin_email from public.admin_audit_log where action = 'admin.backup.fail' and admin_id = $1`, [ADMIN2]);
    expect(row.path).toBe("/acceso/mfa/");
    expect(row.meta).toEqual({});
  });

  it("locked se anota una sola vez por ventana de 15 minutos y persona: repetirlo no llena el registro", async () => {
    const count = async (u: string) => audit("admin.backup.locked", u);
    const before = await count(ADMIN);
    for (let i = 0; i < 5; i++) await record(ADMIN, "locked");
    expect(await count(ADMIN)).toBe(before === 0 ? 1 : before);
    // otra persona tiene su propia ventana; fail sigue anotándose en cada intento
    const other = await count(ADMIN2);
    await record(ADMIN2, "locked");
    expect(await count(ADMIN2)).toBe(other);
    const fails = await audit("admin.backup.fail", ADMIN2);
    await record(ADMIN2, "fail");
    await record(ADMIN2, "fail");
    expect(await audit("admin.backup.fail", ADMIN2)).toBe(fails + 2);
  });

  it("ok deja su fila y borra los intentos de esa persona en la misma transacción", async () => {
    for (let i = 0; i < 3; i++) await reserve(ADMIN);
    expect(await attempts(ADMIN)).toBe(3);
    await record(ADMIN, "ok");
    expect(await audit("admin.backup.ok", ADMIN)).toBe(1);
    expect(await attempts(ADMIN)).toBe(0);
    expect((await t.one<{ admin_email: string }>(`select admin_email from public.admin_audit_log where action = 'admin.backup.ok' and admin_id = $1`, [ADMIN])).admin_email).toBe("admin@example.test");
    expect(await attempts(ADMIN2)).toBe(1); // los de otra persona se quedan
  });

  it("solo para personal admin activo: profesional, dado de baja, cliente y desconocido se rechazan sin dejar rastro ni borrar nada", async () => {
    const total = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action like 'admin.backup.%'`)).n;
    const n = await total();
    for (const u of [PRO, OFF, CLIENT, "b1000000-0000-4000-8000-0000000000ff"]) await expect(record(u, "ok"), u).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_backup_record(null, 'ok')`)).rejects.toThrow(/permission denied/);
    expect(await total()).toBe(n);
  });

  it("un resultado desconocido se rechaza antes de escribir", async () => {
    for (const o of ["", "OK", "success", "ok; drop table x"]) await expect(record(ADMIN, o), o).rejects.toThrow(/invalid outcome/);
    await expect(t.asService(`select public.admin_backup_record($1, null)`, [ADMIN])).rejects.toThrow(/invalid outcome/);
  });

  it("si la auditoría falla, el acierto no limpia los intentos (todo o nada)", async () => {
    for (let i = 0; i < 2; i++) await reserve(ADMIN);
    // El registro de auditoría es de solo anexado; se simula su fallo con una restricción que lo rechaza solo para esta persona.
    await t.db.query(`alter table public.admin_audit_log add constraint zz_fail check (admin_id <> '${ADMIN}') not valid`);
    try {
      await expect(record(ADMIN, "ok")).rejects.toThrow();
      expect(await attempts(ADMIN)).toBe(2);
    } finally {
      await t.db.query(`alter table public.admin_audit_log drop constraint zz_fail`);
    }
  });
});

describe("reversión", () => {
  it("vuelve a la definición de los cimientos, quita admin_backup_record y se puede volver a aplicar", async () => {
    await t.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const rows = await t.db.query<{ proname: string; cfg: string[] | null }>(
      `select p.proname, p.proconfig as cfg from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'admin_backup_%' order by 1`,
    );
    expect(rows.rows.map((r) => r.proname)).toEqual(["admin_backup_clear", "admin_backup_reserve"]);
    for (const r of rows.rows) expect((r.cfg ?? []).join(","), r.proname).toMatch(/search_path=public, pg_temp/);
    expect(await reserve(ADMIN2)).toBe(true); // sigue funcionando
    await t.db.exec(readSql(path.join(migrationsDir, `${MIGRATION}.sql`)));
    expect((await t.db.query(`select 1 from pg_proc where proname = 'admin_backup_record'`)).rows.length).toBe(1);
    await record(ADMIN, "ok");
  });
});
