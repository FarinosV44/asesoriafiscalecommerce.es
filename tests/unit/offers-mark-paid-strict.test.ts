/**
 * OFFERS O2, nota baja de la auditoría final de O1: en accepted -> paid, offer_mark_paid exige el PaymentIntent y que la suscripción
 * vaya con las ofertas recurrentes y solo con ellas. 20261206166000_offers_mark_paid_strict.sql sobre PGlite con todas las anteriores.
 */
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, migrationFiles, readSql, rollbackDir, type TestDb } from "./helpers/pglite";

const MIGRATION = "20261206166000_offers_mark_paid_strict";
const ADMIN = "d3000000-0000-4000-8000-000000000001";
const CLIENT = "d3000000-0000-4000-8000-000000000002";
const ITEMS = [{ description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 }];

let t: TestDb;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const err = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => String((e as Error).message));
let seq = 0;
const accepted = async (interval: string) => {
  const o = (await svc<{ r: { id: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "Oferta", items: ITEMS, billing_interval: interval })]))[0]!.r;
  const tok = generateLinkToken();
  await svc(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1')`, [ADMIN, o.id, tok.hash]);
  await svc(`select public.offer_accept($1, $2, null)`, [tok.hash, CLIENT]);
  const session = `cs_test_st${String(++seq).padStart(5, "0")}Zz`;
  await svc(`select public.offer_set_checkout_session($1, $2, $3, null)`, [o.id, CLIENT, session]);
  return { id: o.id, session };
};
const pay = (o: { id: string; session: string }, sub: string | null, pi: string | null) =>
  svc<{ r: string }>(`select public.offer_mark_paid($1, $2, $3, $4, 90000, 'eur', $5, 'paid') as r`, [o.id, o.session, sub, pi, CLIENT]).then((r) => r[0]!.r);
const status = (id: string) => t.one<{ status: string }>(`select status from public.offers where id = $1`, [id]).then((r) => r.status);

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"]] as const)
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

describe("la migración", () => {
  it("existe, va después de la de ofertas y tiene su reversión", () => {
    const names = migrationFiles().map((f) => path.basename(f, ".sql"));
    expect(names).toContain(MIGRATION);
    expect(names.indexOf(MIGRATION)).toBeGreaterThan(names.indexOf("20261206110000_offers"));
    expect(readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`))).toMatch(/offer_mark_paid/);
  });
});

describe("offer_mark_paid exige la forma del cobro al pasar a pagada", () => {
  it("pago único sin PaymentIntent, o con suscripción: offer_invalid_data y la oferta sigue aceptada", async () => {
    const a = await accepted("one_off");
    expect(await err(pay(a, null, null))).toMatch(/offer_invalid_data/);
    expect(await err(pay(a, "sub_x1", "pi_x1"))).toMatch(/offer_invalid_data/);
    expect(await status(a.id)).toBe("accepted");
    expect(await pay(a, null, "pi_x1")).toBe("paid");
    expect(await status(a.id)).toBe("paid");
  });

  it("recurrente sin suscripción o sin PaymentIntent: offer_invalid_data; con las dos, pagada", async () => {
    for (const interval of ["month", "quarter", "year"]) {
      const a = await accepted(interval);
      expect(await err(pay(a, null, `pi_r1${interval}`)), interval).toMatch(/offer_invalid_data/);
      expect(await err(pay(a, `sub_r1${interval}`, null)), interval).toMatch(/offer_invalid_data/);
      expect(await status(a.id)).toBe("accepted");
      expect(await pay(a, `sub_r1${interval}`, `pi_r1${interval}`)).toBe("paid");
    }
  });

  it("no cambia el resto: el reintento ya pagado no vuelve a validar la forma y el cobro de una oferta cancelada sigue siendo not_payable", async () => {
    const a = await accepted("one_off");
    expect(await pay(a, null, "pi_again")).toBe("paid");
    expect(await pay(a, null, "pi_again")).toBe("already_paid");
    expect(await pay(a, null, null)).toBe("already_paid");
    const c = await accepted("one_off");
    await svc(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'x')`, [ADMIN, c.id]);
    expect(await pay(c, null, null)).toBe("not_payable");
  });
});

describe("reversión", () => {
  it("restaura la función anterior (acepta pago sin PaymentIntent) y es idempotente", async () => {
    const own = await createTestDb();
    for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"]] as const)
      await own.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
    await own.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
    await own.db.query(`update public.profiles set privacy_accepted_at = now()`);
    const down = readSql(path.join(rollbackDir, `${MIGRATION}.down.sql`));
    await own.db.exec(down);
    await own.db.exec(down);
    const o = (await own.asService<{ r: { id: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "O", items: ITEMS })]))[0]!.r;
    const tok = generateLinkToken();
    await own.asService(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1')`, [ADMIN, o.id, tok.hash]);
    await own.asService(`select public.offer_accept($1, $2, null)`, [tok.hash, CLIENT]);
    await own.asService(`select public.offer_set_checkout_session($1, $2, 'cs_test_down1Zz', null)`, [o.id, CLIENT]);
    const r = await own.asService<{ r: string }>(`select public.offer_mark_paid($1, 'cs_test_down1Zz', null, null, 90000, 'eur', $2, 'paid') as r`, [o.id, CLIENT]);
    expect(r[0]!.r).toBe("paid");
  }, 120_000);
});
