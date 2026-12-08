/**
 * LEGAL-2: aceptación de las condiciones y del encargo de tratamiento sobre PGlite (migración 20261206170000_terms.sql).
 * El alta no acepta nada (D-072: las casillas del formulario no cuentan; también la política de privacidad se acepta en
 * /aceptar-condiciones/), RPC accept_terms, historial de solo inserción y acotado, anulación al confirmar el correo, RLS (nadie
 * escribe la aceptación de otro, ni la propia a mano: ni fecha atrasada ni versión futura), subida de TERMS_VERSION y reversión.
 * La exigencia de la aceptación para escribir (terms_required, terms_ok) está en tests/unit/terms-rls.test.ts.
 */
import path from "node:path";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { createTestDb, migrationFiles, readSql, rollbackDir, root, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206170000_terms";

/** SQL sin comentarios (`-- …` y bloques). Basta para ficheros de migración (no hay `--` dentro de literales que importen aquí). */
const stripSqlComments = (sql: string) => sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
/**
 * ¿Crea el SQL alguna tabla en public? Sin distinguir mayúsculas, con o sin comillas, con nombre sin esquema (el search_path
 * de las migraciones es public), `unlogged` e `if not exists`. Las temporales no cuentan (no viven en public).
 */
/**
 * Migraciones con tablas públicas SIN políticas terms_required, revisadas una a una: son tablas solo de servidor (service_role) a las que
 * anon y authenticated no tienen ningún privilegio, así que no hay escritura de cliente que condicionar. La exención se SOSTIENE con una
 * aserción sobre el catálogo (más abajo): si alguien da un privilegio a un cliente, la prueba falla. No añade políticas a esas tablas.
 */
const SERVER_ONLY_MIGRATIONS: Record<string, { table: string; reason: string }> = {
  "20261207220000_web_leads.sql": { table: "web_leads", reason: "solo service_role" },
};

function createsPublicTable(sql: string): boolean {
  const re = /\bcreate\s+(?:(?:global|local)\s+)?(temp|temporary|unlogged\s+)?\s*table\s+(?:if\s+not\s+exists\s+)?((?:"[^"]+"|[a-z_][\w$]*)(?:\s*\.\s*(?:"[^"]+"|[a-z_][\w$]*))?)/gi;
  for (const m of stripSqlComments(sql).matchAll(re)) {
    if (m[1] && /^temp/i.test(m[1])) continue;
    const parts = m[2].split(/\s*\.\s*/);
    const schema = parts.length === 2 ? parts[0].replace(/"/g, "") : "public";
    if (schema.toLowerCase() === "public") return true;
  }
  return false;
}
const A = "bbbbbbbb-0000-4000-8000-000000000001"; // alta con Google: perfil sin aceptación
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const SIGNUP = "bbbbbbbb-0000-4000-8000-000000000003"; // alta con correo y todas las casillas marcadas en los metadatos
const MFA = "bbbbbbbb-0000-4000-8000-000000000004"; // con factor verificado
const ANON = "bbbbbbbb-0000-4000-8000-000000000005";
let t: TestDb;

const user = (id: string, meta: object = {}, confirmed = true, db: TestDb = t) =>
  db.db.query(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, ${confirmed ? "now()" : "null"})`, [id, `${id}@example.test`, JSON.stringify(meta)]);
const prof = (id: string, db: TestDb = t) =>
  db.one<{ terms_version: string | null; terms_accepted_at: string | null; business_declared_at: string | null }>(`select terms_version, terms_accepted_at, business_declared_at from public.profiles where id = $1`, [id]);
const privacy = (id: string, db: TestDb = t) =>
  db.one<{ privacy_accepted_at: string | null; privacy_policy_version: string | null }>(`select privacy_accepted_at, privacy_policy_version from public.profiles where id = $1`, [id]);
const history = (id: string, db: TestDb = t) =>
  db.db.query<{ terms_version: string; business_declared: boolean; source: string; recorded_at: string }>(`select terms_version, business_declared, source, recorded_at from public.terms_acceptances where user_id = $1 order by recorded_at, id`, [id]).then((r) => r.rows);
const accept = async (id: string, v: string | null, business: boolean | null, aal: "aal1" | "aal2" = "aal1", db: TestDb = t) =>
  (await db.as<{ ok: boolean }>(id, aal, `select public.accept_terms($1, $2) as ok`, [v, business]))[0].ok;
const NOTHING = { terms_version: null, terms_accepted_at: null, business_declared_at: null };
/** Lo que el formulario de alta enviaba antes de D-072 (y lo que cualquiera puede poner en sus metadatos con GoTrue). */
const SIGNUP_META = {
  privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION, terms_accepted: true, terms_version: TERMS_VERSION, business_declared: true, lang: "en",
};

beforeAll(async () => {
  t = await createTestDb();
  await user(A);
  await user(B);
  await user(SIGNUP, SIGNUP_META, false);
  await user(MFA);
  await user(ANON);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA]);
}, 60_000);

describe("versión vigente", () => {
  it("la base de datos y la aplicación hablan de la misma versión (subir TERMS_VERSION exige migración nueva)", async () => {
    expect((await t.one<{ v: string }>(`select app_private.current_terms_version() as v`)).v).toBe(TERMS_VERSION);
    const src = (await t.one<{ s: string }>(`select string_agg(prosrc, ' ') as s from pg_proc where proname in ('handle_new_user', 'accept_terms', 'terms_ok')`)).s;
    expect(src).not.toMatch(/\d{4}-\d{2}-\d{2}/); // ninguna fecha escrita a mano en esas funciones
  });

  it("la exención de las tablas solo de servidor se sostiene: anon y authenticated no tienen NINGÚN privilegio sobre ellas ni hay políticas", async () => {
    for (const [file, { table, reason }] of Object.entries(SERVER_ONLY_MIGRATIONS)) {
      expect(reason).toBe("solo service_role");
      expect(migrationFiles().map((f) => path.basename(f)), file).toContain(file);
      for (const role of ["anon", "authenticated"]) {
        for (const priv of ["select", "insert", "update", "delete", "truncate", "references", "trigger"]) {
          expect((await t.one<{ r: boolean }>(`select has_table_privilege($1, $2, $3) as r`, [role, `public.${table}`, priv])).r, `${role} ${priv} ${table}`).toBe(false);
        }
        for (const priv of ["select", "insert", "update", "references"]) {
          expect((await t.one<{ r: boolean }>(`select has_any_column_privilege($1, $2, $3) as r`, [role, `public.${table}`, priv])).r, `${role} columnas ${priv} ${table}`).toBe(false);
        }
      }
      expect((await t.one<{ n: number }>(`select count(*)::int as n from pg_policies where schemaname = 'public' and tablename = $1`, [table])).n, `políticas de ${table}`).toBe(0);
      expect((await t.one<{ r: boolean }>(`select relrowsecurity as r from pg_class where oid = $1::regclass`, [`public.${table}`])).r, table).toBe(true);
    }
  });

  it("la política terms_required recorre las tablas que crean todas las anteriores; una migración posterior que cree tablas públicas les pone la suya", () => {
    // Antes exigía ser la última migración; con D3 (20261207120000_app_entitlements, sin tablas nuevas), D5, O2, D6… ya no lo
    // es. La regla: toda migración posterior a esta que cree una tabla pública lleva políticas terms_required. Esto es solo
    // una red de texto sobre los ficheros; la red DE VERDAD es terms-rls.test.ts, que deriva del CATÁLOGO de la base migrada
    // entera toda tabla en la que authenticated puede escribir y exige sus terms_required_*.
    const names = migrationFiles().map((f) => path.basename(f));
    expect(names).toContain(`${MIGRATION}.sql`);
    const later = migrationFiles().filter((f) => path.basename(f) > `${MIGRATION}.sql`);
    for (const f of later) {
      const sql = readSql(f);
      if (createsPublicTable(sql) && !SERVER_ONLY_MIGRATIONS[path.basename(f)]) expect(stripSqlComments(sql), path.basename(f)).toMatch(/terms_required/i);
    }
    // La red funciona: casos que crean tabla pública y casos que no.
    for (const s of [
      "create table public.x (id int);",
      "CREATE TABLE IF NOT EXISTS Public.X (id int);",
      'create table "public"."Rare Name" (id int);',
      "create table x (id int);",
      "create unlogged table public.x (id int);",
      "Create  Unlogged  Table  If Not Exists x (id int);",
      'create table "x" (id int);',
    ]) expect(createsPublicTable(s), s).toBe(true);
    for (const s of [
      "-- create table public.x (id int);\nselect 1;",
      "/* create table public.x\n(id int); */ select 1;",
      "create table app_private.x (id int);",
      'create table "app_private".x (id int);',
      "create temp table x (id int);",
      "create temporary table x (id int);",
      "alter table public.x add column y int;",
      "create or replace function f() returns void language sql as $$ select 1 $$;",
    ]) expect(createsPublicTable(s), s).toBe(false);
    // Y además (D6): si la tabla nueva admite escritura del cliente (grant insert/update/delete), sus políticas
    // terms_required_insert la nombran (tests/unit/terms-rls.test.ts deriva del catálogo que no falte ninguna).
    for (const f of later) {
      const sql = readSql(f);
      if (SERVER_ONLY_MIGRATIONS[path.basename(f)]) continue; // exención revisada: sus privilegios a clientes los comprueba la aserción de arriba (catálogo)
      for (const m of sql.matchAll(/create table (?:if not exists )?public\.(\w+)/g)) {
        if (!/grant\s+(?:select,\s*)?(?:insert|update|delete)/i.test(sql.slice(sql.indexOf(m[0])))) continue; // sin escritura del cliente
        expect(sql, `${path.basename(f)} crea ${m[1]} sin terms_required_*`).toMatch(new RegExp(`terms_required_insert[^;]*${m[1]}|${m[1]}[^;]*terms_required_insert`));
      }
    }
  });
});

describe("alta (D-072): las casillas del formulario no aceptan nada", () => {
  it("con todas las marcas y las versiones vigentes en los metadatos: ni condiciones ni política, y sin historial", async () => {
    expect(await prof(SIGNUP)).toEqual(NOTHING);
    expect(await privacy(SIGNUP)).toEqual({ privacy_accepted_at: null, privacy_policy_version: null });
    expect(await history(SIGNUP)).toEqual([]);
  });

  it("tampoco con el alta ya confirmada (Google) ni con fechas propias en los metadatos", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000030";
    await user(id, { ...SIGNUP_META, terms_accepted_at: "2001-01-01", privacy_accepted_at: "2001-01-01" }, true);
    expect(await prof(id)).toEqual(NOTHING);
    expect((await privacy(id)).privacy_accepted_at).toBeNull();
    expect(await history(id)).toEqual([]);
  });

  it("sonda P3 de la auditoría: pre-registro con la dirección de otra persona, que después confirma: no consta nada a su nombre", async () => {
    const V = "bbbbbbbb-0000-4000-8000-000000000031";
    await user(V, SIGNUP_META, false); // quien pre-registra la dirección ajena
    await t.db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data || $2 where id = $1`, [V, JSON.stringify(SIGNUP_META)]);
    await t.db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data - 'terms_accepted' - 'terms_version' - 'business_declared' where id = $1`, [V]);
    await t.db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data || $2 where id = $1`, [V, JSON.stringify(SIGNUP_META)]);
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [V]); // la víctima confirma
    expect(await prof(V)).toEqual(NOTHING);
    expect((await privacy(V)).privacy_accepted_at).toBeNull();
    expect(await history(V)).toEqual([]);
  });

  it("sonda P4: quien controla el buzón confirma un alta hecha por otra persona con todas las marcas: tampoco consta nada", async () => {
    const W = "bbbbbbbb-0000-4000-8000-000000000032";
    await user(W, SIGNUP_META, false);
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [W]);
    expect(await prof(W)).toEqual(NOTHING);
    expect((await privacy(W)).privacy_accepted_at).toBeNull();
  });

  it("el alta ya no usa los metadatos de aceptación para nada (ni lee las claves)", async () => {
    const src = (await t.one<{ s: string }>(`select prosrc as s from pg_proc where proname = 'handle_new_user'`)).s;
    expect(src).not.toMatch(/raw_user_meta_data|privacy_accepted|terms_accepted|business_declared/);
    const clear = (await t.one<{ s: string }>(`select prosrc as s from pg_proc where proname = 'clear_privacy_on_identity_change'`)).s;
    expect(clear).not.toMatch(/raw_user_meta_data/);
  });
});

describe("anulación al confirmar el correo (defensa en profundidad)", () => {
  it("lo aceptado antes de confirmar el correo se borra del perfil y el historial anota «voided»", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000033";
    await user(id, {}, false);
    // Solo posible con la confirmación de correo desactivada (sesión antes de confirmar).
    await t.as(id, "aal1", `select public.accept_privacy_policy($1)`, [PRIVACY_POLICY_VERSION]);
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [id]);
    expect(await prof(id)).toEqual(NOTHING);
    expect((await privacy(id)).privacy_accepted_at).toBeNull();
    expect((await history(id)).map((h) => h.source)).toEqual(["accept_page", "voided"]);
    expect((await history(id))[1]).toMatchObject({ terms_version: TERMS_VERSION, business_declared: true });
    // Quien controla ahora el buzón acepta de nuevo en la pantalla.
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    expect((await prof(id)).terms_version).toBe(TERMS_VERSION);
    // Es otra aceptación (quizá de otra persona): se anota aunque la anterior tenga menos de 10 minutos.
    expect((await history(id)).map((h) => h.source)).toEqual(["accept_page", "voided", "accept_page"]);
  });

  it("cambiar los metadatos (lo que cualquiera hace con GoTrue) no borra ni repone ninguna aceptación", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000034";
    await user(id, SIGNUP_META, true);
    await t.as(id, "aal1", `select public.accept_privacy_policy($1)`, [PRIVACY_POLICY_VERSION]);
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    for (let i = 0; i < 3; i++) {
      await t.db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data - 'terms_accepted' - 'privacy_accepted' where id = $1`, [id]);
      await t.db.query(`update auth.users set raw_user_meta_data = raw_user_meta_data || '{"terms_accepted": true, "privacy_accepted": true}' where id = $1`, [id]);
    }
    expect((await prof(id)).terms_version).toBe(TERMS_VERSION);
    expect((await privacy(id)).privacy_accepted_at).not.toBeNull();
    expect(await history(id)).toHaveLength(1);
  });

  it("una cuenta confirmada que vuelve a guardar la fecha de confirmación no pierde nada", async () => {
    await t.db.query(`update auth.users set email_confirmed_at = now() where id = $1`, [A]);
    const id = "bbbbbbbb-0000-4000-8000-000000000035";
    await user(id, {}, true);
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    await t.db.query(`update auth.users set email_confirmed_at = now() + interval '1 second' where id = $1`, [id]);
    expect((await prof(id)).terms_version).toBe(TERMS_VERSION);
  });
});

describe("accept_terms", () => {
  it("la versión vigente con la declaración empresarial: se guarda, con hora del servidor y una fila de historial", async () => {
    expect(await accept(A, TERMS_VERSION, true)).toBe(true);
    const p = await prof(A);
    expect(p.terms_version).toBe(TERMS_VERSION);
    expect(Math.abs(Date.now() - new Date(p.terms_accepted_at!).getTime())).toBeLessThan(60_000);
    expect(p.business_declared_at).not.toBeNull();
    expect(await history(A)).toMatchObject([{ terms_version: TERMS_VERSION, business_declared: true, source: "accept_page" }]);
  });

  it("es idempotente: un segundo envío no cambia nada ni añade historial", async () => {
    const before = await prof(A);
    expect(await accept(A, TERMS_VERSION, true)).toBe(false);
    expect(await prof(A)).toEqual(before);
    expect(await history(A)).toHaveLength(1);
  });

  it("rechaza versión antigua, futura, inventada o nula, y la declaración empresarial falsa o nula (sin tocar nada)", async () => {
    const cases: Array<[string | null, boolean | null]> = [
      ["1999-01-01", true],
      ["2999-12-31", true],
      [`${TERMS_VERSION} `, true],
      [`${TERMS_VERSION}x`, true],
      [null, true],
      [TERMS_VERSION, false],
      [TERMS_VERSION, null],
    ];
    for (const [v, b] of cases) {
      expect(await accept(B, v, b), `${v} ${b}`).toBe(false);
      expect(await prof(B), `${v} ${b}`).toEqual(NOTHING);
    }
    expect(await history(B)).toEqual([]);
  });

  it("solo acepta por quien llama: no hay forma de pasar el identificador de otro usuario", async () => {
    const args = (await t.one<{ args: string }>(`select pg_get_function_identity_arguments(p.oid) as args from pg_proc p where proname = 'accept_terms'`)).args;
    expect(args).toBe("p_version text, p_business boolean");
    expect(await accept(B, TERMS_VERSION, true)).toBe(true);
    expect((await prof(A)).terms_version).toBe(TERMS_VERSION);
    expect(await history(B)).toHaveLength(1);
    expect(await history(A)).toHaveLength(1);
  });

  it("con segundo factor verificado exige aal2; una sesión anónima nunca acepta; sin sesión, permiso denegado", async () => {
    expect(await accept(MFA, TERMS_VERSION, true, "aal1")).toBe(false);
    expect((await prof(MFA)).terms_version).toBeNull();
    const anonId = "bbbbbbbb-0000-4000-8000-000000000040";
    await user(anonId);
    const r = await t.as<{ ok: boolean }>(anonId, "aal1", `select public.accept_terms($1, true) as ok`, [TERMS_VERSION], { is_anonymous: true });
    expect(r[0].ok).toBe(false);
    expect((await prof(anonId)).terms_version).toBeNull();
    await expect(t.as(null, "aal1", `select public.accept_terms($1, true)`, [TERMS_VERSION])).rejects.toThrow(/permission denied/i);
    expect(await accept(MFA, TERMS_VERSION, true, "aal2")).toBe(true);
    expect(await accept(ANON, TERMS_VERSION, true)).toBe(true); // control: sin factor, aal1 vale
  });

  it("es SECURITY DEFINER con search_path fijo y no la ejecuta anon", async () => {
    const r = await t.one<{ cfg: string[] | null; secdef: boolean; anon: boolean }>(`select proconfig as cfg, prosecdef as secdef, has_function_privilege('anon', oid, 'execute') as anon from pg_proc where proname = 'accept_terms'`);
    expect(r.secdef).toBe(true);
    expect(r.cfg?.some((c) => c.startsWith("search_path="))).toBe(true);
    expect(r.anon).toBe(false);
  });
});

describe("historial acotado (auditoría L2)", () => {
  it("25 aceptaciones de la misma versión seguidas (aceptación borrada entre medias) dejan UNA fila en 10 minutos", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000041";
    await user(id);
    for (let i = 0; i < 25; i++) {
      expect(await accept(id, TERMS_VERSION, true), `vuelta ${i}`).toBe(true);
      expect((await prof(id)).terms_version).toBe(TERMS_VERSION);
      // Cualquier camino que borre la aceptación del perfil (aquí, el propietario de la base).
      await t.db.query(`update public.profiles set terms_version = null, terms_accepted_at = null, business_declared_at = null where id = $1`, [id]);
    }
    expect(await history(id)).toHaveLength(1);
  });

  it("pasados 10 minutos, una nueva aceptación de la misma versión sí se anota; otra versión, siempre", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000042";
    await user(id);
    await t.db.query(`insert into public.terms_acceptances (user_id, terms_version, recorded_at, business_declared, source) values ($1, $2, now() - interval '11 minutes', true, 'accept_page')`, [id, TERMS_VERSION]);
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    expect(await history(id)).toHaveLength(2);
    const other = "bbbbbbbb-0000-4000-8000-000000000043";
    await user(other);
    await t.db.query(`insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, '2026-01-01', true, 'accept_page')`, [other]);
    expect(await accept(other, TERMS_VERSION, true)).toBe(true);
    expect((await history(other)).map((h) => h.terms_version).sort()).toEqual(["2026-01-01", TERMS_VERSION].sort());
  });

});

describe("RLS y privilegios: nadie escribe la aceptación a mano", () => {
  const C = "bbbbbbbb-0000-4000-8000-000000000050";
  beforeAll(async () => {
    await user(C);
  });

  it("el usuario no cambia por update las columnas de aceptación del perfil (ni la propia ni la ajena)", async () => {
    for (const col of ["terms_version = '2999-12-31'", `terms_version = '${TERMS_VERSION}'`, "terms_accepted_at = '2001-01-01'", "business_declared_at = now()"]) {
      await expect(t.as(C, "aal1", `update public.profiles set ${col} where id = $1`, [C]), col).rejects.toThrow(/permission denied/i);
      await expect(t.as(C, "aal1", `update public.profiles set ${col} where id = $1`, [A]), `${col} ajeno`).rejects.toThrow(/permission denied/i);
    }
    expect((await prof(C)).terms_version).toBeNull();
  });

  it("la fila del perfil exige las tres columnas a la vez (restricción)", async () => {
    await expect(t.db.query(`update public.profiles set terms_version = $2 where id = $1`, [C, TERMS_VERSION])).rejects.toThrow(/terms_acceptance_complete|check constraint/i);
    await expect(t.db.query(`update public.profiles set terms_accepted_at = now(), business_declared_at = now() where id = $1`, [C])).rejects.toThrow(/terms_acceptance_complete|check constraint/i);
  });

  it("el historial: el usuario lee solo el suyo; no inserta, actualiza ni borra (ni retrasa la fecha ni inventa versiones)", async () => {
    const own = await t.as<{ user_id: string }>(A, "aal1", `select user_id from public.terms_acceptances`);
    expect(own.map((r) => r.user_id)).toEqual([A]);
    for (const sql of [
      `insert into public.terms_acceptances (user_id, terms_version, recorded_at, business_declared, source) values ($1, '2999-12-31', '2001-01-01', true, 'accept_page')`,
      `insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, '${TERMS_VERSION}', true, 'accept_page')`,
      `update public.terms_acceptances set recorded_at = '2001-01-01' where user_id = $1`,
      `delete from public.terms_acceptances where user_id = $1`,
    ]) {
      await expect(t.as(C, "aal1", sql, [C]), sql).rejects.toThrow(/permission denied/i);
      await expect(t.as(C, "aal1", sql, [A]), `${sql} ajeno`).rejects.toThrow(/permission denied/i);
    }
    expect(await t.as(C, "aal1", `select * from public.terms_acceptances where user_id = $1`, [A])).toEqual([]);
    await expect(t.as(null, "aal1", `select * from public.terms_acceptances`)).rejects.toThrow(/permission denied/i);
    expect(await history(A)).toHaveLength(1);
  });

  it("solo dos sucesos posibles en el historial: aceptación en la pantalla y anulación (ya no hay «signup»)", async () => {
    await expect(t.db.query(`insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, $2, true, 'signup')`, [C, TERMS_VERSION])).rejects.toThrow(/check constraint/i);
    await expect(t.db.query(`insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, $2, false, 'accept_page')`, [C, TERMS_VERSION])).rejects.toThrow(/check constraint/i);
  });

  it("ni siquiera el servidor (service_role) las modifica; el historial solo se inserta: update bloqueado por disparador", async () => {
    expect((await t.asService(`select 1 from public.terms_acceptances where user_id = $1`, [A])).length).toBe(1);
    await expect(t.asService(`update public.terms_acceptances set terms_version = 'x' where user_id = $1`, [A])).rejects.toThrow(/permission denied/i);
    await expect(t.asService(`delete from public.terms_acceptances where user_id = $1`, [A])).rejects.toThrow(/permission denied/i);
    await expect(t.db.query(`update public.terms_acceptances set recorded_at = now() where user_id = $1`, [A])).rejects.toThrow(/solo de inserción|append/i);
  });

  it("con segundo factor y aal1 el historial propio no se lee (política restrictiva mfa_required)", async () => {
    expect(await t.as(MFA, "aal1", `select * from public.terms_acceptances`)).toEqual([]);
    expect((await t.as(MFA, "aal2", `select * from public.terms_acceptances`)).length).toBe(1);
    const r = await t.db.query<{ policyname: string }>(`select policyname from pg_policies where tablename = 'terms_acceptances' order by 1`);
    expect(r.rows.map((x) => x.policyname)).toEqual(["mfa_required", "terms_acceptances_select_own"]);
  });

  it("el borrado de la cuenta (cascada) elimina también su historial", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000060";
    await user(id);
    expect(await accept(id, TERMS_VERSION, true)).toBe(true);
    expect(await history(id)).toHaveLength(1);
    await t.db.query(`delete from public.profiles where id = $1`, [id]);
    expect(await history(id)).toEqual([]);
  });
});

describe("subida de TERMS_VERSION: nueva aceptación para todos", () => {
  it("con una versión nueva vigente, quien aceptó la anterior no consta como actual y solo vale la nueva", async () => {
    const f = await createTestDb();
    const U = "bbbbbbbb-0000-4000-8000-000000000070";
    await user(U, {}, true, f);
    expect(await accept(U, TERMS_VERSION, true, "aal1", f)).toBe(true);
    // Lo que haría la migración siguiente: redefinir la función de versión vigente.
    await f.db.exec(`create or replace function app_private.current_terms_version() returns text language sql immutable set search_path = '' as $$ select '2999-01-01'::text $$`);
    expect((await prof(U, f)).terms_version).toBe(TERMS_VERSION); // sigue siendo lo que aceptó; ya no es la vigente
    expect(await accept(U, TERMS_VERSION, true, "aal1", f)).toBe(false); // la versión vieja ya no se puede (re)aceptar
    expect(await accept(U, "2999-01-01", true, "aal1", f)).toBe(true);
    expect((await prof(U, f)).terms_version).toBe("2999-01-01");
    expect((await history(U, f)).map((h) => h.terms_version)).toEqual([TERMS_VERSION, "2999-01-01"]);
  }, 60_000);
});

/** Lo que cambia esta migración: columnas, políticas, funciones (con su código), disparadores y privilegios. */
async function snapshot(db: PGlite) {
  const q = async (sql: string) => (await db.query(sql)).rows;
  return {
    columns: await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' order by 1, 2`),
    constraints: await q(`select conrelid::regclass::text as rel, conname, pg_get_constraintdef(oid) as def from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`),
    policies: await q(`select tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies order by 1, 2`),
    functions: await q(`select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) as args, replace(p.prosrc, chr(13), '') as prosrc, p.prosecdef, p.proconfig::text as cfg,
                               has_function_privilege('authenticated', p.oid, 'execute') as auth
                          from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app_private') order by 1, 2, 3`),
    triggers: await q(`select tgrelid::regclass::text as rel, tgname, pg_get_triggerdef(oid) as def from pg_trigger where not tgisinternal order by 1, 2`),
    tableGrants: await q(`select grantee, table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' order by 1, 2, 3`),
  };
}

describe("migración y reversión", () => {
  it("el archivo de reversión no está en supabase/migrations", () => {
    expect(path.relative(root, rollbackDir)).toBe(path.join("supabase", "rollback"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table/);
  });

  it("revertir deja exactamente el esquema sin esta migración (el alta sigue funcionando) y volver a aplicar lo restituye", async () => {
    // Solo hasta esta migración: las posteriores (D6) dependen de app_private.terms_ok() y se revierten antes que ella.
    const upTo = migrationFiles().filter((x) => path.basename(x) <= `${MIGRATION}.sql`);
    const base = await createTestDb({ migrate: false });
    for (const f of upTo.filter((x) => path.basename(x) !== `${MIGRATION}.sql`)) await base.db.exec(readSql(f));
    const expected = await snapshot(base.db);

    const r = await createTestDb({ migrate: false });
    for (const f of upTo) await r.db.exec(readSql(f));
    await r.users("bbbbbbbb-0000-4000-8000-000000000081");
    const applied = await snapshot(r.db);
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    const got = await snapshot(r.db);
    for (const k of Object.keys(expected) as (keyof typeof expected)[]) expect(got[k], k).toEqual(expected[k]);
    // El alta vuelve a la de los cimientos (la política con la marca del formulario).
    const U = "bbbbbbbb-0000-4000-8000-000000000080";
    await r.db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.test', $2)`, [U, JSON.stringify(SIGNUP_META)]);
    expect((await r.one<{ p: string | null }>(`select privacy_policy_version as p from public.profiles where id = $1`, [U])).p).toBe(PRIVACY_POLICY_VERSION);
    await r.db.exec(readSql(path.join(root, "supabase/migrations", `${MIGRATION}.sql`)));
    expect(await snapshot(r.db)).toEqual(applied);
  }, 120_000);
});
