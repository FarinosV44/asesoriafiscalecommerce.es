/**
 * supabase/migrations/20261207200000_account_manager.sql (D-081) sobre PGlite: el gestor de cuenta del plan Empresa.
 *  - La tabla no la lee ni la escribe ningún cliente (RLS sin políticas y sin privilegios para anon ni authenticated); solo service_role
 *    la lee, y solo se escribe con admin_set_account_manager (administrador activo, personal activo admin o professional, auditado).
 *  - El cliente lee SOLO nombre y credencial verificada con entity_account_manager(), con acceso a la empresa, sin sesión anónima y
 *    mientras el gestor siga activo.
 *  - admin_empresa_without_manager lista las empresas del plan Empresa sin gestor (y solo a un administrador).
 *  - feature_min_plan('grupo') = empresa, igual que FEATURE_MIN_PLAN; reversión exacta y repetible.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { FEATURE_MIN_PLAN } from "@/content/plan-limits";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261207200000_account_manager";
const ADMIN = "e2000000-0000-4000-8000-000000000001";
const PRO = "e2000000-0000-4000-8000-000000000002";
const SUPPORT = "e2000000-0000-4000-8000-000000000003";
const OWNER = "e2000000-0000-4000-8000-000000000004";
const MEMBER = "e2000000-0000-4000-8000-000000000005";
const OUTSIDER = "e2000000-0000-4000-8000-000000000006";
const FREE_OWNER = "e2000000-0000-4000-8000-000000000007";

let t: TestDb;
let E1: string; // empresa del plan Empresa
let E2: string; // empresa de una cuenta gratuita
let E3: string; // otra empresa de la cuenta Empresa

async function entityFor(owner: string, name: string): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}
const setManager = (staff: string | null, entity = E1, admin = ADMIN) => t.asService<{ r: boolean }>(`select public.admin_set_account_manager($1, 'a@x.test', $2, $3) as r`, [admin, entity, staff]).then((r) => r[0].r);
const visible = (user: string | null, entity = E1, aal: "aal1" | "aal2" = "aal2", claims?: object) => t.as(user, aal, `select * from public.entity_account_manager($1)`, [entity], claims);
const audit = (action: string) => t.one<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = $1`, [action]).then((r) => r.n);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, PRO, SUPPORT, OWNER, MEMBER, OUTSIDER, FREE_OWNER);
  await t.db.query(`insert into public.staff (user_id, role, display_name, verified_credentials) values ($1, 'admin', 'Ana Admin', null), ($2, 'professional', 'Laura Profesional', 'Asesora fiscal colegiada'), ($3, 'support', 'Sofía Soporte', null)`, [ADMIN, PRO, SUPPORT]);
  E1 = await entityFor(OWNER, "Nordlicht GmbH");
  E3 = await entityFor(OWNER, "Nordlicht Handels GmbH");
  E2 = await entityFor(FREE_OWNER, "Gratis SL");
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'member')`, [E1, MEMBER]);
  await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'empresa', 'active')`, [OWNER]);
}, 60_000);

describe("estructura", () => {
  it("va después de R1 (20261207180000), tiene reversión y la tabla tiene RLS", async () => {
    expect(MIGRATION > "20261207180000").toBe(true);
    expect(migrationFiles().map((f) => path.basename(f))).toContain(`${MIGRATION}.sql`);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.entity_account_managers/);
    expect((await t.one<{ r: boolean }>(`select relrowsecurity as r from pg_class where oid = 'public.entity_account_managers'::regclass`)).r).toBe(true);
    // Solo las tres políticas restrictivas terms_required_* (convención de LEGAL-2); ninguna permisiva: el cliente no alcanza la tabla.
    expect(await t.one(`select count(*)::int as n from pg_policies where tablename = 'entity_account_managers' and permissive = 'PERMISSIVE'`)).toEqual({ n: 0 });
    expect(await t.one(`select count(*)::int as n from pg_policies where tablename = 'entity_account_managers' and policyname like 'terms_required_%'`)).toEqual({ n: 3 });
  });

  it("las funciones fijan search_path vacío y ni anon ni PUBLIC ejecutan ninguna; los clientes no tocan la tabla", async () => {
    const rows = await t.db.query<{ proname: string; cfg: string[] | null; anon: boolean; auth: boolean; svc: boolean }>(
      `select p.proname, p.proconfig as cfg, has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname in ('admin_set_account_manager', 'entity_account_manager', 'admin_empresa_without_manager') order by 1`,
    );
    expect(rows.rows.map((r) => r.proname)).toEqual(["admin_empresa_without_manager", "admin_set_account_manager", "entity_account_manager"]);
    for (const r of rows.rows) {
      expect((r.cfg ?? []).join(","), r.proname).toMatch(/search_path=""/);
      expect(r.anon, r.proname).toBe(false);
    }
    expect(rows.rows.map((r) => [r.proname, r.auth, r.svc])).toEqual([
      ["admin_empresa_without_manager", false, true],
      ["admin_set_account_manager", false, true],
      ["entity_account_manager", true, true], // service_role conserva el EXECUTE por defecto de Supabase (como entity_contacts); no lo usa nadie
    ]);
    for (const role of ["anon", "authenticated"]) {
      const g = await t.one<{ s: boolean; i: boolean; u: boolean; d: boolean }>(
        `select has_table_privilege($1, 'public.entity_account_managers', 'select') as s, has_table_privilege($1, 'public.entity_account_managers', 'insert') as i, has_table_privilege($1, 'public.entity_account_managers', 'update') as u, has_table_privilege($1, 'public.entity_account_managers', 'delete') as d`,
        [role],
      );
      expect(g, role).toEqual({ s: false, i: false, u: false, d: false });
    }
    const svc = await t.one<{ s: boolean; i: boolean; u: boolean; d: boolean }>(
      `select has_table_privilege('service_role', 'public.entity_account_managers', 'select') as s, has_table_privilege('service_role', 'public.entity_account_managers', 'insert') as i, has_table_privilege('service_role', 'public.entity_account_managers', 'update') as u, has_table_privilege('service_role', 'public.entity_account_managers', 'delete') as d`,
    );
    expect(svc).toEqual({ s: true, i: false, u: false, d: false });
  });
});

describe("admin_set_account_manager", () => {
  it("solo service_role y solo un administrador activo", async () => {
    await expect(t.as(OWNER, "aal2", `select public.admin_set_account_manager($1, 'a@x.test', $2, $3)`, [ADMIN, E1, PRO])).rejects.toThrow();
    await expect(t.asService(`select public.admin_set_account_manager($1, 'a@x.test', $2, $3)`, [PRO, E1, PRO])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_set_account_manager($1, 'a@x.test', $2, $3)`, [SUPPORT, E1, PRO])).rejects.toThrow(/permission denied/);
    await expect(t.asService(`select public.admin_set_account_manager(null, 'a@x.test', $1, $2)`, [E1, PRO])).rejects.toThrow(/permission denied/);
    expect(await t.one(`select count(*)::int as n from public.entity_account_managers`)).toEqual({ n: 0 });
  });

  it("el gestor es personal ACTIVO con rol admin o professional; la empresa tiene que existir", async () => {
    await expect(setManager(SUPPORT)).rejects.toThrow(/account_manager_not_staff/);
    await expect(setManager(OWNER)).rejects.toThrow(/account_manager_not_staff/);
    await t.db.query(`update public.staff set active = false where user_id = $1`, [PRO]);
    await expect(setManager(PRO)).rejects.toThrow(/account_manager_not_staff/);
    await t.db.query(`update public.staff set active = true where user_id = $1`, [PRO]);
    expect(await setManager(PRO, "00000000-0000-4000-8000-000000000000")).toBe(false);
    expect(await t.one(`select count(*)::int as n from public.entity_account_managers`)).toEqual({ n: 0 });
  });

  it("asigna, cambia y quita, con una fila de auditoría por cambio y solo ids (nunca nombres)", async () => {
    expect(await setManager(PRO)).toBe(true);
    expect(await setManager(ADMIN)).toBe(true);
    expect(await t.one(`select staff_user_id as s, assigned_by as b from public.entity_account_managers where entity_id = $1`, [E1])).toEqual({ s: ADMIN, b: ADMIN });
    expect(await setManager(null)).toBe(true);
    expect(await setManager(null)).toBe(true); // quitar lo que no hay no falla ni audita
    expect(await audit("account_manager.set")).toBe(2);
    expect(await audit("account_manager.clear")).toBe(1);
    const meta = JSON.stringify((await t.db.query(`select meta from public.admin_audit_log where action like 'account_manager.%'`)).rows);
    expect(meta).not.toMatch(/Ana Admin|Laura|a@x\.test/);
  });
});

describe("entity_account_manager (lo que ve el cliente)", () => {
  it("el propietario y los miembros de la empresa ven solo nombre y credencial verificada; el resto, nada", async () => {
    await setManager(PRO);
    expect(await visible(OWNER)).toEqual([{ display_name: "Laura Profesional", verified_credentials: "Asesora fiscal colegiada" }]);
    expect(await visible(MEMBER, E1, "aal1")).toEqual([{ display_name: "Laura Profesional", verified_credentials: "Asesora fiscal colegiada" }]);
    expect(Object.keys((await visible(OWNER))[0]).sort()).toEqual(["display_name", "verified_credentials"]);
    expect(await visible(OUTSIDER)).toEqual([]);
    expect(await visible(OWNER, E2)).toEqual([]); // empresa de otra cuenta
    await expect(visible(null)).rejects.toThrow(/permission denied/); // sin sesión: anon ni siquiera ejecuta la función
    expect(await visible(OWNER, E1, "aal2", { is_anonymous: true })).toEqual([]);
  });

  it("un gestor que sale del personal activo deja de verse; si se borra su fila, la empresa vuelve a quedar sin gestor", async () => {
    await t.db.query(`update public.staff set active = false where user_id = $1`, [PRO]);
    expect(await visible(OWNER)).toEqual([]);
    await t.db.query(`update public.staff set active = true where user_id = $1`, [PRO]);
    expect(await visible(OWNER)).toHaveLength(1);
    await t.db.query(`delete from public.entity_account_managers where entity_id = $1`, [E1]);
    expect(await visible(OWNER)).toEqual([]);
    await setManager(PRO);
  });

  it("un gestor degradado a un rol que no es admin ni professional deja de verse aunque siga activo (L1)", async () => {
    await t.db.query(`update public.staff set role = 'support' where user_id = $1`, [PRO]);
    expect(await visible(OWNER)).toEqual([]);
    expect(await visible(MEMBER, E1, "aal1")).toEqual([]);
    await t.db.query(`update public.staff set role = 'professional' where user_id = $1`, [PRO]);
    expect(await visible(OWNER)).toHaveLength(1);
  });

  it("la tabla no se lee ni se escribe con la sesión del cliente", async () => {
    await expect(t.as(OWNER, "aal2", `select * from public.entity_account_managers`)).rejects.toThrow();
    await expect(t.as(OWNER, "aal2", `insert into public.entity_account_managers (entity_id, staff_user_id, assigned_by) values ($1, $2, $3)`, [E3, PRO, OWNER])).rejects.toThrow();
    await expect(t.as(OWNER, "aal2", `update public.entity_account_managers set staff_user_id = $1`, [ADMIN])).rejects.toThrow();
    await expect(t.as(OWNER, "aal2", `delete from public.entity_account_managers`)).rejects.toThrow();
    await expect(t.asService(`insert into public.entity_account_managers (entity_id, staff_user_id, assigned_by) values ($1, $2, $3)`, [E3, PRO, ADMIN])).rejects.toThrow();
    expect((await t.asService(`select entity_id from public.entity_account_managers`)).length).toBe(1);
  });
});

describe("admin_empresa_without_manager", () => {
  it("lista solo las empresas del plan Empresa que aún no tienen gestor, y solo a un administrador", async () => {
    const ids = async () => (await t.asService<{ entity_id: string }>(`select entity_id from public.admin_empresa_without_manager($1, 50)`, [ADMIN])).map((r) => r.entity_id);
    expect(await ids()).toEqual([E3]); // E1 tiene gestor; E2 es de una cuenta gratuita
    expect(await setManager(PRO, E3)).toBe(true);
    expect(await ids()).toEqual([]);
    await setManager(null, E3);
    await expect(t.asService(`select * from public.admin_empresa_without_manager($1, 50)`, [PRO])).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `select * from public.admin_empresa_without_manager($1, 50)`, [ADMIN])).rejects.toThrow();
  });

  it("un gestor desactivado o degradado cuenta como «sin gestor» (L1): la empresa vuelve a la lista", async () => {
    const ids = async () => (await t.asService<{ entity_id: string }>(`select entity_id from public.admin_empresa_without_manager($1, 50)`, [ADMIN])).map((r) => r.entity_id).sort();
    expect(await ids()).toEqual([E3]);
    await t.db.query(`update public.staff set active = false where user_id = $1`, [PRO]);
    expect(await ids()).toEqual([E1, E3].sort());
    await t.db.query(`update public.staff set active = true, role = 'support' where user_id = $1`, [PRO]);
    expect(await ids()).toEqual([E1, E3].sort());
    await t.db.query(`update public.staff set role = 'professional' where user_id = $1`, [PRO]);
    expect(await ids()).toEqual([E3]);
  });

  it("el tope de resultados se acota (1 a 200)", async () => {
    expect((await t.asService(`select * from public.admin_empresa_without_manager($1, 0)`, [ADMIN])).length).toBeLessThanOrEqual(1);
    expect((await t.asService(`select * from public.admin_empresa_without_manager($1, null)`, [ADMIN])).length).toBeLessThanOrEqual(50);
  });
});

describe("auditoría de quién concede Control por encargo (M1)", () => {
  const create = (includesApp: boolean) =>
    t.asService<{ id: string }>(`select id from public.admin_engagement_create($1, 'a@x.test', $2, array['oss-returns'], array['DE'], 'direct', array[]::text[], $3, null)`, [ADMIN, E1, includesApp]).then((r) => r[0].id);
  const update = (id: string, patch: object) => t.asService<{ r: boolean }>(`select public.admin_engagement_update($1, 'a@x.test', $2, $3::jsonb) as r`, [ADMIN, id, JSON.stringify(patch)]).then((r) => r[0].r);
  const toggles = (id: string) => t.asService<{ admin_id: string; meta: Record<string, unknown> }>(`select admin_id, meta from public.admin_audit_log where action = 'engagement.app_toggle' and target_id = $1 order by id`, [id]);
  let eng: string;

  it("el alta deja `includes_app` en la auditoría, con quién la hizo", async () => {
    eng = await create(true);
    const row = (await t.asService<{ admin_id: string; meta: Record<string, unknown> }>(`select admin_id, meta from public.admin_audit_log where action = 'engagement.create' and target_id = $1`, [eng]))[0];
    expect(row.admin_id).toBe(ADMIN);
    expect(row.meta).toMatchObject({ includes_app: true, mode: "direct" });
    const off = await create(false);
    expect((await t.asService<{ meta: Record<string, unknown> }>(`select meta from public.admin_audit_log where action = 'engagement.create' and target_id = $1`, [off]))[0].meta).toMatchObject({ includes_app: false });
  });

  it("cambiar `includes_app` escribe una fila `engagement.app_toggle` distinguible, con el valor anterior, el nuevo y el estado; el resto de cambios no", async () => {
    expect(await update(eng, { includes_app: false })).toBe(true);
    expect(await update(eng, { includes_app: true })).toBe(true);
    const rows = await toggles(eng);
    expect(rows.map((r) => r.meta)).toEqual([
      { from: true, to: false, status: "draft" },
      { from: false, to: true, status: "draft" },
    ]);
    expect(rows.every((r) => r.admin_id === ADMIN)).toBe(true);
    // Sin cambio de valor, o sin la clave: ninguna fila nueva (pero `engagement.update` sigue registrando las claves).
    expect(await update(eng, { includes_app: true })).toBe(true);
    expect(await update(eng, { starts_on: "2026-12-10" })).toBe(true);
    expect(await toggles(eng)).toHaveLength(2);
    const upd = await t.asService<{ meta: { keys: string[] } }>(`select meta from public.admin_audit_log where action = 'engagement.update' and target_id = $1 order by id`, [eng]);
    expect(upd.map((r) => r.meta.keys)).toEqual([["includes_app"], ["includes_app"], ["includes_app"], ["starts_on"]]);
    expect(JSON.stringify(rows)).not.toMatch(/@|payment|http/);
  });

  it("las funciones siguen siendo solo de service_role", async () => {
    await expect(t.as(OWNER, "aal2", `select public.admin_engagement_update($1, 'a@x.test', $2, '{}'::jsonb)`, [ADMIN, eng])).rejects.toThrow();
    await expect(t.as(OWNER, "aal2", `select * from public.admin_engagement_create($1, 'a@x.test', $2, array['oss-returns'], array[]::text[], 'direct', array[]::text[], true, null)`, [ADMIN, E1])).rejects.toThrow();
  });
});

describe("feature_min_plan('grupo') y reversión", () => {
  it("la vista de grupo es del plan Empresa, como en TypeScript", async () => {
    expect(FEATURE_MIN_PLAN.grupo).toBe("empresa");
    expect((await t.one<{ p: string }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBe("empresa");
  });

  it("la reversión quita tabla y funciones, devuelve feature_min_plan a la de D3 y se puede repetir y volver a aplicar", async () => {
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await t.db.exec(down);
    await t.db.exec(down);
    expect(await t.one(`select to_regclass('public.entity_account_managers') is null as gone`)).toEqual({ gone: true });
    expect(await t.one(`select count(*)::int as n from pg_proc where proname in ('admin_set_account_manager', 'entity_account_manager', 'admin_empresa_without_manager')`)).toEqual({ n: 0 });
    expect((await t.one<{ p: string | null }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBeNull();
    expect((await t.one<{ p: string }>(`select app_private.feature_min_plan('api_privada') as p`)).p).toBe("empresa");
    // M1: las dos funciones de encargos vuelven EXACTAMENTE al cuerpo de app_domain (sin la auditoría ampliada).
    const domain = readSql(migrationFiles().find((f) => f.endsWith("20261203230000_app_domain.sql"))!);
    for (const fn of ["admin_engagement_create", "admin_engagement_update"]) {
      const start = domain.indexOf(`create or replace function public.${fn}(`);
      const body = domain.slice(domain.indexOf("as $$", start) + 5, domain.indexOf("end $$;", start));
      const live = (await t.one<{ s: string }>(`select prosrc as s from pg_proc where proname = $1`, [fn])).s;
      const norm = (s: string) => s.replace(/\s+/g, " ").trim();
      expect(norm(live), fn).toBe(norm(body.replace(/\r/g, "")) + " end");
      expect(live, fn).not.toMatch(/app_toggle|M1/);
    }
    const reverted = await t.asService<{ id: string }>(`select id from public.admin_engagement_create($1, 'a@x.test', $2, array['oss-returns'], array['DE'], 'direct', array[]::text[], true, null)`, [ADMIN, E3]);
    expect((await t.asService<{ meta: Record<string, unknown> }>(`select meta from public.admin_audit_log where action = 'engagement.create' and target_id = $1`, [reverted[0].id]))[0].meta).not.toHaveProperty("includes_app");
    await t.db.exec(readSql(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!));
    expect((await t.one<{ p: string }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBe("empresa");
    expect(await t.one(`select count(*)::int as n from public.entity_account_managers`)).toEqual({ n: 0 });
  });
});
