/**
 * OFFERS O2: 20261206180000_offers_o2.sql sobre PGlite con todas las anteriores.
 *  - email_log admite el tipo offer_sent (y sigue rechazando uno desconocido).
 *  - admin_offer_list devuelve settling_overdue (pago en curso desde hace más de 7 días) y conserva privilegios y auditoría.
 *  - Reversión: restaura la lista anterior y la restricción de tipos; idempotente.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206180000_offers_o2";
const ADMIN = "d4000000-0000-4000-8000-000000000001";
const CLIENT = "d4000000-0000-4000-8000-000000000002";
const ITEMS = [{ description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 }];

let t: TestDb;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
let seq = 0;
const accepted = async () => {
  const o = (await svc<{ r: { id: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "Oferta", items: ITEMS })]))[0]!.r;
  const tok = generateLinkToken();
  await svc(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1')`, [ADMIN, o.id, tok.hash]);
  await svc(`select public.offer_accept($1, $2, null)`, [tok.hash, CLIENT]);
  const session = `cs_test_o2${String(++seq).padStart(5, "0")}Zz`;
  await svc(`select public.offer_set_checkout_session($1, $2, $3, null)`, [o.id, CLIENT, session]);
  return { id: o.id, session };
};
const ageSession = async (session: string, days: number) => {
  await t.db.exec(`set session_replication_role = replica`);
  await t.db.query(`update app_private.offer_sessions set updated_at = now() - make_interval(days => $2) where session_id = $1`, [session, days]);
  await t.db.exec(`reset session_replication_role`);
};
const overdue = async () =>
  new Map((await svc<{ id: string; settling_overdue: boolean }>(`select id, settling_overdue from public.admin_offer_list($1, 'admin@ecc.test', null, null, null, null, 200)`, [ADMIN])).map((r) => [r.id, r.settling_overdue]));

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"]] as const)
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

describe("la migración", () => {
  it("existe, va después de la de ofertas, la de equipos y la de pago estricto, y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names).toContain(MIGRATION);
    for (const before of ["20261206110000_offers", "20261206120000_team", "20261206170000_offers_mark_paid_strict"]) expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf(before));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/admin_offer_list/);
  });
});

describe("email_log: tipo offer_sent", () => {
  it("se reserva una sola vez por clave y un tipo desconocido sigue rechazándose", async () => {
    const claim = () => svc<{ outcome: string }>(`select * from public.email_log_claim($1, 'offer_sent', 'offer_sent:x:1', null, null, 3, 30)`, [ADMIN]);
    expect((await claim())[0]!.outcome).toBe("claimed");
    expect((await claim())[0]!.outcome).toBe("duplicate");
    await expect(t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_inventado', 'y')`, [ADMIN])).rejects.toThrow();
  });
});

describe("admin_offer_list: settling_overdue", () => {
  it("solo una oferta aceptada con una sesión COMPLETADA hace más de 7 días lo lleva", async () => {
    const fresh = await accepted(); // sesión abierta, sin completar
    const settlingRecent = await accepted();
    await svc(`select public.offer_record_session($1, $2, 'completed')`, [settlingRecent.id, settlingRecent.session]);
    const settlingOld = await accepted();
    await svc(`select public.offer_record_session($1, $2, 'completed')`, [settlingOld.id, settlingOld.session]);
    await ageSession(settlingOld.session, 8);
    const expiredOld = await accepted();
    await svc(`select public.offer_record_session($1, $2, 'expired')`, [expiredOld.id, expiredOld.session]);
    await ageSession(expiredOld.session, 30);
    const m = await overdue();
    expect(m.get(fresh.id)).toBe(false);
    expect(m.get(settlingRecent.id)).toBe(false);
    expect(m.get(settlingOld.id)).toBe(true);
    expect(m.get(expiredOld.id)).toBe(false);
  });

  it("una oferta pagada con la sesión completada hace tiempo no lo lleva (ya no está en curso)", async () => {
    const o = await accepted();
    await svc(`select public.offer_mark_paid($1, $2, null, 'pi_o2paid', 90000, 'eur', $3, 'paid')`, [o.id, o.session, CLIENT]);
    await ageSession(o.session, 20);
    expect((await overdue()).get(o.id)).toBe(false);
  });

  it("sigue exigiendo administrador, sin acceso para usuarios ni anónimos, y audita la lectura", async () => {
    await expect(t.as(CLIENT, "aal2", `select * from public.admin_offer_list($1, 'a@b.test')`, [CLIENT])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select * from public.admin_offer_list($1, 'a@b.test')`, [ADMIN])).rejects.toThrow(/permission denied/);
    await expect(svc(`select * from public.admin_offer_list($1, 'a@b.test')`, [CLIENT])).rejects.toThrow();
    const before = (await t.db.query<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = 'offer.list'`)).rows[0]!.n;
    await svc(`select * from public.admin_offer_list($1, 'admin@ecc.test')`, [ADMIN]);
    const after = (await t.db.query<{ n: number }>(`select count(*)::int as n from public.admin_audit_log where action = 'offer.list'`)).rows[0]!.n;
    expect(after).toBe(before + 1);
  });
});

describe("reversión", () => {
  it("restaura la lista sin settling_overdue y la restricción sin offer_sent; idempotente", async () => {
    const own = await createTestDb();
    for (const [id, email] of [[ADMIN, "admin@ecc.test"]] as const)
      await own.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await own.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    await own.asService(`select * from public.email_log_claim($1, 'offer_sent', 'k', null, null, 3, 30)`, [ADMIN]);
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await own.db.exec(down);
    await own.db.exec(down);
    expect((await own.db.query(`select count(*)::int as n from public.email_log where kind = 'offer_sent'`)).rows[0]).toEqual({ n: 0 });
    await expect(own.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_sent', 'z')`, [ADMIN])).rejects.toThrow();
    const rows = await own.asService<Record<string, unknown>>(`select * from public.admin_offer_list($1, 'admin@ecc.test')`, [ADMIN]);
    expect(rows).toEqual([]);
    const cols = (await own.db.query<{ n: string }>(`select pg_get_function_result('public.admin_offer_list(uuid,text,text,text,timestamptz,uuid,integer)'::regprocedure) as n`)).rows[0]!.n;
    expect(cols).not.toMatch(/settling_overdue/);
    await expect(own.as(ADMIN, "aal2", `select * from public.admin_offer_list($1, 'a@b.test')`, [ADMIN])).rejects.toThrow(/permission denied/);
  }, 120_000);
});
