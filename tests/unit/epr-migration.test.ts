/**
 * Cantidades EPR (supabase/migrations/20261206130000_epr.sql, unidad EPR) sobre PGlite: RLS (lectura para miembros, escritura
 * solo owner y admin), aal1 con factor verificado, anónimos, personal, aislamiento entre empresas, checks, periodos que no se
 * solapan, tope duro y reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206130000_epr";
const OWNER = "e1000000-0000-4000-8000-000000000001";
const ADM = "e1000000-0000-4000-8000-000000000002"; // admin de la empresa
const MEM = "e1000000-0000-4000-8000-000000000003"; // member
const VIEW = "e1000000-0000-4000-8000-000000000004"; // viewer
const OTHER = "e1000000-0000-4000-8000-000000000005"; // owner de otra empresa
const PRO = "e1000000-0000-4000-8000-000000000006"; // profesional con expediente abierto
const PRO2 = "e1000000-0000-4000-8000-000000000007"; // profesional sin expediente
const STAFF_ADMIN = "e1000000-0000-4000-8000-000000000008"; // administrador del despacho
const MFA = "e1000000-0000-4000-8000-000000000009"; // owner con factor verificado

let t: TestDb;
let EA: string;
let EB: string;
let EM: string;
let qA: string;

const insertSql = `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`;
const ins = (who: string, aal: "aal1" | "aal2", entity: string, p: [string, string, string, number, string, string, number] = ["ES", "packaging", "paper", 2026, "Q1", "kg", 10]) =>
  t.as<{ id: string }>(who, aal, insertSql, [entity, ...p]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OWNER, ADM, MEM, VIEW, OTHER, PRO, PRO2, STAFF_ADMIN, MFA);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA]);
  await t.db.query(
    `insert into public.staff (user_id, role, display_name) values ($1, 'professional', 'Pro'), ($2, 'professional', 'Pro 2'), ($3, 'admin', 'Admin')`,
    [PRO, PRO2, STAFF_ADMIN],
  );
  const mk = async (owner: string, name: string) => {
    const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
    return id;
  };
  EA = await mk(OWNER, "Acme GmbH");
  EB = await mk(OTHER, "Beta SARL");
  EM = await mk(MFA, "Mfa Ltd");
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin'), ($1, $3, 'member'), ($1, $4, 'viewer')`, [EA, ADM, MEM, VIEW]);
  await t.db.query(`insert into public.cases (client_id, entity_id, service_id, title, assigned_to, status) values ($1, $2, 'oss', 'Caso', $3, 'in_progress')`, [OWNER, EA, PRO]);
  qA = (await t.db.query<{ id: string }>(insertSql, [EA, "ES", "packaging", "plastic", 2026, "Y", "kg", 1250.5])).rows[0].id;
}, 60_000);

describe("estructura y privilegios", () => {
  it("la migración va después de D1 y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261203230000_app_domain.sql"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.epr_quantities/);
  });

  it("RLS activada y política restrictiva mfa_required (mfa_ok y not_anonymous)", async () => {
    const r = await t.one<{ rls: boolean; qual: string }>(
      `select c.relrowsecurity as rls, (select p.qual from pg_policies p where p.tablename = 'epr_quantities' and p.policyname = 'mfa_required' and p.permissive = 'RESTRICTIVE') as qual
         from pg_class c where c.oid = 'public.epr_quantities'::regclass`,
    );
    expect(r.rls).toBe(true);
    expect(r.qual).toMatch(/mfa_ok\(\).*not_anonymous\(\)/s);
  });

  it("privilegios efectivos: anon nada; authenticated sin cambiar entity_id ni la autoría; service_role todo salvo cambiar entity_id", async () => {
    const q = async (role: string, priv: string, col?: string) =>
      (await t.one<{ ok: boolean }>(col ? `select has_column_privilege($1, 'public.epr_quantities', $3, $2) as ok` : `select has_table_privilege($1, 'public.epr_quantities', $2) as ok`, col ? [role, priv, col] : [role, priv])).ok;
    for (const p of ["select", "insert", "update", "delete"]) expect(await q("anon", p), `anon ${p}`).toBe(false);
    expect(await q("authenticated", "select")).toBe(true);
    expect(await q("authenticated", "delete")).toBe(true);
    expect(await q("authenticated", "update", "quantity")).toBe(true);
    expect(await q("authenticated", "update", "entity_id")).toBe(false);
    expect(await q("authenticated", "update", "created_by")).toBe(false);
    expect(await q("authenticated", "insert", "created_by")).toBe(false);
    expect(await q("authenticated", "insert", "entity_id")).toBe(true);
    for (const p of ["select", "insert", "delete"]) expect(await q("service_role", p), `service ${p}`).toBe(true);
    // Auditoría de D3 (20261207120000_app_entitlements): UPDATE por columnas, sin entity_id (no se mueven filas a otra empresa).
    expect(await q("service_role", "update", "quantity")).toBe(true);
    expect(await q("service_role", "update", "entity_id")).toBe(false);
  });

  it("las funciones de la migración no las ejecuta ningún cliente", async () => {
    for (const fn of ["app_private.epr_quantities_overlap()", "app_private.epr_period_months(text)"]) {
      const r = await t.one<{ a: boolean; n: boolean }>(`select has_function_privilege('anon', '${fn}', 'execute') as a, has_function_privilege('authenticated', '${fn}', 'execute') as n`);
      expect(r, fn).toEqual({ a: false, n: false });
    }
  });

  it("ninguna política da acceso por is_admin() ni por el rol del personal", async () => {
    const r = await t.one<{ n: number }>(`select count(*)::int as n from pg_policies where tablename = 'epr_quantities' and coalesce(qual, '') || coalesce(with_check, '') ~ 'is_admin|staff_role'`);
    expect(r.n).toBe(0);
  });
});

describe("lectura: miembros y profesional asignado; nadie más", () => {
  for (const who of [OWNER, ADM, MEM, VIEW]) {
    it(`miembro ${who.slice(-1)} lee las cantidades de su empresa`, async () => {
      expect((await t.as(who, "aal1", `select id from public.epr_quantities where entity_id = $1`, [EA])).length).toBe(1);
    });
  }

  it("el profesional con expediente abierto asignado lee con aal2, no con aal1", async () => {
    expect((await t.as(PRO, "aal2", `select id from public.epr_quantities where entity_id = $1`, [EA])).length).toBe(1);
    expect(await t.as(PRO, "aal1", `select id from public.epr_quantities where entity_id = $1`, [EA])).toEqual([]);
  });

  it("otro cliente, el profesional sin expediente y el administrador del despacho no leen nada (aal1 y aal2)", async () => {
    for (const who of [OTHER, PRO2, STAFF_ADMIN]) for (const aal of ["aal1", "aal2"] as const) {
      expect(await t.as(who, aal, `select id from public.epr_quantities where entity_id = $1`, [EA]), `${who} ${aal}`).toEqual([]);
    }
  });

  it("un anónimo sin sesión: permission denied; una sesión anónima de Supabase no ve nada", async () => {
    await expect(t.as(null, "aal1", `select * from public.epr_quantities`)).rejects.toThrow(/permission denied/);
    expect(await t.as(OWNER, "aal1", `select id from public.epr_quantities`, [], { is_anonymous: true })).toEqual([]);
    await expect(ins(OWNER, "aal1", EA)).resolves.toHaveLength(1); // control: sin is_anonymous sí escribe
    await expect(t.as(OWNER, "aal1", insertSql, [EA, "ES", "packaging", "glass", 2026, "Q1", "kg", 1], { is_anonymous: true })).rejects.toThrow();
  });

  it("con factor verificado y sesión aal1 no se lee ni se escribe; con aal2, sí", async () => {
    await t.db.query(`insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'packaging', 'paper', 2026, 'Y', 'kg', 5)`, [EM]);
    expect(await t.as(MFA, "aal1", `select id from public.epr_quantities`)).toEqual([]);
    await expect(ins(MFA, "aal1", EM, ["ES", "packaging", "glass", 2026, "Y", "kg", 1])).rejects.toThrow();
    expect(await t.as(MFA, "aal1", `update public.epr_quantities set quantity = 99 returning id`)).toEqual([]);
    expect(await t.as(MFA, "aal1", `delete from public.epr_quantities returning id`)).toEqual([]);
    expect((await t.as(MFA, "aal2", `select id from public.epr_quantities`)).length).toBe(1);
    await expect(ins(MFA, "aal2", EM, ["ES", "packaging", "glass", 2026, "Y", "kg", 1])).resolves.toHaveLength(1);
  });
});

describe("escritura: solo owner y admin de la empresa", () => {
  it("owner y admin escriben (alta, cambio y borrado)", async () => {
    for (const [who, period] of [[OWNER, "M01"], [ADM, "M02"]] as const) {
      const id = (await ins(who, "aal2", EA, ["FR", "weee", "cat1", 2026, period, "units", 3]))[0].id;
      expect(await t.as(who, "aal2", `update public.epr_quantities set quantity = 4 where id = $1 returning quantity`, [id])).toHaveLength(1);
      expect(await t.as(who, "aal2", `delete from public.epr_quantities where id = $1 returning id`, [id])).toHaveLength(1);
    }
  });

  it("member y viewer leen pero no escriben: ni alta, ni cambio ni borrado", async () => {
    for (const who of [MEM, VIEW]) {
      await expect(ins(who, "aal2", EA, ["IT", "packaging", "paper", 2026, "Y", "kg", 1]), `alta ${who}`).rejects.toThrow(/row-level security/);
      expect(await t.as(who, "aal2", `update public.epr_quantities set quantity = 1 where id = $1 returning id`, [qA]), `cambio ${who}`).toEqual([]);
      expect(await t.as(who, "aal2", `delete from public.epr_quantities where id = $1 returning id`, [qA]), `borrado ${who}`).toEqual([]);
    }
    expect((await t.one<{ quantity: string }>(`select quantity from public.epr_quantities where id = $1`, [qA])).quantity).toBe("1250.500");
  });

  it("otro cliente no escribe en la empresa ajena (IDOR), ni mueve una fila suya a ella", async () => {
    await expect(ins(OTHER, "aal2", EA)).rejects.toThrow(/row-level security/);
    expect(await t.as(OTHER, "aal2", `update public.epr_quantities set quantity = 1 where id = $1 returning id`, [qA])).toEqual([]);
    expect(await t.as(OTHER, "aal2", `delete from public.epr_quantities where id = $1 returning id`, [qA])).toEqual([]);
    const own = (await ins(OTHER, "aal2", EB))[0].id;
    await expect(t.as(OTHER, "aal2", `update public.epr_quantities set entity_id = $2 where id = $1`, [own, EA])).rejects.toThrow(/permission denied/);
  });

  it("el profesional y el administrador del despacho no escriben", async () => {
    for (const who of [PRO, STAFF_ADMIN]) await expect(ins(who, "aal2", EA, ["PT", "packaging", "paper", 2026, "Y", "kg", 1]), who).rejects.toThrow(/row-level security/);
    expect(await t.as(PRO, "aal2", `update public.epr_quantities set quantity = 1 where id = $1 returning id`, [qA])).toEqual([]);
  });

  it("la autoría la fija la base y no se concede al cliente", async () => {
    const id = (await ins(OWNER, "aal2", EA, ["NL", "packaging", "wood", 2026, "Y", "kg", 2]))[0].id;
    expect((await t.one<{ created_by: string }>(`select created_by from public.epr_quantities where id = $1`, [id])).created_by).toBe(OWNER);
    await expect(t.as(OWNER, "aal2", `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity, created_by) values ($1, 'NL', 'packaging', 'glass', 2026, 'Y', 'kg', 1, $2)`, [EA, ADM])).rejects.toThrow(/permission denied/);
  });
});

describe("integridad en la base de datos", () => {
  const bad = async (p: [string, string, string, number, string, string, number], re: RegExp) => {
    await expect(t.db.query(insertSql, [EA, ...p]), JSON.stringify(p)).rejects.toThrow(re);
  };

  it("checks de forma: país, flujo, categoría, año, periodo, unidad y cantidad", async () => {
    await bad(["es", "packaging", "paper", 2026, "Y", "kg", 1], /country/);
    await bad(["ES", "plastics", "paper", 2026, "Y", "kg", 1], /stream/);
    await bad(["ES", "packaging", "Paper", 2026, "Y", "kg", 1], /category/);
    await bad(["ES", "packaging", "", 2026, "Y", "kg", 1], /category/);
    await bad(["ES", "packaging", "a".repeat(41), 2026, "Y", "kg", 1], /category/);
    await bad(["ES", "packaging", "fresh", 2020, "Y", "kg", 1], /year/);
    await bad(["ES", "packaging", "fresh", 2101, "Y", "kg", 1], /year/);
    await bad(["ES", "packaging", "fresh", 2026, "Q5", "kg", 1], /period/);
    await bad(["ES", "packaging", "fresh", 2026, "M13", "kg", 1], /period/);
    await bad(["ES", "packaging", "fresh", 2026, "M00", "kg", 1], /period/);
    await bad(["ES", "weee", "fresh", 2026, "Y", "tonnes", 1], /unit/);
    await bad(["ES", "packaging", "fresh", 2026, "Y", "kg", -1], /quantity/);
    await bad(["ES", "packaging", "fresh", 2026, "Y", "kg", 1_000_000_001], /quantity|numeric field overflow/);
  });

  it("las unidades son enteras y el envase va siempre en kilos", async () => {
    await bad(["ES", "weee", "cat1", 2026, "Y", "units", 1.5], /epr_q_units_integer/);
    await bad(["ES", "packaging", "fresh", 2026, "Y", "units", 1], /epr_q_packaging_kg/);
    await t.db.query(insertSql, [EA, "ES", "weee", "cat1", 2026, "Y", "units", 7]);
    await t.db.query(insertSql, [EA, "ES", "batteries", "portable", 2026, "Y", "kg", 0.125]); // cero y decimales en kilos valen
    await t.db.query(insertSql, [EA, "ES", "textiles", "garments", 2026, "Y", "kg", 0]);
  });

  it("una cantidad por empresa, país, flujo, categoría, año y periodo", async () => {
    await expect(t.db.query(insertSql, [EA, "ES", "packaging", "plastic", 2026, "Y", "kg", 1])).rejects.toThrow(/epr_q_unique/);
  });

  it("F5: la misma clave y el mismo periodo da 23505 (índice único), no el error de solape: el reintento de la aplicación depende de ello", async () => {
    const code = async (p: Promise<unknown>) => {
      try { await p; return "OK"; } catch (e) { return (e as { code?: string }).code; }
    };
    expect(await code(t.as(OWNER, "aal2", insertSql, [EA, "ES", "packaging", "plastic", 2026, "Y", "kg", 1]))).toBe("23505");
    expect(await code(t.as(ADM, "aal2", insertSql, [EA, "ES", "packaging", "plastic", 2026, "Y", "kg", 2]))).toBe("23505");
    // Cambiar un periodo por otro que ya existe con la misma clave también es duplicado, no solape.
    await t.db.query(insertSql, [EA, "NL", "weee", "dup", 2026, "Q1", "kg", 1]);
    const id2 = (await t.one<{ id: string }>(insertSql + "", [EA, "NL", "weee", "dup", 2026, "Q2", "kg", 1])).id;
    expect(await code(t.as(OWNER, "aal2", `update public.epr_quantities set period = 'Q1' where id = $1`, [id2]))).toBe("23505");
    // Un solape de verdad sigue siendo el error del disparador.
    expect(await code(t.as(OWNER, "aal2", insertSql, [EA, "NL", "weee", "dup", 2026, "M02", "kg", 1]))).toBe("P0001");
  });

  it("F3: quien no puede escribir (otro cliente, member, viewer, profesional, aal1 con factor, sesión anónima) recibe la RLS, nunca «epr_period_overlap»", async () => {
    const claimsAnon = { is_anonymous: true };
    const key = [EA, "ES", "packaging", "plastic", 2026, "Q1", "kg", 1]; // solapa con la fila anual existente
    for (const who of [OTHER, MEM, VIEW, PRO, STAFF_ADMIN]) {
      await expect(t.as(who, "aal2", insertSql, key), `alta ${who}`).rejects.toThrow(/row-level security/);
    }
    await expect(t.as(OWNER, "aal2", insertSql, key, claimsAnon)).rejects.toThrow(/row-level security/);
    await expect(t.as(MFA, "aal1", insertSql, [EM, "ES", "packaging", "plastic", 2026, "Q1", "kg", 1])).rejects.toThrow(/row-level security/);
    const id = (await t.one<{ id: string }>(`select id from public.epr_quantities where entity_id = $1 limit 1`, [EA])).id;
    for (const who of [OTHER, MEM, VIEW]) {
      expect(await t.as(who, "aal2", `update public.epr_quantities set period = 'M01' where id = $1 returning id`, [id]), `cambio ${who}`).toEqual([]);
    }
  });

  it("un periodo no convive con otro que cubre los mismos meses (año, trimestre y mes)", async () => {
    const ok = (cat: string, period: string, year = 2026) => t.db.query(insertSql, [EA, "DE", "packaging", cat, year, period, "kg", 1]);
    const overlap = async (cat: string, period: string, year = 2026) => {
      await expect(ok(cat, period, year), `${cat} ${period}`).rejects.toThrow(/epr_period_overlap/);
    };
    await ok("metal", "Q1");
    await overlap("metal", "Y");
    await overlap("metal", "M02");
    await overlap("metal", "M01");
    await ok("metal", "M04"); // fuera del trimestre
    await overlap("metal", "Q2"); // M04 está dentro de Q2
    await ok("metal", "Q3");
    await ok("metal", "Q4");
    await ok("metal", "M05");
    await ok("glass", "Y"); // otra categoría
    await ok("metal", "Y", 2027); // otro año
    // El cambio de un periodo también se comprueba.
    const id = (await t.one<{ id: string }>(`select id from public.epr_quantities where entity_id = $1 and category = 'metal' and period = 'Q3' and country = 'DE'`, [EA])).id;
    await expect(t.db.query(`update public.epr_quantities set period = 'Y' where id = $1`, [id])).rejects.toThrow(/epr_period_overlap/);
    await t.db.query(`update public.epr_quantities set quantity = 9 where id = $1`, [id]); // una fila no se solapa consigo misma
    // Otra empresa con la misma clave no choca.
    await t.db.query(insertSql, [EB, "DE", "packaging", "metal", 2026, "Y", "kg", 1]);
  });

  it("tope duro de 5.000 cantidades por empresa, también en un INSERT de muchas filas", async () => {
    const E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Tope', 'DE') returning id`, [OTHER])).id;
    const many = (n: number) =>
      t.asService(
        `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity)
         select $1, 'ES', 'other', 'c' || i, 2026, 'Y', 'kg', 1 from generate_series(0, ${n - 1}) i`,
        [E],
      );
    const rows = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.epr_quantities where entity_id = $1`, [E])).n;
    await expect(many(5001)).rejects.toThrow(/hard_limit:epr_quantities/);
    expect(await rows()).toBe(0); // el INSERT falla entero: sin filas a medias
    await many(5000); // justo en el tope, sí
    expect(await rows()).toBe(5000);
    await expect(t.asService(insertSql, [E, "ES", "other", "una-mas", 2026, "Y", "kg", 1])).rejects.toThrow(/hard_limit:epr_quantities/);
  }, 180_000);

  it("al borrar la empresa se borran sus cantidades", async () => {
    const E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Borrar', 'DE') returning id`, [OTHER])).id;
    await t.db.query(insertSql, [E, "ES", "packaging", "paper", 2026, "Y", "kg", 1]);
    await t.db.query(`delete from public.entities where id = $1`, [E]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.epr_quantities where entity_id = $1`, [E])).n).toBe(0);
  });
});

describe("reversión", () => {
  it("la reversión borra la tabla y las funciones, sin tocar D1, y se puede volver a aplicar", async () => {
    const r = await createTestDb();
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const left = await r.one<{ tbl: number; fns: number; domain: number }>(
      `select (select count(*)::int from pg_class where relname = 'epr_quantities') as tbl,
              (select count(*)::int from pg_proc where proname in ('epr_quantities_overlap', 'epr_period_months')) as fns,
              (select count(*)::int from pg_class where relname = 'country_registrations') as domain`,
    );
    expect(left).toEqual({ tbl: 0, fns: 0, domain: 1 });
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))); // idempotente
    await r.db.exec(readSql(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!));
    expect((await r.one<{ n: number }>(`select count(*)::int as n from pg_policies where tablename = 'epr_quantities'`)).n).toBe(5);
  }, 60_000);
});
