/**
 * supabase/migrations/20261208170000_vies_watch.sql (D-097) sobre PGlite: la vigilancia VIES del área privada.
 *  - RLS: el cliente solo lee lo de sus empresas (sin lo quitado) y no escribe en las tablas; escribe con vies_watch_add / _remove.
 *  - Altas: rol owner o admin, segundo factor, condiciones aceptadas, plan que incluya la función y 5 números vigentes como máximo.
 *  - Tarea programada (solo service_role): primera comprobación sin aviso, cambio con aviso pendiente y destinatarios, historial de
 *    estado y fecha, «no disponible» sin efecto, plan, reintento a las 20 horas.
 *  - Conservación: 30 días desde que se quita un número que ya tenía estado (con su historial); uno nunca comprobado se borra al quitarlo; borrar la
 *    empresa borra sus números y su historial en cascada. Forma por país y tope de 20 altas al día también en SQL. «Rechazado» (forma) no se consulta más.
 *  - feature_min_plan('vigilancia_vies') = FEATURE_MIN_PLAN, sin perder 'grupo'; email_log admite 'vies_status'; reversión exacta.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { FEATURE_MIN_PLAN } from "@/content/plan-limits";
import { VAT_SHAPES, VIES_COUNTRIES } from "@/lib/vies/format";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261208170000_vies_watch";
const OWNER = "f7000000-0000-4000-8000-000000000001";
const ADMIN = "f7000000-0000-4000-8000-000000000002";
const MEMBER = "f7000000-0000-4000-8000-000000000003";
const VIEWER = "f7000000-0000-4000-8000-000000000004";
const OUTSIDER = "f7000000-0000-4000-8000-000000000005";
const FREE_OWNER = "f7000000-0000-4000-8000-000000000006";
const NO_TERMS = "f7000000-0000-4000-8000-000000000007";
const UNCONFIRMED = "f7000000-0000-4000-8000-000000000008";
const WITH_2FA = "f7000000-0000-4000-8000-000000000009"; // administrador con un segundo factor verificado

let t: TestDb;
let E1: string; // plan Control
let E2: string; // otra empresa de OUTSIDER (plan Control)
let E3: string; // plan gratuito
let E4: string; // empresa de NO_TERMS (plan Control)

async function entityFor(owner: string, name: string): Promise<string> {
  const id = (await t.one<{ id: string }>(`insert into public.entities (billing_owner_id, legal_name, country_of_establishment) values ($1, $2, 'DE') returning id`, [owner, name])).id;
  await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'owner')`, [id, owner]);
  return id;
}
const add = (user: string | null, entity: string, country = "ES", number = "B12345678", lang = "en", aal: "aal1" | "aal2" = "aal2") =>
  t.as<{ id: string }>(user, aal, `select public.vies_watch_add($1, $2, $3, $4) as id`, [entity, country, number, lang]).then((r) => r[0].id);
const remove = (user: string, entity: string, id: string) => t.as<{ r: boolean }>(user, "aal2", `select public.vies_watch_remove($1, $2) as r`, [entity, id]).then((r) => r[0].r);
const record = (id: string, status: string) => t.asService<{ r: Record<string, unknown> }>(`select public.vies_watch_record($1, $2) as r`, [id, status]).then((r) => r[0].r);
const due = (after: string | null = null, limit = 25) => t.asService<{ r: Array<Record<string, unknown>> }>(`select public.vies_watch_due($1, $2) as r`, [after, limit]).then((r) => r[0].r);
const rowOf = (id: string) => t.one<Record<string, unknown>>(`select * from public.vies_watches where id = $1`, [id]);
const history = (id: string) => t.db.query<{ status: string }>(`select status from public.vies_watch_checks where watch_id = $1 order by id`, [id]).then((r) => r.rows.map((x) => x.status));
const clear = () => t.db.exec(`delete from public.vies_watches`);

beforeAll(async () => {
  t = await createTestDb();
  // Primero se confirma el correo y después se acepta: confirmar el correo anula lo aceptado antes (terms-migration).
  await t.pendingUsers(OWNER, ADMIN, MEMBER, VIEWER, OUTSIDER, FREE_OWNER, UNCONFIRMED, NO_TERMS, WITH_2FA);
  await t.db.query(`update auth.users set email_confirmed_at = now() where id <> $1`, [UNCONFIRMED]);
  await t.acceptCurrent(OWNER, ADMIN, MEMBER, VIEWER, OUTSIDER, FREE_OWNER, UNCONFIRMED, WITH_2FA);
  await t.db.query(`insert into auth.mfa_factors (user_id, status) values ($1, 'verified')`, [WITH_2FA]);
  E1 = await entityFor(OWNER, "Nordlicht GmbH");
  E2 = await entityFor(OUTSIDER, "Otra GmbH");
  E3 = await entityFor(FREE_OWNER, "Gratis SL");
  E4 = await entityFor(NO_TERMS, "Sin condiciones SL");
  for (const [u, role] of [[ADMIN, "admin"], [MEMBER, "member"], [VIEWER, "viewer"], [UNCONFIRMED, "admin"], [WITH_2FA, "admin"]] as const) await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, $3)`, [E1, u, role]);
  for (const u of [OWNER, OUTSIDER, NO_TERMS]) await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [u]);
  await t.db.exec(`update public.billing_config set enforce_limits = true`);
}, 60_000);

describe("estructura", () => {
  it("va después de las suplidos, tiene reversión, RLS en las dos tablas y las políticas restrictivas de la convención", async () => {
    expect(MIGRATION > "20261208120000_offers_suplidos_discounts").toBe(true);
    expect(migrationFiles().map((f) => path.basename(f))).toContain(`${MIGRATION}.sql`);
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/drop table if exists public\.vies_watches/);
    for (const table of ["vies_watches", "vies_watch_checks"]) {
      expect((await t.one<{ r: boolean }>(`select relrowsecurity as r from pg_class where oid = $1::regclass`, [`public.${table}`])).r, table).toBe(true);
      const pol = (await t.db.query<{ policyname: string; permissive: string; cmd: string }>(`select policyname, permissive, cmd from pg_policies where schemaname = 'public' and tablename = $1 order by policyname`, [table])).rows;
      expect(pol.filter((p) => p.permissive === "PERMISSIVE").map((p) => p.cmd), table).toEqual(["SELECT"]);
      expect(pol.map((p) => p.policyname), table).toEqual(expect.arrayContaining(["mfa_required", "terms_required_delete", "terms_required_insert", "terms_required_update"]));
      for (const role of ["anon", "authenticated", "service_role"]) {
        const g = await t.one<{ i: boolean; u: boolean; d: boolean }>(`select has_table_privilege($1, $2, 'insert') as i, has_table_privilege($1, $2, 'update') as u, has_table_privilege($1, $2, 'delete') as d`, [role, `public.${table}`]);
        expect(g, `${role} ${table}`).toEqual({ i: false, u: false, d: false });
      }
      expect((await t.one<{ s: boolean }>(`select has_table_privilege('anon', $1, 'select') as s`, [`public.${table}`])).s).toBe(false);
    }
  });

  it("las funciones fijan search_path vacío; ni anon ni PUBLIC ejecutan ninguna; el cliente solo las de alta y baja", async () => {
    const rows = (await t.db.query<{ proname: string; cfg: string[] | null; anon: boolean; auth: boolean; svc: boolean; secdef: boolean }>(
      `select p.proname, p.proconfig as cfg, p.prosecdef as secdef, has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as auth, has_function_privilege('service_role', p.oid, 'execute') as svc
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where (n.nspname = 'public' and p.proname like 'vies\\_watch%') or (n.nspname = 'app_private' and p.proname like 'vies\\_%') order by 1`,
    )).rows;
    expect(rows.map((r) => r.proname)).toEqual(["vies_vat_format_ok", "vies_watch_ack", "vies_watch_add", "vies_watch_context", "vies_watch_due", "vies_watch_purge", "vies_watch_record", "vies_watch_remove"]);
    for (const r of rows) {
      expect((r.cfg ?? []).join(","), r.proname).toMatch(/search_path=""/);
      // la comprobación de forma es una función pura (INVOKER); las demás son SECURITY DEFINER
      expect(r.secdef, r.proname).toBe(r.proname !== "vies_vat_format_ok");
      expect(r.anon, r.proname).toBe(false);
    }
    expect(rows.map((r) => [r.proname, r.auth, r.svc])).toEqual([
      ["vies_vat_format_ok", false, false],
      ["vies_watch_ack", false, true],
      ["vies_watch_add", true, false],
      ["vies_watch_context", false, false],
      ["vies_watch_due", false, true],
      ["vies_watch_purge", false, true],
      ["vies_watch_record", false, true],
      ["vies_watch_remove", true, false],
    ]);
  });

  it("feature_min_plan('vigilancia_vies') = FEATURE_MIN_PLAN (Control) y no se pierde ninguna función anterior", async () => {
    expect(FEATURE_MIN_PLAN.vigilancia_vies).toBe("control");
    for (const [f, plan] of Object.entries(FEATURE_MIN_PLAN)) expect((await t.one<{ p: string }>(`select app_private.feature_min_plan($1) as p`, [f])).p, f).toBe(plan);
    expect((await t.one<{ p: string }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBe("empresa");
  });

  it("email_log admite 'vies_status' y sigue rechazando un tipo desconocido", async () => {
    await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'vies_status', 'vies:test')`, [OWNER]);
    await expect(t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'tipo_inexistente', 'vies:x')`, [OWNER])).rejects.toThrow();
    // los tipos de migraciones anteriores siguen
    for (const k of ["welcome", "deadline_reminder", "entity_invite", "offer_sent", "case_opened"]) await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, $2, $3)`, [OWNER, k, `vies:${k}`]);
  });
});

describe("altas y bajas del cliente", () => {
  it("owner y admin añaden; member, viewer, ajeno, anónimo y sin segundo factor no", async () => {
    const id = await add(OWNER, E1);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const id2 = await add(ADMIN, E1, "DE", "123456789", "es");
    expect(id2).not.toBe(id);
    for (const [user, label] of [[MEMBER, "member"], [VIEWER, "viewer"], [OUTSIDER, "ajeno"], [null, "anónimo"]] as const) {
      await expect(add(user, E1, "FR", "AB123456789"), label).rejects.toThrow(/permission denied|42501/);
    }
    // con un factor verificado solo vale una sesión aal2 (mfa_ok); sin factor, aal1 vale como en el resto de la base
    await expect(add(WITH_2FA, E1, "FR", "AB123456789", "en", "aal1")).rejects.toThrow(/permission denied|42501/);
    await expect(add(WITH_2FA, E1, "FR", "AB123456789", "en", "aal2")).resolves.toBeTruthy();
    await expect(t.as(OWNER, "aal2", `select public.vies_watch_add($1, 'FR', 'AB123456789', 'en')`, [E1], { is_anonymous: true })).rejects.toThrow(/permission denied/);
    expect(Number((await t.one<{ n: number }>(`select count(*)::int as n from public.vies_watches where entity_id = $1`, [E1])).n)).toBe(3);
    await clear();
  });

  it("guarda el estado inicial vacío, el idioma y quién lo añadió; y el servidor decide el idioma permitido", async () => {
    const id = await add(OWNER, E1, "ES", "B12345678", "es");
    expect(await rowOf(id)).toMatchObject({ status: null, checked_at: null, lang: "es", added_by: OWNER, removed_at: null, alert_pending: false });
    await expect(add(OWNER, E1, "ES", "A12345674", "fr")).rejects.toThrow(/invalid lang/);
    await clear();
  });

  it("sin la aceptación vigente de las condiciones: terms_not_accepted", async () => {
    await expect(add(NO_TERMS, E4)).rejects.toThrow(/terms_not_accepted/);
  });

  it("plan: con los límites en marcha, Gratis recibe vies_plan_required; Control y 'cobro apagado' pasan", async () => {
    await t.db.query(`insert into public.entity_members (entity_id, user_id, role) values ($1, $2, 'admin') on conflict do nothing`, [E3, FREE_OWNER]);
    await expect(add(FREE_OWNER, E3)).rejects.toThrow(/vies_plan_required/);
    expect(Number((await t.one<{ n: number }>(`select count(*)::int as n from public.vies_watches where entity_id = $1`, [E3])).n)).toBe(0);
    await t.db.exec(`update public.billing_config set enforce_limits = false`);
    const id = await add(FREE_OWNER, E3);
    expect(id).toBeTruthy();
    await t.db.exec(`update public.billing_config set enforce_limits = true`);
    await clear();
  });

  it("forma: país fuera de la lista y número con caracteres raros se rechazan", async () => {
    const bad = /invalid number|22023|check|23514/;
    await expect(add(OWNER, E1, "GB", "123456789")).rejects.toThrow(bad);
    await expect(add(OWNER, E1, "EL", "123456789")).rejects.toThrow(bad);
    await expect(add(OWNER, E1, "ES", "b12345678")).rejects.toThrow(bad);
    await expect(add(OWNER, E1, "ES", "B1; drop")).rejects.toThrow(bad);
    await expect(add(OWNER, E1, "ES", "B")).rejects.toThrow(bad);
  });

  it("L1: la forma POR PAÍS también se comprueba en SQL (misma tabla que src/lib/vies/format.ts)", async () => {
    // Un ejemplo bueno y varios malos de cada país; la función SQL y el patrón de TypeScript tienen que dar lo mismo en cada caso.
    const samples = ["B12345678", "12345678", "123456789", "1234567890", "12345678901", "123456789012", "AB123456789", "U12345678", "1234567L", "GD123", "HA999", "123456789B01", "12345678A", "0123456789", "9X99999Y", "1234567AB", "ZZ", "A", "123"];
    for (const country of VIES_COUNTRIES) {
      for (const n of samples) {
        const sql = (await t.one<{ ok: boolean }>(`select app_private.vies_vat_format_ok($1, $2) as ok`, [country, n])).ok;
        expect(sql, `${country} ${n}`).toBe(VAT_SHAPES[country]!.test(n));
      }
    }
    expect((await t.one<{ ok: boolean }>(`select app_private.vies_vat_format_ok('GB', '123456789') as ok`)).ok).toBe(false);
    // y la tabla lo exige aunque alguien insertara sin pasar por la función de alta
    await expect(t.db.query(`insert into public.vies_watches (entity_id, country, vat_number) values ($1, 'DE', '12345')`, [E1])).rejects.toThrow(/vies_watches_format|check/);
  });

  it("L1: como mucho 20 altas al día por empresa (cuentan también las quitadas); pasado el día, vuelve a admitir", async () => {
    await t.db.exec(`update public.billing_config set enforce_limits = false`);
    try {
      // Solo cuentan las filas que existen: las quitadas con estado se conservan 30 días y cuentan; las nunca comprobadas se borran al quitarlas.
      for (let i = 0; i < 20; i++) {
        const id = await add(OWNER, E1, "DE", String(200000000 + i));
        await record(id, "active");
        await remove(OWNER, E1, id);
      }
      await expect(add(OWNER, E1, "DE", "299999999")).rejects.toThrow(/hard_limit:vies_watch_adds/);
      await t.db.query(`update public.vies_watches set created_at = now() - interval '25 hours' where entity_id = $1`, [E1]);
      await expect(add(OWNER, E1, "DE", "299999999")).resolves.toBeTruthy();
    } finally {
      await clear();
      await t.db.exec(`update public.billing_config set enforce_limits = true`);
    }
  });

  it("un número vigente no se repite en la empresa, pero sí en otra, y se puede volver a añadir tras quitarlo", async () => {
    const id = await add(OWNER, E1, "ES", "B12345678");
    await expect(add(OWNER, E1, "ES", "B12345678")).rejects.toThrow(/duplicate|23505|unique/);
    await expect(add(OUTSIDER, E2, "ES", "B12345678")).resolves.toBeTruthy();
    expect(await remove(OWNER, E1, id)).toBe(true);
    await expect(add(OWNER, E1, "ES", "B12345678")).resolves.toBeTruthy();
    await clear();
  });

  it("como mucho 5 vigentes por empresa; quitar uno libera hueco", async () => {
    const ids: string[] = [];
    for (const n of ["111111111", "222222222", "333333333", "444444444", "555555555"]) ids.push(await add(OWNER, E1, "DE", n));
    await expect(add(OWNER, E1, "DE", "666666666")).rejects.toThrow(/hard_limit:vies_watches/);
    expect(await remove(OWNER, E1, ids[0]!)).toBe(true);
    await expect(add(OWNER, E1, "DE", "666666666")).resolves.toBeTruthy();
    await clear();
  });

  it("quitar: solo owner o admin de ESA empresa, una vez, y la fila queda con removed_at", async () => {
    const id = await add(OWNER, E1);
    await expect(remove(MEMBER, E1, id)).rejects.toThrow(/permission denied/);
    await expect(remove(OUTSIDER, E1, id)).rejects.toThrow(/permission denied/);
    await expect(remove(OUTSIDER, E2, id)).resolves.toBe(false); // el id no es de su empresa
    expect((await rowOf(id)).removed_at).toBeNull();
    // L1: nunca comprobado = nada que conservar: se borra de verdad
    expect(await remove(ADMIN, E1, id)).toBe(true);
    expect(await t.db.query(`select 1 from public.vies_watches where id = $1`, [id]).then((r) => r.rows.length)).toBe(0);
    expect(await remove(ADMIN, E1, id)).toBe(false);
    // con estado: se anota la baja y se conserva el historial
    const checked = await add(OWNER, E1, "DE", "123456789");
    await record(checked, "active");
    expect(await remove(ADMIN, E1, checked)).toBe(true);
    expect((await rowOf(checked)).removed_at).not.toBeNull();
    expect(await remove(ADMIN, E1, checked)).toBe(false);
    expect(await history(checked)).toEqual(["active"]);
    await clear();
  });
});

describe("lectura (RLS)", () => {
  it("los miembros leen lo de su empresa, sin lo quitado; los ajenos y el anónimo, nada", async () => {
    const a = await add(OWNER, E1, "ES", "B12345678");
    const b = await add(OWNER, E1, "DE", "123456789");
    const other = await add(OUTSIDER, E2, "IT", "12345678901");
    await remove(OWNER, E1, b);
    for (const u of [OWNER, ADMIN, MEMBER, VIEWER]) {
      expect((await t.as<{ id: string }>(u, "aal2", `select id from public.vies_watches`)).map((r) => r.id), u).toEqual([a]);
    }
    expect((await t.as<{ id: string }>(OUTSIDER, "aal2", `select id from public.vies_watches`)).map((r) => r.id)).toEqual([other]);
    expect(await t.as(WITH_2FA, "aal1", `select id from public.vies_watches`)).toEqual([]); // la política mfa_required lo oculta: el factor está verificado y la sesión es aal1
    expect((await t.as<{ id: string }>(WITH_2FA, "aal2", `select id from public.vies_watches`)).map((r) => r.id)).toEqual([a]);
    await expect(t.as(null, "aal1", `select id from public.vies_watches`)).rejects.toThrow(/permission denied/);
    await clear();
  });

  it("las columnas internas (quién lo añadió, aviso pendiente, intentos) no se leen desde el cliente", async () => {
    await expect(t.as(OWNER, "aal2", `select added_by from public.vies_watches`)).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `select alert_pending from public.vies_watches`)).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `select attempted_at from public.vies_watches`)).rejects.toThrow(/permission denied/);
  });

  it("escritura directa por la Data API: ninguna", async () => {
    const id = await add(OWNER, E1);
    await expect(t.as(OWNER, "aal2", `insert into public.vies_watches (entity_id, country, vat_number) values ($1, 'ES', 'B87654321')`, [E1])).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `update public.vies_watches set status = 'active' where id = $1`, [id])).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `delete from public.vies_watches where id = $1`, [id])).rejects.toThrow(/permission denied/);
    await expect(t.as(OWNER, "aal2", `insert into public.vies_watch_checks (watch_id, status) values ($1, 'active')`, [id])).rejects.toThrow(/permission denied/);
    await clear();
  });

  it("el historial lo leen los miembros de la empresa y nadie más", async () => {
    const id = await add(OWNER, E1);
    await record(id, "not_active");
    await record(id, "active");
    const own = await t.as<{ status: string; checked_at: string }>(VIEWER, "aal2", `select status, checked_at from public.vies_watch_checks where watch_id = $1 order by id`, [id]);
    expect(own.map((r) => r.status)).toEqual(["not_active", "active"]);
    expect(Object.keys(own[0]!).sort()).toEqual(["checked_at", "status"]);
    expect(await t.as(OUTSIDER, "aal2", `select status from public.vies_watch_checks where watch_id = $1`, [id])).toEqual([]);
    // quitado el número, el cliente ya no ve su historial (se conserva 12 meses para el equipo, no para el cliente)
    await remove(OWNER, E1, id);
    expect(await t.as(OWNER, "aal2", `select status from public.vies_watch_checks where watch_id = $1`, [id])).toEqual([]);
    await clear();
  });
});

describe("tarea programada: comprobación y cambio de estado", () => {
  it("solo service_role: ni el cliente ni anon llaman a las funciones", async () => {
    const id = await add(OWNER, E1);
    for (const sql of [`select public.vies_watch_due(null, 5)`, `select public.vies_watch_record('${id}', 'active')`, `select public.vies_watch_ack('${id}')`, `select public.vies_watch_purge()`]) {
      await expect(t.as(OWNER, "aal2", sql), sql).rejects.toThrow(/permission denied/);
      await expect(t.as(null, "aal1", sql), sql).rejects.toThrow(/permission denied/);
    }
    await clear();
  });

  it("primera comprobación: fija el estado, deja historial y NO avisa", async () => {
    const id = await add(OWNER, E1);
    const r = await record(id, "not_active");
    expect(r).toMatchObject({ found: true, first: true, changed: false });
    expect(r.alert ?? null).toBeNull();
    expect(await rowOf(id)).toMatchObject({ status: "not_active", previous_status: null, alert_pending: false });
    expect((await rowOf(id)).checked_at).not.toBeNull();
    expect(await history(id)).toEqual(["not_active"]);
    await clear();
  });

  it("mismo estado otra vez: no cambia nada, no avisa y no añade historial; la hora de comprobación se actualiza", async () => {
    const id = await add(OWNER, E1);
    await record(id, "active");
    const before = await rowOf(id);
    await t.db.query(`update public.vies_watches set checked_at = checked_at - interval '2 days', attempted_at = attempted_at - interval '2 days' where id = $1`, [id]);
    const r = await record(id, "active");
    expect(r).toMatchObject({ found: true, first: false, changed: false });
    const after = await rowOf(id);
    expect(after.status_changed_at).toEqual(before.status_changed_at);
    expect(after.alert_pending).toBe(false);
    expect(new Date(after.checked_at as string).getTime()).toBeGreaterThan(new Date(before.checked_at as string).getTime() - 3 * 24 * 3600_000 + 1);
    expect(await history(id)).toEqual(["active"]);
    await clear();
  });

  it("cambio (pasa a activo): aviso pendiente con el número, el estado anterior, el idioma y los destinatarios (propietarios y administradores con correo confirmado)", async () => {
    const id = await add(OWNER, E1, "ES", "B12345678", "es");
    await record(id, "not_active");
    const r = await record(id, "active");
    expect(r).toMatchObject({ found: true, changed: true, first: false });
    const alert = r.alert as { id: string; country: string; number: string; status: string; previous_status: string; lang: string; entity_name: string; recipients: { user_id: string; email: string }[] };
    expect(alert).toMatchObject({ id, country: "ES", number: "B12345678", status: "active", previous_status: "not_active", lang: "es", entity_name: "Nordlicht GmbH" });
    expect(alert.recipients.map((x) => x.user_id).sort()).toEqual([OWNER, ADMIN, WITH_2FA].sort()); // ni member, ni viewer, ni admin sin correo confirmado
    expect(await rowOf(id)).toMatchObject({ status: "active", previous_status: "not_active", alert_pending: true });
    expect(await history(id)).toEqual(["not_active", "active"]);
    // y vuelve a cambiar (deja de estar activo)
    const back = await record(id, "not_active");
    expect(back).toMatchObject({ changed: true });
    expect((back.alert as { status: string; previous_status: string }).status).toBe("not_active");
    expect(await history(id)).toEqual(["not_active", "active", "not_active"]);
    await clear();
  });

  it("due: lo no comprobado y los avisos pendientes; no repite a las 20 horas; ack lo retira; un id con cursor continúa", async () => {
    const a = await add(OWNER, E1, "ES", "B12345678");
    const b = await add(OWNER, E1, "DE", "123456789");
    const list = await due();
    expect(list.map((x) => x.id).sort()).toEqual([a, b].sort());
    expect(list[0]).toMatchObject({ status: null, alert_pending: false, alert: null });
    // paginado con cursor
    const sorted = [a, b].sort();
    expect((await due(null, 1)).map((x) => x.id)).toEqual([sorted[0]]);
    expect((await due(sorted[0]!, 5)).map((x) => x.id)).toEqual([sorted[1]]);
    await record(a, "active");
    await record(b, "active");
    expect(await due()).toEqual([]); // comprobados hace un momento
    await t.db.query(`update public.vies_watches set attempted_at = now() - interval '19 hours' where id = $1`, [a]);
    expect(await due()).toEqual([]);
    await t.db.query(`update public.vies_watches set attempted_at = now() - interval '21 hours' where id = $1`, [a]);
    expect((await due()).map((x) => x.id)).toEqual([a]);
    // con aviso pendiente vuelve a salir (con sus datos) aunque se comprobara hace un momento
    await record(b, "not_active");
    const pending = await due();
    expect(pending.filter((x) => x.id === b)).toHaveLength(1);
    expect((pending.find((x) => x.id === b)!.alert as { status: string }).status).toBe("not_active");
    expect(await t.asService<{ r: boolean }>(`select public.vies_watch_ack($1) as r`, [b]).then((x) => x[0].r)).toBe(true);
    expect(await t.asService<{ r: boolean }>(`select public.vies_watch_ack($1) as r`, [b]).then((x) => x[0].r)).toBe(false);
    expect((await due()).map((x) => x.id)).toEqual([a]);
    await clear();
  });

  it("lo quitado, lo de una empresa sin plan y lo de un id que no existe no se comprueban", async () => {
    const gone = await add(OWNER, E1, "ES", "B12345678");
    await remove(OWNER, E1, gone);
    await t.db.exec(`update public.billing_config set enforce_limits = false`);
    const free = await add(FREE_OWNER, E3, "ES", "A12345674");
    await t.db.exec(`update public.billing_config set enforce_limits = true`);
    expect(await due()).toEqual([]); // E3 es Gratis con los límites en marcha
    expect(await record(gone, "active")).toEqual({ found: false });
    expect(await record("00000000-0000-4000-8000-000000000000", "active")).toEqual({ found: false });
    await t.db.exec(`update public.billing_config set enforce_limits = false`);
    expect((await due()).map((x) => x.id)).toEqual([free]);
    await t.db.exec(`update public.billing_config set enforce_limits = true`);
    await clear();
  });

  it("solo estados concluyentes: 'unavailable' y cualquier otro valor se rechazan sin tocar nada", async () => {
    const id = await add(OWNER, E1);
    for (const s of ["unavailable", "valid", "", "ACTIVE"]) await expect(record(id, s), s).rejects.toThrow(/invalid status/);
    await expect(t.asService(`select public.vies_watch_record($1, null)`, [id])).rejects.toThrow(/invalid status/);
    expect(await rowOf(id)).toMatchObject({ status: null, checked_at: null });
    await clear();
  });

  it("la fila no admite un aviso pendiente sin cambio, ni un estado sin fecha", async () => {
    const id = await add(OWNER, E1);
    await expect(t.db.query(`update public.vies_watches set alert_pending = true where id = $1`, [id])).rejects.toThrow(/vies_watches_alert_needs_change|check/);
    await expect(t.db.query(`update public.vies_watches set status = 'active' where id = $1`, [id])).rejects.toThrow(/vies_watches_status_pair|check/);
    await clear();
  });
});

describe("conservación de 12 meses", () => {
  it("purge borra lo quitado hace más de 30 días (con su historial) y deja lo vigente y lo reciente", async () => {
    const live = await add(OWNER, E1, "ES", "B12345678");
    const recent = await add(OWNER, E1, "DE", "123456789");
    const old = await add(OWNER, E1, "FR", "AB123456789");
    for (const id of [live, recent, old]) await record(id, "active");
    await record(old, "not_active");
    await remove(OWNER, E1, recent);
    await remove(OWNER, E1, old);
    await t.db.query(`update public.vies_watches set removed_at = now() - interval '29 days' where id = $1`, [recent]);
    await t.db.query(`update public.vies_watches set removed_at = now() - interval '31 days' where id = $1`, [old]);
    expect(await history(old)).toEqual(["active", "not_active"]);
    expect(await t.asService<{ n: number }>(`select public.vies_watch_purge() as n`).then((r) => Number(r[0].n))).toBe(1);
    expect(await t.db.query(`select id from public.vies_watches order by id`).then((r) => (r.rows as { id: string }[]).map((x) => x.id).sort())).toEqual([live, recent].sort());
    expect(await history(old)).toEqual([]);
    expect(await history(recent)).toEqual(["active"]);
    expect(await t.asService<{ n: number }>(`select public.vies_watch_purge() as n`).then((r) => Number(r[0].n))).toBe(0); // idempotente
    await clear();
  });

  it("M3: borrar la empresa borra sus números y su historial EN CASCADA (no queda nada que conservar ni disparador)", async () => {
    const owner = "f7000000-0000-4000-8000-0000000000a1";
    await t.users(owner);
    const e = await entityFor(owner, "Efímera SL");
    await t.db.query(`insert into public.subscriptions (user_id, plan, status) values ($1, 'control', 'active')`, [owner]);
    const id = await add(owner, e, "ES", "B12345678");
    await record(id, "not_active");
    await record(id, "active"); // aviso pendiente
    expect(await rowOf(id)).toMatchObject({ alert_pending: true });
    await t.as(owner, "aal2", `select public.delete_entity($1)`, [e]);
    expect(await t.db.query(`select 1 from public.vies_watches where id = $1`, [id]).then((r) => r.rows.length)).toBe(0);
    expect(await history(id)).toEqual([]);
    expect((await due()).map((x) => x.id)).not.toContain(id);
    expect(await t.one<{ n: number }>(`select count(*)::int as n from pg_trigger where tgname = 'vies_watches_entity_gone'`)).toEqual({ n: 0 });
    expect(await t.one<{ r: string }>(`select confdeltype::text as r from pg_constraint where conrelid = 'public.vies_watches'::regclass and contype = 'f' and confrelid = 'public.entities'::regclass`)).toEqual({ r: "c" });
    await clear();
  });

  it("L3: «rechazado» (forma) se anota, no avisa, no guarda «rechazado» como anterior si no había y deja de salir en la lista de lo que comprobar", async () => {
    const id = await add(OWNER, E1, "ES", "B12345678");
    expect((await due()).map((x) => x.id)).toContain(id);
    const first = await record(id, "rejected");
    expect(first).toMatchObject({ found: true, first: true, changed: false });
    expect(await rowOf(id)).toMatchObject({ status: "rejected", alert_pending: false, previous_status: null });
    expect(await history(id)).toEqual(["rejected"]);
    expect((await due()).map((x) => x.id)).not.toContain(id);
    // si más tarde fuese concluyente (no ocurre desde la tarea, pero la función lo admite), no avisa por venir de «rechazado»
    const again = await record(id, "active");
    expect(again).toMatchObject({ changed: false });
    expect(await rowOf(id)).toMatchObject({ status: "active", alert_pending: false });
    await clear();
  });

  it("L3: un aviso pendiente sale en la lista junto con due_for_check, que dice si TAMBIÉN toca consultar al VIES", async () => {
    const id = await add(OWNER, E1, "ES", "B12345678");
    await record(id, "active");
    const changed = await record(id, "not_active");
    expect(changed).toMatchObject({ changed: true });
    const fresh = (await due()).find((x) => x.id === id)!;
    expect(fresh).toMatchObject({ alert_pending: true, due_for_check: false });
    expect(fresh.alert).toMatchObject({ billing_owner_id: OWNER, entity_id: E1 });
    await t.db.query(`update public.vies_watches set attempted_at = now() - interval '2 days' where id = $1`, [id]);
    expect((await due()).find((x) => x.id === id)).toMatchObject({ alert_pending: true, due_for_check: true });
    await clear();
  });
});

describe("reversión", () => {
  it("la reversión quita tablas, funciones y el tipo de correo, conserva 'grupo' y es repetible", async () => {
    const t2 = await createTestDb();
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await t2.db.exec(down);
    await t2.db.exec(down);
    expect((await t2.one<{ n: number }>(`select count(*)::int as n from pg_class where relname in ('vies_watches', 'vies_watch_checks')`)).n).toBe(0);
    expect((await t2.one<{ n: number }>(`select count(*)::int as n from pg_proc where proname like 'vies\\_watch%'`)).n).toBe(0);
    expect((await t2.one<{ p: string | null }>(`select app_private.feature_min_plan('vigilancia_vies') as p`)).p).toBeNull();
    expect((await t2.one<{ p: string }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBe("empresa");
    const u = "f7000000-0000-4000-8000-0000000000b1";
    await t2.db.query(`insert into auth.users (id, email) values ($1, 'b@x.test')`, [u]);
    await expect(t2.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'vies_status', 'k')`, [u])).rejects.toThrow();
    await t2.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'case_opened', 'k')`, [u]);
    // volver a aplicar la migración tras la reversión funciona
    await t2.db.exec(readSql(path.join(path.dirname(rollbackDir), "migrations", `${MIGRATION}.sql`)));
    expect((await t2.one<{ p: string }>(`select app_private.feature_min_plan('vigilancia_vies') as p`)).p).toBe("control");
  }, 120_000);

  it("L4: la reversión quita SOLO 'vigilancia_vies' de feature_min_plan; lo que una migración posterior añadió se conserva", async () => {
    const t2 = await createTestDb();
    await t2.db.exec(`create or replace function app_private.feature_min_plan(p_feature text) returns text
      language sql immutable set search_path = '' as $$
      select case p_feature
        when 'diagnostico' then 'free'
        when 'vigilancia_vies' then 'control'
        when 'funcion_posterior' then 'empresa'
        when 'grupo' then 'empresa'
      end
    $$`);
    await t2.db.exec(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`)));
    expect((await t2.one<{ p: string | null }>(`select app_private.feature_min_plan('vigilancia_vies') as p`)).p).toBeNull();
    expect((await t2.one<{ p: string }>(`select app_private.feature_min_plan('funcion_posterior') as p`)).p).toBe("empresa");
    expect((await t2.one<{ p: string }>(`select app_private.feature_min_plan('grupo') as p`)).p).toBe("empresa");
    expect((await t2.one<{ p: string }>(`select app_private.feature_min_plan('diagnostico') as p`)).p).toBe("free");
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).not.toMatch(/when 'grupo' then/);
  }, 120_000);
});
