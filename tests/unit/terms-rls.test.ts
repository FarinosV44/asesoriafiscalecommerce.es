/**
 * LEGAL-2, auditoría M1: la aceptación vigente de las condiciones se exige también en la BASE DE DATOS, no solo en las guardas de
 * Next. Quien no ha aceptado (alta con Google sin pasar por /aceptar-condiciones/, versión nueva sin aceptar, o solo la política de
 * privacidad) no escribe nada por la Data API de Supabase ni por las RPC del cliente; sí lee y exporta lo suyo, y sí puede aceptar.
 *
 * Las listas salen del CATÁLOGO: toda tabla de public en la que authenticated puede escribir debe llevar terms_required_* y toda
 * función de public que authenticated puede ejecutar y que escribe (volátil) debe llamar a terms_ok() o estar en la lista revisada
 * de exentas. Una tabla o una RPC nueva que se olvide de la aceptación hace fallar esta prueba.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { createTestDb, type TestDb } from "./helpers/pglite";
import { seedUserData } from "./helpers/seed-user";

/** Tablas de public con algún privilegio de escritura para authenticated (lo que la Data API deja intentar). */
const CLIENT_WRITABLE = [
  "calendar_feed_tokens", "case_messages", "cases", "country_registrations", "custom_deadlines", "deadline_alert_prefs", "deadline_marks", "documents",
  "entities", "epr_quantities", "oss_sales", "products", "profiles", "sales_imports",
].sort();

/**
 * Funciones volátiles de public que authenticated ejecuta SIN exigir terms_ok(), con el motivo. Todo lo demás que escribe la exige.
 */
const EXEMPT_RPC: Record<string, string> = {
  accept_terms: "es la aceptación de las condiciones (SECURITY DEFINER; solo la versión vigente, para quien llama)",
  accept_privacy_policy: "forma parte de la aceptación en /aceptar-condiciones/ (antes de accept_terms)",
  set_marketing_consent: "retirar (o dar) el consentimiento comercial nunca se condiciona a aceptar las condiciones",
};

const OK = "dddddddd-0000-4000-8000-000000000001"; // aceptó lo vigente (como tras /aceptar-condiciones/)
const NONE = "dddddddd-0000-4000-8000-000000000002"; // nunca aceptó nada (alta con Google, sin pasar por la pantalla)
const PRIV = "dddddddd-0000-4000-8000-000000000003"; // solo la política de privacidad (accept_privacy_policy por su cuenta)
const SEEDED = "dddddddd-0000-4000-8000-000000000004"; // datos en todas las tablas, sin aceptación (luego acepta)
let t: TestDb;
let seededEntity: string;

const rlsError = /row-level security|terms_not_accepted/i;

async function writableTables(db: TestDb) {
  return (await db.db.query<{ t: string; ins: boolean; upd: boolean; del: boolean }>(
    `select c.relname as t,
            has_any_column_privilege('authenticated', c.oid, 'INSERT') as ins,
            has_any_column_privilege('authenticated', c.oid, 'UPDATE') as upd,
            has_table_privilege('authenticated', c.oid, 'DELETE') as del
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and (has_any_column_privilege('authenticated', c.oid, 'INSERT') or has_any_column_privilege('authenticated', c.oid, 'UPDATE')
             or has_table_privilege('authenticated', c.oid, 'DELETE'))
      order by 1`,
  )).rows;
}

/** Una inserción válida por tabla con privilegio de INSERT ($1 = empresa de SEEDED, $2 = SEEDED). */
const INSERTS: Record<string, string> = {
  cases: `insert into public.cases (client_id, entity_id, service_id, title) values ($2, $1, 'oss-registration', 'Alta OSS')`, // id del catálogo: la base lo exige desde D9
  case_messages: `insert into public.case_messages (case_id, author_id, body) select id, $2, 'hola' from public.cases where entity_id = $1 and status = 'requested' limit 1`,
  country_registrations: `insert into public.country_registrations (entity_id, country, kind, status, managed_by, representative) values ($1, 'IT', 'vat', 'planned', 'client', 'none')`,
  oss_sales: `insert into public.oss_sales (entity_id, year, month, destination_country, net_amount_cents) values ($1, 2026, 11, 'IT', 1000)`,
  deadline_marks: `insert into public.deadline_marks (entity_id, deadline_key, state, calendar_version) values ($1, 'oss-2026-2', 'filed', '2026.11-c3')`,
  custom_deadlines: `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-01-31', 'Renovar')`,
  deadline_alert_prefs: `insert into public.deadline_alert_prefs (entity_id, user_id, topic, days_before) values ($1, $2, 'ioss', 5)`,
  epr_quantities: `insert into public.epr_quantities (entity_id, country, stream, category, year, period, unit, quantity) values ($1, 'ES', 'packaging', 'paper', 2026, 'Q2', 'kg', 10)`,
  // El enlace .ics (D6): SEEDED ya tiene el suyo; ON CONFLICT DO NOTHING no evita la comprobación de la política, así que sin aceptación sigue fallando.
  calendar_feed_tokens: `insert into public.calendar_feed_tokens (entity_id, user_id, token_hash) values ($1, $2, repeat('e', 64)) on conflict (entity_id, user_id) do nothing`,
  products: `insert into public.products (entity_id, name, category) values ($1, 'Taza', 'general')`,
};

const insertParams = (sql: string) => (sql.includes("$2") ? [seededEntity, SEEDED] : [seededEntity]);

beforeAll(async () => {
  t = await createTestDb();
  await t.users(OK);
  await t.pendingUsers(NONE, PRIV, SEEDED);
  await seedUserData(t.db, SEEDED, "DE123456789");
  seededEntity = (await t.one<{ id: string }>(`select entity_id as id from public.entity_members where user_id = $1`, [SEEDED])).id;
  // Un expediente abierto (el de seedUserData está cerrado): el mensaje solo se rechaza por la aceptación.
  await t.db.query(`insert into public.cases (client_id, entity_id, service_id, title) values ($1, $2, 'oss', 'Abierto')`, [SEEDED, seededEntity]);
}, 60_000);

describe("catálogo: ninguna tabla ni RPC del cliente queda fuera", () => {
  it("las tablas en las que authenticated puede escribir son exactamente las revisadas", async () => {
    expect((await writableTables(t)).map((r) => r.t)).toEqual(CLIENT_WRITABLE);
  });

  it("cada una lleva terms_required_insert / _update / _delete RESTRICTIVAS con terms_ok() (y SELECT queda abierto)", async () => {
    for (const { t: table } of await writableTables(t)) {
      const pol = (await t.db.query<{ policyname: string; cmd: string; permissive: string; roles: string; qual: string | null; with_check: string | null }>(
        `select policyname, cmd, permissive, roles::text as roles, qual, with_check from pg_policies
          where schemaname = 'public' and tablename = $1 and policyname like 'terms_required%' order by policyname`,
        [table],
      )).rows;
      expect(pol.map((p) => [p.policyname, p.cmd]), table).toEqual([
        ["terms_required_delete", "DELETE"],
        ["terms_required_insert", "INSERT"],
        ["terms_required_update", "UPDATE"],
      ]);
      for (const p of pol) {
        expect(p.permissive, `${table} ${p.policyname}`).toBe("RESTRICTIVE");
        expect(p.roles, `${table} ${p.policyname}`).toBe("{authenticated}");
        if (p.cmd !== "INSERT") expect(p.qual, `${table} ${p.policyname}`).toMatch(/terms_ok\(\)/);
        if (p.cmd !== "DELETE") expect(p.with_check, `${table} ${p.policyname}`).toMatch(/terms_ok\(\)/);
      }
    }
  });

  it("toda RPC de public que authenticated ejecuta y escribe exige terms_ok(), salvo las exentas revisadas", async () => {
    const fns = (await t.db.query<{ name: string; volatile: boolean; src: string }>(
      `select p.proname as name, p.provolatile = 'v' as volatile, p.prosrc as src
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prokind = 'f' and has_function_privilege('authenticated', p.oid, 'execute')
          and p.prorettype <> 'trigger'::regtype
        order by 1`,
    )).rows;
    const writers = fns.filter((f) => f.volatile);
    expect(writers.map((f) => f.name)).toEqual(expect.arrayContaining(["create_entity", "delete_entity", "open_client_case", ...Object.keys(EXEMPT_RPC)]));
    for (const f of writers) {
      if (f.name in EXEMPT_RPC) {
        expect(f.src, f.name).not.toMatch(/terms_ok\(\)/);
        continue;
      }
      // Las de usuarios de la empresa (TEAM) pasan todas por app_private.team_require_user(), que exige la aceptación (comprobado abajo).
      if (/:=\s*app_private\.team_require_user\(\)/.test(f.src)) continue;
      expect(f.src, `${f.name}: llama a terms_ok() o añádela a EXEMPT_RPC con su motivo`).toMatch(/if not app_private\.terms_ok\(\) then\s+raise exception 'terms_not_accepted'/);
    }
    const helper = (await t.one<{ src: string }>(
      `select p.prosrc as src from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_private' and p.proname = 'team_require_user'`,
    )).src;
    expect(helper).toMatch(/if not app_private\.terms_ok\(\) then\s+raise exception 'terms_not_accepted'/);
    // Las no volátiles no pueden escribir (Postgres lo impide en STABLE e IMMUTABLE).
    for (const f of fns.filter((x) => !x.volatile)) expect(f.src, f.name).not.toMatch(/\b(insert|update|delete)\b\s+(into|from)?\s*public\./i);
  });

  it("terms_ok: SECURITY DEFINER, search_path vacío, solo la ejecuta authenticated", async () => {
    const r = await t.one<{ secdef: boolean; cfg: string[]; anon: boolean; auth: boolean; pub: boolean }>(
      `select p.prosecdef as secdef, p.proconfig as cfg, has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('public', p.oid, 'execute') as pub
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app_private' and p.proname = 'terms_ok'`,
    );
    expect(r).toMatchObject({ secdef: true, anon: false, auth: true, pub: false });
    expect(r.cfg).toContain('search_path=""');
  });
});

describe("sin aceptación no se escribe (sonda de la auditoría: la Data API directa)", () => {
  it("terms_ok solo mira el perfil propio", async () => {
    expect((await t.as<{ ok: boolean }>(OK, "aal1", `select app_private.terms_ok() as ok`))[0].ok).toBe(true);
    expect((await t.as<{ ok: boolean }>(NONE, "aal1", `select app_private.terms_ok() as ok`))[0].ok).toBe(false);
    await expect(t.as(null, "aal1", `select app_private.terms_ok()`)).rejects.toThrow(/permission denied/i);
  });

  it("expediente y mensaje directos: rechazados", async () => {
    await expect(t.as(NONE, "aal1", `insert into public.cases (client_id, service_id, title) values ($1, 'vat-registration', 'Need VAT in ES')`, [NONE])).rejects.toThrow(rlsError);
    const c = (await t.one<{ id: string }>(`insert into public.cases (client_id, service_id, title) values ($1, 'oss', 'Del personal') returning id`, [NONE])).id;
    await expect(t.as(NONE, "aal1", `insert into public.case_messages (case_id, author_id, body) values ($1, $2, 'hola')`, [c, NONE])).rejects.toThrow(rlsError);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.case_messages where case_id = $1`, [c])).n).toBe(0);
  });

  it("accept_privacy_policy sola no basta: create_entity responde terms_not_accepted", async () => {
    await expect(t.as(NONE, "aal1", `select public.create_entity('Acme SAS', 'FR', null)`)).rejects.toThrow(/terms_not_accepted/);
    expect((await t.as<{ ok: boolean }>(PRIV, "aal1", `select public.accept_privacy_policy($1) as ok`, [PRIVACY_POLICY_VERSION]))[0].ok).toBe(true);
    await expect(t.as(PRIV, "aal1", `select public.create_entity('Acme SAS', 'FR', null)`)).rejects.toThrow(/terms_not_accepted/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.entity_members where user_id = $1`, [PRIV])).n).toBe(0);
  });

  it("usuarios de la empresa (TEAM): sin aceptación no se acepta una invitación ni se invita (terms_not_accepted)", async () => {
    const count = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.entity_invitations where entity_id = $1`, [seededEntity])).n;
    const before = await count();
    await expect(t.as(NONE, "aal1", `select public.team_accept($1)`, ["a".repeat(64)])).rejects.toThrow(/terms_not_accepted/);
    await expect(t.as(SEEDED, "aal1", `select public.team_invite($1, 'x@example.test', 'member', $2)`, [seededEntity, "b".repeat(64)])).rejects.toThrow(/terms_not_accepted/);
    expect(await count()).toBe(before);
  });

  it("open_client_case y delete_entity sobre su propia empresa: terms_not_accepted", async () => {
    await expect(t.as(SEEDED, "aal1", `select public.open_client_case($1, 'oss-registration', 'OSS', 'body')`, [seededEntity])).rejects.toThrow(/terms_not_accepted/);
    await expect(t.as(SEEDED, "aal1", `select public.delete_entity($1)`, [seededEntity])).rejects.toThrow(/terms_not_accepted/);
    expect((await t.one<{ n: number }>(`select count(*)::int as n from public.entities where id = $1`, [seededEntity])).n).toBe(1);
  });


  it("INSERT en cada tabla con privilegio de inserción: rechazado (y la lista de pruebas cubre el catálogo)", async () => {
    const insertable = (await writableTables(t)).filter((r) => r.ins).map((r) => r.t).sort();
    expect(Object.keys(INSERTS).sort()).toEqual(insertable);
    for (const [table, sql] of Object.entries(INSERTS)) {
      await expect(t.as(SEEDED, "aal1", sql, insertParams(sql)), table).rejects.toThrow(rlsError);
    }
  });

  /** Una columna que authenticated puede actualizar en cada tabla (para un UPDATE sin cambio real). */
  async function updatableColumn(table: string): Promise<string> {
    return (await t.one<{ c: string }>(
      `select min(column_name) as c from information_schema.column_privileges
        where table_schema = 'public' and table_name = $1 and grantee = 'authenticated' and privilege_type = 'UPDATE'`,
      [table],
    )).c;
  }
  /** Tablas cuya columna actualizable no se puede leer (sin SELECT sobre ella): el UPDATE usa un valor literal en vez de `c = c`. */
  const UPDATE_SET: Record<string, string> = { calendar_feed_tokens: "token_hash = repeat('f', 64)" }; // D6: el cliente escribe el resumen pero no lo lee
  /** Filtro de las filas de SEEDED en cada tabla y su parámetro ($1). */
  const scope = (table: string): [string, string] =>
    table === "profiles"
      ? ["id = $1", SEEDED]
      : table === "entities"
        ? ["id = $1", seededEntity]
        : table === "case_messages"
          ? ["case_id in (select c.id from public.cases c where c.entity_id = $1)", seededEntity]
          : ["entity_id = $1", seededEntity];

  it("UPDATE y DELETE en cada tabla con ese privilegio: no tocan ninguna fila; SELECT sigue viendo los datos", async () => {
    for (const r of await writableTables(t)) {
      const [where, param] = scope(r.t);
      const count = async () => (await t.one<{ n: number }>(`select count(*)::int as n from public.${r.t} where ${where}`, [param])).n;
      const before = await count();
      expect(before, `${r.t}: hay filas de prueba`).toBeGreaterThan(0);
      expect((await t.as(SEEDED, "aal1", `select 1 from public.${r.t} where ${where}`, [param])).length, `${r.t}: se lee sin aceptación`).toBeGreaterThan(0);
      if (r.upd) {
        const col = await updatableColumn(r.t);
        const rows = await t.as(SEEDED, "aal1", `update public.${r.t} set ${UPDATE_SET[r.t] ?? `${col} = ${col}`} where ${where} returning 1`, [param]);
        expect(rows.length, `${r.t}: update sin aceptación`).toBe(0);
      }
      if (r.del) {
        expect(await t.as(SEEDED, "aal1", `delete from public.${r.t} where ${where} returning 1`, [param]), `${r.t}: delete sin aceptación`).toEqual([]);
        expect(await count(), `${r.t}: delete sin aceptación`).toBe(before);
      }
    }
  });

  it("el perfil propio no se edita sin aceptación (sin error: cero filas), pero se lee", async () => {
    expect(await t.as(NONE, "aal1", `update public.profiles set full_name = 'Nadie' where id = $1 returning id`, [NONE])).toEqual([]);
    expect((await t.as<{ full_name: string | null }>(NONE, "aal1", `select full_name from public.profiles where id = $1`, [NONE]))[0].full_name).toBeNull();
  });
});

describe("lo que sigue abierto sin aceptación", () => {
  it("aceptar (política y condiciones) y el consentimiento comercial", async () => {
    const U = "dddddddd-0000-4000-8000-000000000010";
    await t.pendingUsers(U);
    await t.as(U, "aal1", `select public.set_marketing_consent(true)`);
    await t.as(U, "aal1", `select public.set_marketing_consent(false)`);
    expect((await t.as<{ ok: boolean }>(U, "aal1", `select public.accept_privacy_policy($1) as ok`, [PRIVACY_POLICY_VERSION]))[0].ok).toBe(true);
    expect((await t.as<{ ok: boolean }>(U, "aal1", `select public.accept_terms($1, true) as ok`, [TERMS_VERSION]))[0].ok).toBe(true);
    expect((await t.as<{ ok: boolean }>(U, "aal1", `select app_private.terms_ok() as ok`))[0].ok).toBe(true);
  });

  it("leer lo suyo: perfil, empresa, registros, ventas, historial de aceptaciones", async () => {
    for (const sql of [
      `select 1 from public.entities where id = $1`,
      `select 1 from public.country_registrations where entity_id = $1`,
      `select 1 from public.oss_sales where entity_id = $1`,
      `select 1 from public.products where entity_id = $1`,
    ]) expect((await t.as(SEEDED, "aal1", sql, [seededEntity])).length, sql).toBeGreaterThan(0);
    expect((await t.as(SEEDED, "aal1", `select 1 from public.profiles where id = $1`, [SEEDED])).length).toBe(1);
  });
});

describe("con la aceptación vigente se escribe; al subir la versión se vuelve a cerrar", () => {
  it("tras aceptar, las mismas escrituras pasan", async () => {
    expect((await t.as<{ ok: boolean }>(SEEDED, "aal1", `select public.accept_privacy_policy($1) as ok`, [PRIVACY_POLICY_VERSION]))[0].ok).toBe(true);
    expect((await t.as<{ ok: boolean }>(SEEDED, "aal1", `select public.accept_terms($1, true) as ok`, [TERMS_VERSION]))[0].ok).toBe(true);
    // Las mismas inserciones que antes se rechazaban: ahora pasan (el rechazo era por la aceptación, no por otra regla).
    for (const [table, sql] of Object.entries(INSERTS)) await t.as(SEEDED, "aal1", sql, insertParams(sql)).catch((e) => { throw new Error(`${table}: ${e.message}`); });
    expect((await t.as(SEEDED, "aal1", `update public.profiles set full_name = 'Sí' where id = $1 returning id`, [SEEDED])).length).toBe(1);
    expect((await t.as(SEEDED, "aal1", `delete from public.custom_deadlines where entity_id = $1 and title = 'Renovar' returning id`, [seededEntity])).length).toBe(1);
    // RPC del cliente con quien aceptó (SEEDED ya agotó el tope diario de expedientes con las inserciones de arriba).
    const e = (await t.as<{ id: string }>(OK, "aal1", `select public.create_entity('Acme SAS', 'FR', null) as id`))[0].id;
    expect(e).toMatch(/^[0-9a-f-]{36}$/);
    expect((await t.as<{ id: string }>(OK, "aal1", `select public.open_client_case($1, 'oss-registration', 'OSS', 'body') as id`, [e]))[0].id).toMatch(/^[0-9a-f-]{36}$/);
    const spare = (await t.as<{ id: string }>(OK, "aal1", `select public.create_entity('Para borrar SL', 'FR', null) as id`))[0].id;
    expect((await t.as<{ ok: boolean }>(OK, "aal1", `select public.delete_entity($1) as ok`, [spare]))[0].ok).toBe(true);
  });

  it("una versión vigente posterior deja sin escritura a quien aceptó la anterior, hasta que acepta la nueva", async () => {
    const f = await createTestDb();
    const U = "dddddddd-0000-4000-8000-000000000020";
    await f.users(U);
    const E = (await f.as<{ id: string }>(U, "aal1", `select public.create_entity('Antes SL', 'ES', null) as id`))[0].id;
    await f.db.exec(`create or replace function app_private.current_terms_version() returns text language sql immutable set search_path = '' as $$ select '2999-01-01'::text $$`);
    await expect(f.as(U, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-01-31', 'X')`, [E])).rejects.toThrow(rlsError);
    await expect(f.as(U, "aal1", `select public.create_entity('Después SL', 'ES', null)`)).rejects.toThrow(/terms_not_accepted/);
    expect((await f.as(U, "aal1", `select 1 from public.entities where id = $1`, [E])).length).toBe(1); // lectura abierta
    expect((await f.as<{ ok: boolean }>(U, "aal1", `select public.accept_terms('2999-01-01', true) as ok`))[0].ok).toBe(true);
    await f.as(U, "aal1", `insert into public.custom_deadlines (entity_id, due_on, title) values ($1, '2027-01-31', 'X')`, [E]);
  }, 60_000);

  it("la aceptación de otro usuario no abre nada a quien no aceptó", async () => {
    await expect(t.as(NONE, "aal1", `select public.create_entity('Otra SL', 'ES', null)`)).rejects.toThrow(/terms_not_accepted/);
  });
});
