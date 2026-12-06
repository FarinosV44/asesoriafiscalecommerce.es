/**
 * Productos GPSR (supabase/migrations/20261206140000_products.sql, unidad GPSR) sobre PGlite: RLS (lectura para miembros,
 * escritura solo owner y admin), aal1 con factor verificado, anónimos, personal, aislamiento entre empresas, checks, registro
 * de persona responsable de la misma empresa y de tipo gpsr_rp, tope duro, ausencia de columnas que afirmen conformidad y
 * reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206140000_products";
const OWNER = "f1000000-0000-4000-8000-000000000001";
const ADM = "f1000000-0000-4000-8000-000000000002";
const MEM = "f1000000-0000-4000-8000-000000000003";
const VIEW = "f1000000-0000-4000-8000-000000000004";
const OTHER = "f1000000-0000-4000-8000-000000000005";
const PRO = "f1000000-0000-4000-8000-000000000006";
const PRO2 = "f1000000-0000-4000-8000-000000000007";
const STAFF_ADMIN = "f1000000-0000-4000-8000-000000000008";
const MFA = "f1000000-0000-4000-8000-000000000009";

let t: TestDb;
let EA: string;
let EB: string;
let EM: string;
let pA: string; // producto de EA
let rpA: string; // registro gpsr_rp de EA
let vatA: string; // registro vat de EA
let rpB: string; // registro gpsr_rp de EB

const insertSql = `insert into public.products (entity_id, name, sku, category, countries_sold) values ($1, $2, $3, $4, $5) returning id`;
const ins = (who: string, aal: "aal1" | "aal2", entity: string, name = "Lámpara", sku: string | null = null, category = "electronics", countries: string[] = ["ES", "FR"]) =>
  t.as<{ id: string }>(who, aal, insertSql, [entity, name, sku, category, countries]);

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
  await t.db.query(`insert into public.cases (client_id, entity_id, service_id, title, assigned_to, status) values ($1, $2, 'gpsr', 'Caso', $3, 'in_progress')`, [OWNER, EA, PRO]);
  const reg = async (entity: string, kind: string, country: string) =>
    (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, $2, $3) returning id`, [entity, country, kind])).id;
  rpA = await reg(EA, "gpsr_rp", "DE");
  vatA = await reg(EA, "vat", "ES");
  rpB = await reg(EB, "gpsr_rp", "FR");
  pA = (await t.db.query<{ id: string }>(insertSql, [EA, "Auriculares", "AUR-1", "electronics", ["ES", "DE"]])).rows[0].id;
}, 60_000);

describe("estructura y privilegios", () => {
  it("la migración va después de D1 y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names.indexOf(`${MIGRATION}.sql`)).toBeGreaterThan(names.indexOf("20261203230000_app_domain.sql"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.products/);
  });

  it("RLS activada y política restrictiva mfa_required (mfa_ok y not_anonymous)", async () => {
    const r = await t.one<{ rls: boolean; qual: string }>(
      `select c.relrowsecurity as rls, (select p.qual from pg_policies p where p.tablename = 'products' and p.policyname = 'mfa_required' and p.permissive = 'RESTRICTIVE') as qual
         from pg_class c where c.oid = 'public.products'::regclass`,
    );
    expect(r.rls).toBe(true);
    expect(r.qual).toMatch(/mfa_ok\(\).*not_anonymous\(\)/s);
  });

  it("privilegios efectivos: anon nada; authenticated sin cambiar entity_id ni la autoría; service_role todo salvo cambiar entity_id", async () => {
    const q = async (role: string, priv: string, col?: string) =>
      (await t.one<{ ok: boolean }>(col ? `select has_column_privilege($1, 'public.products', $3, $2) as ok` : `select has_table_privilege($1, 'public.products', $2) as ok`, col ? [role, priv, col] : [role, priv])).ok;
    for (const p of ["select", "insert", "update", "delete"]) expect(await q("anon", p), `anon ${p}`).toBe(false);
    expect(await q("authenticated", "select")).toBe(true);
    expect(await q("authenticated", "delete")).toBe(true);
    expect(await q("authenticated", "update", "safety_information")).toBe(true);
    for (const c of ["entity_id", "created_by", "id", "created_at", "rp_kind"]) expect(await q("authenticated", "update", c), `update ${c}`).toBe(false);
    expect(await q("authenticated", "insert", "created_by")).toBe(false);
    expect(await q("authenticated", "insert", "rp_kind")).toBe(false);
    expect(await q("authenticated", "insert", "entity_id")).toBe(true);
    for (const p of ["select", "insert", "delete"]) expect(await q("service_role", p), `service ${p}`).toBe(true);
    // Auditoría de D3 (20261207120000_app_entitlements): UPDATE por columnas, sin entity_id (no se mueven filas a otra empresa).
    expect(await q("service_role", "update", "safety_information")).toBe(true);
    expect(await q("service_role", "update", "entity_id")).toBe(false);
  });

  it("F4: sin funciones ni disparadores propios de productos (el enlace al registro es una clave foránea compuesta)", async () => {
    expect((await t.db.query(`select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_private' and p.proname like 'product%'`)).rows).toEqual([]);
    const trg = (await t.db.query<{ tgname: string }>(`select tgname from pg_trigger where tgrelid = 'public.products'::regclass and not tgisinternal order by 1`)).rows.map((r) => r.tgname);
    // products_plan, products_plan_identity y products_cap_rows/_stmt son genéricas de D3 (plan_feature_guard, plan_identity_guard y
    // entity_row_cap_fast, en app_private): ninguna es una función propia de productos.
    expect(trg).toEqual(["products_author", "products_cap", "products_cap_rows", "products_cap_stmt", "products_plan", "products_plan_identity", "products_updated"]);
    const fk = await t.one<{ def: string }>(`select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'products_rp_registration_fk'`);
    expect(fk.def).toMatch(/FOREIGN KEY \(responsible_person_registration_id, entity_id, rp_kind\) REFERENCES country_registrations\(id, entity_id, kind\) ON DELETE SET NULL \(responsible_person_registration_id\)/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_constraint where conname = 'products_rp_kind_check'`)).n).toBe(1);
  });

  it("la tabla NO tiene ninguna columna que afirme conformidad, seguridad o revisión por ECC", async () => {
    const cols = (await t.db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'products'`)).rows.map((r) => r.column_name);
    expect(cols.sort()).toEqual([
      "category", "countries_sold", "created_at", "created_by", "entity_id", "has_eu_responsible_person", "id", "listing_information",
      "manufacturer_identified", "manufacturer_in_eu", "name", "notes", "own_brand", "responsible_person_registration_id", "rp_kind",
      "safety_information", "sku", "technical_documentation", "traceability", "updated_at",
    ]);
    for (const c of cols) expect(c, c).not.toMatch(/complian|conform|certif|approved|reviewed|status|safe_product|is_safe/i);
  });

  it("ninguna política da acceso por is_admin() ni por el rol del personal", async () => {
    const r = await t.one<{ n: number }>(`select count(*)::int as n from pg_policies where tablename = 'products' and coalesce(qual, '') || coalesce(with_check, '') ~ 'is_admin|staff_role'`);
    expect(r.n).toBe(0);
  });
});

describe("lectura: miembros y profesional asignado; nadie más", () => {
  for (const who of [OWNER, ADM, MEM, VIEW]) {
    it(`miembro ${who.slice(-1)} lee los productos de su empresa`, async () => {
      expect((await t.as(who, "aal1", `select id from public.products where entity_id = $1`, [EA])).length).toBe(1);
    });
  }

  it("el profesional con expediente abierto asignado lee con aal2, no con aal1", async () => {
    expect((await t.as(PRO, "aal2", `select id from public.products where entity_id = $1`, [EA])).length).toBe(1);
    expect(await t.as(PRO, "aal1", `select id from public.products where entity_id = $1`, [EA])).toEqual([]);
  });

  it("otro cliente, el profesional sin expediente y el administrador del despacho no leen nada (aal1 y aal2)", async () => {
    for (const who of [OTHER, PRO2, STAFF_ADMIN]) for (const aal of ["aal1", "aal2"] as const) {
      expect(await t.as(who, aal, `select id from public.products where entity_id = $1`, [EA]), `${who} ${aal}`).toEqual([]);
    }
  });

  it("un anónimo sin sesión: permission denied; una sesión anónima de Supabase no ve ni escribe", async () => {
    await expect(t.as(null, "aal1", `select * from public.products`)).rejects.toThrow(/permission denied/);
    expect(await t.as(OWNER, "aal1", `select id from public.products`, [], { is_anonymous: true })).toEqual([]);
    await expect(t.as(OWNER, "aal1", insertSql, [EA, "Anon", null, "toys", []], { is_anonymous: true })).rejects.toThrow();
  });

  it("con factor verificado y sesión aal1 no se lee ni se escribe; con aal2, sí", async () => {
    await t.db.query(`insert into public.products (entity_id, name, category) values ($1, 'Mfa', 'general')`, [EM]);
    expect(await t.as(MFA, "aal1", `select id from public.products`)).toEqual([]);
    await expect(ins(MFA, "aal1", EM)).rejects.toThrow();
    expect(await t.as(MFA, "aal1", `update public.products set notes = 'x' returning id`)).toEqual([]);
    expect(await t.as(MFA, "aal1", `delete from public.products returning id`)).toEqual([]);
    expect((await t.as(MFA, "aal2", `select id from public.products`)).length).toBe(1);
    await expect(ins(MFA, "aal2", EM, "Otro")).resolves.toHaveLength(1);
  });
});

describe("escritura: solo owner y admin de la empresa", () => {
  it("owner y admin escriben (alta, cambio y borrado)", async () => {
    for (const [who, name] of [[OWNER, "P-owner"], [ADM, "P-admin"]] as const) {
      const id = (await ins(who, "aal2", EA, name))[0].id;
      expect(await t.as(who, "aal2", `update public.products set safety_information = true where id = $1 returning id`, [id])).toHaveLength(1);
      expect(await t.as(who, "aal2", `delete from public.products where id = $1 returning id`, [id])).toHaveLength(1);
    }
  });

  it("member y viewer leen pero no escriben", async () => {
    for (const who of [MEM, VIEW]) {
      await expect(ins(who, "aal2", EA, "Nuevo"), `alta ${who}`).rejects.toThrow(/row-level security/);
      expect(await t.as(who, "aal2", `update public.products set notes = 'x' where id = $1 returning id`, [pA]), `cambio ${who}`).toEqual([]);
      expect(await t.as(who, "aal2", `delete from public.products where id = $1 returning id`, [pA]), `borrado ${who}`).toEqual([]);
    }
    expect((await t.one<{ notes: string | null }>(`select notes from public.products where id = $1`, [pA])).notes).toBeNull();
  });

  it("otro cliente no escribe en la empresa ajena (IDOR), ni mueve un producto suyo a ella", async () => {
    await expect(ins(OTHER, "aal2", EA, "Intruso")).rejects.toThrow(/row-level security/);
    expect(await t.as(OTHER, "aal2", `update public.products set notes = 'x' where id = $1 returning id`, [pA])).toEqual([]);
    expect(await t.as(OTHER, "aal2", `delete from public.products where id = $1 returning id`, [pA])).toEqual([]);
    const own = (await ins(OTHER, "aal2", EB, "Mío"))[0].id;
    await expect(t.as(OTHER, "aal2", `update public.products set entity_id = $2 where id = $1`, [own, EA])).rejects.toThrow(/permission denied/);
  });

  it("el profesional y el administrador del despacho no escriben", async () => {
    for (const who of [PRO, STAFF_ADMIN]) await expect(ins(who, "aal2", EA, "Staff"), who).rejects.toThrow(/row-level security/);
    expect(await t.as(PRO, "aal2", `update public.products set notes = 'x' where id = $1 returning id`, [pA])).toEqual([]);
  });

  it("la autoría la fija la base y no se concede al cliente", async () => {
    const id = (await ins(ADM, "aal2", EA, "Autoría"))[0].id;
    expect((await t.one<{ created_by: string }>(`select created_by from public.products where id = $1`, [id])).created_by).toBe(ADM);
    await expect(t.as(OWNER, "aal2", `insert into public.products (entity_id, name, category, created_by) values ($1, 'x', 'toys', $2)`, [EA, ADM])).rejects.toThrow(/permission denied/);
  });
});

describe("integridad en la base de datos", () => {
  const bad = async (sql: string, params: unknown[], re: RegExp) => {
    await expect(t.db.query(sql, params), sql).rejects.toThrow(re);
  };

  it("checks de forma: nombre, SKU, categoría y países de venta", async () => {
    await bad(insertSql, [EA, "", null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "   ", null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "x".repeat(161), null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "Con\nsalto", null, "toys", []], /products_name_check/);
    // F1 de la auditoría: tope sobre el texto SIN recortar y el nombre ya viene recortado (un cliente no guarda 8 MB de espacios).
    await bad(insertSql, [EA, " Lámpara", null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "Lámpara ", null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "Lámpara" + " ".repeat(200), null, "toys", []], /products_name_check/);
    await bad(insertSql, [EA, "L" + " ".repeat(1_000_000), null, "toys", []], /products_name_check/);
    await t.db.query(insertSql, [EA, "x".repeat(160), "LARGO-160", "toys", []]);
    await bad(insertSql, [EA, "Bien", "", "toys", []], /products_sku_check/);
    await bad(insertSql, [EA, "Bien", " espacio", "toys", []], /products_sku_check/);
    await bad(insertSql, [EA, "Bien", "x".repeat(65), "toys", []], /products_sku_check/);
    await bad(insertSql, [EA, "Bien", null, "digital", []], /products_category_check/);
    await bad(insertSql, [EA, "Bien", null, "compliant", []], /products_category_check/);
    await bad(insertSql, [EA, "Bien", null, "toys", ["es"]], /countries_sold/);
    await bad(insertSql, [EA, "Bien", null, "toys", ["ES", "ES"]], /countries_sold/);
    await bad(insertSql, [EA, "Bien", null, "toys", ["ES", "FR", "ES"]], /countries_sold/);
    await bad(insertSql, [EA, "Bien", null, "toys", ["ES", "ESS"]], /countries_sold/);
    await bad(insertSql, [EA, "Bien", null, "toys", [null]], /countries_sold/);
    await bad(insertSql, [EA, "Bien", null, "toys", ["ES", null]], /countries_sold/);
    await t.db.query(insertSql, [EA, "Tres países", "TRES-1", "toys", ["ES", "FR", "DE"]]);
    await t.db.query(insertSql, [EA, "Sin países", "SIN-1", "toys", []]);
    await bad(insertSql, [EA, "Bien", null, "toys", Array.from({ length: 41 }, (_, i) => String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26)))], /countries_sold/);
    await bad(`insert into public.products (entity_id, name, category, notes) values ($1, 'Bien', 'toys', $2)`, [EA, "n".repeat(1001)], /products_notes_check/);
  });

  it("el SKU es único por empresa (varios sin SKU valen; el mismo SKU en otra empresa, también)", async () => {
    await bad(insertSql, [EA, "Repetido", "AUR-1", "electronics", []], /products_sku_unique/);
    await t.db.query(insertSql, [EA, "Sin sku 1", null, "general", []]);
    await t.db.query(insertSql, [EA, "Sin sku 2", null, "general", []]);
    await t.db.query(insertSql, [EB, "Otra empresa", "AUR-1", "general", []]);
  });

  it("los tres valores de cada dato (consta, falta, sin responder) se guardan tal cual", async () => {
    const id = (await t.one<{ id: string }>(
      `insert into public.products (entity_id, name, category, manufacturer_identified, safety_information, traceability, technical_documentation, listing_information)
       values ($1, 'Tres valores', 'general', true, false, null, true, false) returning id`,
      [EA],
    )).id;
    expect(await t.one(`select manufacturer_identified, safety_information, traceability, technical_documentation, listing_information from public.products where id = $1`, [id])).toEqual({
      manufacturer_identified: true, safety_information: false, traceability: null, technical_documentation: true, listing_information: false,
    });
  });

  it("registro de persona responsable: de la misma empresa, de tipo gpsr_rp y solo con «sí tiene»", async () => {
    const sql = `insert into public.products (entity_id, name, category, has_eu_responsible_person, responsible_person_registration_id) values ($1, $2, 'general', $3, $4) returning id`;
    await t.db.query(sql, [EA, "Con registro", true, rpA]);
    // F4: clave foránea compuesta (registro, empresa, tipo fijo gpsr_rp); sin disparador, sin mensajes distintos por causa.
    await bad(sql, [EA, "Registro ajeno", true, rpB], /products_rp_registration_fk/);
    await bad(sql, [EA, "Registro de IVA", true, vatA], /products_rp_registration_fk/);
    await bad(sql, [EA, "Registro inexistente", true, "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f"], /products_rp_registration_fk/);
    await bad(sql, [EA, "Sin respuesta", null, rpA], /products_rp_registration_needs_yes/);
    await bad(sql, [EA, "Dice que no", false, rpA], /products_rp_registration_needs_yes/);
    // Al cambiar el enlace de un producto existente también se comprueba.
    await bad(`update public.products set responsible_person_registration_id = $2 where id = $1`, [pA, rpB], /products_rp_registration_needs_yes|products_rp_registration_fk/);
    await t.db.query(`update public.products set has_eu_responsible_person = true, responsible_person_registration_id = $2 where id = $1`, [pA, rpA]);
    await bad(`update public.products set responsible_person_registration_id = $2 where id = $1`, [pA, rpB], /products_rp_registration_fk/);
    // Mientras haya un producto enlazado, el registro no cambia de tipo ni de empresa (el miembro que lo edita recibe un error de clave foránea).
    await bad(`update public.country_registrations set kind = 'vat' where id = $1`, [rpA], /products_rp_registration_fk/);
    await t.db.query(`update public.products set responsible_person_registration_id = null where id = $1`, [pA]);
    await t.db.query(`update public.products set has_eu_responsible_person = true, responsible_person_registration_id = $2 where id = $1`, [pA, rpA]);
    // Borrar el registro deja el producto sin enlace (no lo borra).
    const tmp = (await t.one<{ id: string }>(`insert into public.country_registrations (entity_id, country, kind) values ($1, 'FR', 'gpsr_rp') returning id`, [EA])).id;
    const pid = (await t.one<{ id: string }>(sql, [EA, "Enlazado", true, tmp])).id;
    await t.db.query(`delete from public.country_registrations where id = $1`, [tmp]);
    expect(await t.one(`select responsible_person_registration_id as r, has_eu_responsible_person as h from public.products where id = $1`, [pid])).toEqual({ r: null, h: true });
  });

  it("un cliente no usa el registro de otra empresa ni siquiera cuando la RLS le deja escribir en la suya", async () => {
    await expect(
      t.as(OTHER, "aal2", `insert into public.products (entity_id, name, category, has_eu_responsible_person, responsible_person_registration_id) values ($1, 'x', 'general', true, $2)`, [EB, rpA]),
    ).rejects.toThrow(/products_rp_registration_fk/);
  });

  it("F3/F4: quien no puede escribir recibe SIEMPRE la respuesta de la RLS, sin pistas sobre registros ajenos, su tipo ni los topes", async () => {
    const sql = `insert into public.products (entity_id, name, category, has_eu_responsible_person, responsible_person_registration_id) values ($1, 'x', 'general', true, $2)`;
    const unknown = "0f0f0f0f-0f0f-4f0f-8f0f-0f0f0f0f0f0f";
    for (const rid of [rpA, vatA, unknown]) {
      await expect(t.as(OTHER, "aal2", sql, [EA, rid]), `otra empresa, registro ${rid}`).rejects.toThrow(/row-level security/);
      await expect(t.as(MEM, "aal2", sql, [EA, rid]), `member, registro ${rid}`).rejects.toThrow(/row-level security/);
      await expect(t.as(MFA, "aal1", sql, [EM, rid]), `aal1 con factor, registro ${rid}`).rejects.toThrow(/row-level security/);
      await expect(t.as(OWNER, "aal2", sql, [EA, rid], { is_anonymous: true }), `sesión anónima, registro ${rid}`).rejects.toThrow(/row-level security/);
    }
  });

  it("tope duro de 2.000 productos por empresa, también en un INSERT de muchas filas", async () => {
    const E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Tope', 'DE') returning id`, [OTHER])).id;
    const many = (n: number) => t.asService(`insert into public.products (entity_id, name, category) select $1, 'P' || i, 'general' from generate_series(0, ${n - 1}) i`, [E]);
    const rows = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.products where entity_id = $1`, [E])).n;
    await expect(many(2001)).rejects.toThrow(/hard_limit:products/);
    expect(await rows()).toBe(0);
    await many(2000);
    expect(await rows()).toBe(2000);
    await expect(t.asService(insertSql, [E, "una más", null, "general", []])).rejects.toThrow(/hard_limit:products/);
  }, 120_000);

  it("al borrar la empresa se borran sus productos", async () => {
    const E = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, 'Borrar', 'DE') returning id`, [OTHER])).id;
    await t.db.query(insertSql, [E, "Adiós", null, "general", []]);
    await t.db.query(`delete from public.entities where id = $1`, [E]);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.products where entity_id = $1`, [E])).n).toBe(0);
  });
});

describe("reversión", () => {
  it("la reversión borra la tabla y las funciones, sin tocar D1, y se puede volver a aplicar", async () => {
    const r = await createTestDb();
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const left = await r.one<{ tbl: number; fns: number; domain: number }>(
      `select (select count(*)::int from pg_class where relname = 'products') as tbl,
              (select count(*)::int from pg_constraint where conname = 'country_registrations_id_entity_kind_key') as fns,
              (select count(*)::int from pg_class where relname = 'country_registrations') as domain`,
    );
    expect(left).toEqual({ tbl: 0, fns: 0, domain: 1 });
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))); // idempotente
    await r.db.exec(readSql(migrationFiles().find((f) => f.endsWith(`${MIGRATION}.sql`))!));
    expect((await r.one<{ n: number }>(`select count(*)::int as n from pg_policies where tablename = 'products'`)).n).toBe(5);
  }, 60_000);
});
