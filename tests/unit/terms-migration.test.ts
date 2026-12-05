/**
 * LEGAL-2: aceptación de las condiciones y del encargo de tratamiento sobre PGlite (migración 20261206090000_terms.sql).
 * Alta con metadatos (handle_new_user), RPC accept_terms, historial de solo inserción, RLS (nadie escribe la aceptación de otro,
 * ni la propia a mano: ni fecha atrasada ni versión futura), subida de TERMS_VERSION y reversión.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PRIVACY_POLICY_VERSION, TERMS_VERSION } from "@/content/site";
import { createTestDb, readSql, rollbackDir, root, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206090000_terms";
const A = "bbbbbbbb-0000-4000-8000-000000000001"; // alta con Google: perfil sin aceptación
const B = "bbbbbbbb-0000-4000-8000-000000000002";
const SIGNUP = "bbbbbbbb-0000-4000-8000-000000000003"; // alta con correo y casillas marcadas
const MFA = "bbbbbbbb-0000-4000-8000-000000000004"; // con factor verificado
const ANON = "bbbbbbbb-0000-4000-8000-000000000005";
let t: TestDb;

const user = (id: string, meta: object = {}) => t.db.query(`insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, null)`, [id, `${id}@example.test`, JSON.stringify(meta)]);
const prof = (id: string, db: TestDb = t) => db.one<{ terms_version: string | null; terms_accepted_at: string | null; business_declared_at: string | null }>(`select terms_version, terms_accepted_at, business_declared_at from public.profiles where id = $1`, [id]);
const history = (id: string, db: TestDb = t) =>
  db.db.query<{ terms_version: string; business_declared: boolean; source: string; accepted_at: string }>(`select terms_version, business_declared, source, accepted_at from public.terms_acceptances where user_id = $1 order by accepted_at, id`, [id]).then((r) => r.rows);
const accept = async (id: string, v: string | null, business: boolean | null, aal: "aal1" | "aal2" = "aal1", db: TestDb = t) =>
  (await db.as<{ ok: boolean }>(id, aal, `select public.accept_terms($1, $2) as ok`, [v, business]))[0].ok;
const SIGNUP_META = { terms_accepted: true, terms_version: TERMS_VERSION, business_declared: true };

beforeAll(async () => {
  t = await createTestDb();
  await user(A);
  await user(B);
  await user(SIGNUP, { privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION, ...SIGNUP_META });
  await user(MFA);
  await user(ANON);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [MFA]);
}, 60_000);

describe("versión vigente", () => {
  it("la base de datos y la aplicación hablan de la misma versión (subir TERMS_VERSION exige migración nueva)", async () => {
    expect((await t.one<{ v: string }>(`select app_private.current_terms_version() as v`)).v).toBe(TERMS_VERSION);
    const src = (await t.one<{ s: string }>(`select string_agg(prosrc, ' ') as s from pg_proc where proname in ('handle_new_user', 'accept_terms')`)).s;
    expect(src).not.toMatch(/\d{4}-\d{2}-\d{2}/); // ninguna fecha escrita a mano en esas funciones
  });
});

describe("alta con correo: la aceptación consta solo con las tres marcas y la versión vigente", () => {
  it("guarda versión, hora del servidor y declaración, y una fila de historial de origen «signup»", async () => {
    const p = await prof(SIGNUP);
    expect(p.terms_version).toBe(TERMS_VERSION);
    expect(Math.abs(Date.now() - new Date(p.terms_accepted_at!).getTime())).toBeLessThan(60_000);
    expect(p.business_declared_at).not.toBeNull();
    const h = await history(SIGNUP);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ terms_version: TERMS_VERSION, business_declared: true, source: "signup" });
  });

  it("sin alguna marca, con versión antigua, futura o inventada, o con fecha propia: no consta nada", async () => {
    const metas: object[] = [
      {},
      { terms_accepted: true, terms_version: TERMS_VERSION },
      { terms_accepted: true, business_declared: true },
      { business_declared: true, terms_version: TERMS_VERSION },
      { ...SIGNUP_META, terms_version: "1999-01-01" },
      { ...SIGNUP_META, terms_version: "2999-12-31" },
      { ...SIGNUP_META, terms_version: `${TERMS_VERSION} ` },
      { ...SIGNUP_META, terms_accepted: "quizá" },
      { ...SIGNUP_META, business_declared: "false" },
      { terms_accepted: "true", terms_version: "x".repeat(500), business_declared: "true" },
    ];
    for (const [i, meta] of metas.entries()) {
      const id = `bbbbbbbb-0000-4000-8000-0000000010${String(i).padStart(2, "0")}`;
      await user(id, meta);
      expect(await prof(id), JSON.stringify(meta)).toEqual({ terms_version: null, terms_accepted_at: null, business_declared_at: null });
      expect(await history(id)).toEqual([]);
    }
  });

  it("la fecha del cliente en los metadatos no se usa: manda now() del servidor", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000030";
    await user(id, { ...SIGNUP_META, terms_accepted_at: "2001-01-01", accepted_at: "2001-01-01" });
    expect(Math.abs(Date.now() - new Date((await prof(id)).terms_accepted_at!).getTime())).toBeLessThan(60_000);
    expect(Math.abs(Date.now() - new Date((await history(id))[0].accepted_at).getTime())).toBeLessThan(60_000);
  });

  it("si el metadato pierde la marca (otra persona toma el control de la cuenta), la aceptación se borra del perfil", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000031";
    await user(id, SIGNUP_META);
    expect((await prof(id)).terms_version).toBe(TERMS_VERSION);
    await t.db.query(`update auth.users set raw_user_meta_data = '{}' where id = $1`, [id]);
    expect(await prof(id)).toEqual({ terms_version: null, terms_accepted_at: null, business_declared_at: null });
    // El historial es de solo inserción: el hecho de que alguien aceptó en el alta sigue constando como tal.
    expect(await history(id)).toHaveLength(1);
  });

  it("confirmar el correo sin la marca de condiciones tampoco deja aceptación (cuenta creada antes por otra persona)", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000032";
    await user(id, SIGNUP_META);
    await t.db.query(`update auth.users set raw_user_meta_data = $2, email_confirmed_at = now() where id = $1`, [id, JSON.stringify({ lang: "en" })]);
    expect((await prof(id)).terms_version).toBeNull();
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
      expect(await prof(B), `${v} ${b}`).toEqual({ terms_version: null, terms_accepted_at: null, business_declared_at: null });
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
    await t.as(C, "aal1", `update public.profiles set full_name = 'Carla' where id = $1`, [C]); // lo demás sigue editable
  });

  it("la fila del perfil exige las tres columnas a la vez (restricción)", async () => {
    await expect(t.db.query(`update public.profiles set terms_version = $2 where id = $1`, [C, TERMS_VERSION])).rejects.toThrow(/terms_acceptance_complete|check constraint/i);
    await expect(t.db.query(`update public.profiles set terms_accepted_at = now(), business_declared_at = now() where id = $1`, [C])).rejects.toThrow(/terms_acceptance_complete|check constraint/i);
  });

  it("el historial: el usuario lee solo el suyo; no inserta, actualiza ni borra (ni retrasa la fecha ni inventa versiones)", async () => {
    const own = await t.as<{ user_id: string }>(A, "aal1", `select user_id from public.terms_acceptances`);
    expect(own.map((r) => r.user_id)).toEqual([A]);
    for (const sql of [
      `insert into public.terms_acceptances (user_id, terms_version, accepted_at, business_declared, source) values ($1, '2999-12-31', '2001-01-01', true, 'accept_page')`,
      `insert into public.terms_acceptances (user_id, terms_version, business_declared, source) values ($1, '${TERMS_VERSION}', true, 'accept_page')`,
      `update public.terms_acceptances set accepted_at = '2001-01-01' where user_id = $1`,
      `delete from public.terms_acceptances where user_id = $1`,
    ]) {
      await expect(t.as(C, "aal1", sql, [C]), sql).rejects.toThrow(/permission denied/i);
      await expect(t.as(C, "aal1", sql, [A]), `${sql} ajeno`).rejects.toThrow(/permission denied/i);
    }
    expect(await t.as(C, "aal1", `select * from public.terms_acceptances where user_id = $1`, [A])).toEqual([]);
    await expect(t.as(null, "aal1", `select * from public.terms_acceptances`)).rejects.toThrow(/permission denied/i);
    expect(await history(A)).toHaveLength(1);
  });

  it("ni siquiera el servidor (service_role) las modifica; el historial solo se inserta: update bloqueado por disparador", async () => {
    expect((await t.asService(`select 1 from public.terms_acceptances where user_id = $1`, [A])).length).toBe(1);
    await expect(t.asService(`update public.terms_acceptances set terms_version = 'x' where user_id = $1`, [A])).rejects.toThrow(/permission denied/i);
    await expect(t.asService(`delete from public.terms_acceptances where user_id = $1`, [A])).rejects.toThrow(/permission denied/i);
    await expect(t.db.query(`update public.terms_acceptances set accepted_at = now() where user_id = $1`, [A])).rejects.toThrow(/solo de inserción|append/i);
  });

  it("con segundo factor y aal1 el historial propio no se lee (política restrictiva mfa_required)", async () => {
    expect(await t.as(MFA, "aal1", `select * from public.terms_acceptances`)).toEqual([]);
    expect((await t.as(MFA, "aal2", `select * from public.terms_acceptances`)).length).toBe(1);
    const r = await t.db.query<{ policyname: string }>(`select policyname from pg_policies where tablename = 'terms_acceptances' order by 1`);
    expect(r.rows.map((x) => x.policyname)).toEqual(["mfa_required", "terms_acceptances_select_own"]);
  });

  it("el borrado de la cuenta (cascada) elimina también su historial", async () => {
    const id = "bbbbbbbb-0000-4000-8000-000000000060";
    await user(id, SIGNUP_META);
    expect(await history(id)).toHaveLength(1);
    await t.db.query(`delete from public.profiles where id = $1`, [id]);
    expect(await history(id)).toEqual([]);
  });
});

describe("subida de TERMS_VERSION: nueva aceptación para todos", () => {
  it("con una versión nueva vigente, quien aceptó la anterior no consta como actual y solo vale la nueva", async () => {
    const f = await createTestDb();
    const U = "bbbbbbbb-0000-4000-8000-000000000070";
    await f.db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'u@example.test', $2)`, [U, JSON.stringify(SIGNUP_META)]);
    expect((await prof(U, f)).terms_version).toBe(TERMS_VERSION);
    // Lo que haría la migración siguiente: redefinir la función de versión vigente.
    await f.db.exec(`create or replace function app_private.current_terms_version() returns text language sql immutable set search_path = '' as $$ select '2999-01-01'::text $$`);
    expect((await prof(U, f)).terms_version).toBe(TERMS_VERSION); // sigue siendo lo que aceptó; ya no es la vigente
    expect(await accept(U, TERMS_VERSION, true, "aal1", f)).toBe(false); // la versión vieja ya no se puede (re)aceptar
    expect(await accept(U, "2999-01-01", true, "aal1", f)).toBe(true);
    expect((await prof(U, f)).terms_version).toBe("2999-01-01");
    expect((await history(U, f)).map((h) => h.terms_version)).toEqual([TERMS_VERSION, "2999-01-01"]);
  }, 60_000);
});

describe("migración y reversión", () => {
  it("el archivo de reversión no está en supabase/migrations", () => {
    expect(path.relative(root, rollbackDir)).toBe(path.join("supabase", "rollback"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table/);
  });

  it("revertir deja el esquema anterior (el alta sigue funcionando) y volver a aplicar lo restituye", async () => {
    const r = await createTestDb();
    const cols = async () => (await r.db.query(`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles' and (column_name like 'terms%' or column_name = 'business_declared_at')`)).rows.length;
    expect(await cols()).toBe(3);
    await r.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    expect(await cols()).toBe(0);
    expect((await r.one<{ n: number }>(`select count(*)::int as n from pg_proc where proname in ('accept_terms', 'current_terms_version')`)).n).toBe(0);
    expect((await r.one<{ n: number }>(`select count(*)::int as n from pg_tables where tablename = 'terms_acceptances'`)).n).toBe(0);
    // El alta con metadatos de condiciones ya no rompe nada (el disparador volvió a la versión de los cimientos).
    const U = "bbbbbbbb-0000-4000-8000-000000000080";
    await r.db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'x@example.test', $2)`, [U, JSON.stringify({ privacy_accepted: true, privacy_policy_version: PRIVACY_POLICY_VERSION, ...SIGNUP_META })]);
    expect((await r.one<{ p: string | null }>(`select privacy_policy_version as p from public.profiles where id = $1`, [U])).p).toBe(PRIVACY_POLICY_VERSION);
    await r.db.exec(readSql(path.join(root, "supabase/migrations", `${MIGRATION}.sql`)));
    expect(await cols()).toBe(3);
  }, 60_000);
});
