/**
 * Tercera ronda de la auditoría de OFFERS: R3-1 el barrido no cancela una oferta aceptada con un pago en curso (sesión completada) y
 * la cancelación avisa de ello; R3-3 marca de baja de suscripción iniciada por el personal; nits (conflicto de id de devolución con
 * otro PaymentIntent, borrador por updated_at). PGlite con todas las migraciones.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, type TestDb } from "./helpers/pglite";

const ADMIN = "d2000000-0000-4000-8000-000000000001";
const CLIENT = "d2000000-0000-4000-8000-000000000002";
const ZERO = "00000000-0000-0000-0000-000000000000";
const ITEMS = [{ description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 }];

let t: TestDb;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const err = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => String((e as Error).message));
const owner = (sql: string, params: unknown[] = []) => err(t.db.query(sql, params));
const create = async (extra: object = {}): Promise<{ id: string }> =>
  (await svc<{ r: { id: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "Oferta", items: ITEMS, ...extra })]))[0]!.r;
const sent = async (extra: object = {}) => {
  const o = await create(extra);
  const tok = generateLinkToken();
  await svc(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1')`, [ADMIN, o.id, tok.hash]);
  return { ...o, ...tok };
};
const accept = (hash: string) => svc(`select public.offer_accept($1, $2, null)`, [hash, CLIENT]);
const cancel = async (id: string) =>
  (await svc<{ r: { changed: boolean; open_session_ids: string[]; has_settling_payment: boolean } }>(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'x') as r`, [ADMIN, id]))[0]!.r;
const setSession = async (id: string, s: string, prev: string | null) => (await svc<{ r: boolean }>(`select public.offer_set_checkout_session($1, $2, $3, $4) as r`, [id, CLIENT, s, prev]))[0]!.r;
const record = async (id: string, s: string, state: string) => (await svc<{ r: string }>(`select public.offer_record_session($1, $2, $3) as r`, [id, s, state]))[0]!.r;
let seq = 0;
const newSession = () => `cs_test_r3${String(++seq).padStart(5, "0")}Zz`;
const acceptedWithSession = async (extra: object = {}) => {
  const o = await sent(extra);
  await accept(o.hash);
  const session = newSession();
  expect(await setSession(o.id, session, null)).toBe(true);
  return { ...o, session };
};
const pay = (id: string, s: string, sub: string | null, pi: string | null) =>
  svc<{ r: string }>(`select public.offer_mark_paid($1, $2, $3, $4, 90000, 'eur', $5, 'paid') as r`, [id, s, sub, pi, CLIENT]).then((r) => r[0]!.r);
const paidSubscription = async () => {
  const o = await acceptedWithSession({ billing_interval: "month" });
  const sub = `sub_r3${++seq}`;
  expect(await pay(o.id, o.session, sub, `pi_r3first${seq}`)).toBe("paid");
  return { ...o, sub };
};
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const sweep = async () => (await svc<{ r: number }>(`select public.offers_expire_due() as r`))[0]!.r;
const audit = async (action: string, id: string) =>
  (await t.db.query<{ meta: Record<string, unknown> }>(`select meta from public.admin_audit_log where action = $1 and target_id = $2 order by id`, [action, id])).rows;
async function age(id: string, days: number, only?: string[]) {
  await t.db.exec(`set session_replication_role = replica`);
  try {
    const cols = only ?? ["created_at", "updated_at", "sent_at", "last_sent_at", "expires_at", "first_viewed_at", "accepted_at", "paid_at", "declined_at", "refunded_at", "cancelled_at"];
    await t.db.query(`update public.offers set ${cols.map((c) => `${c} = ${c} - make_interval(days => $2)`).join(", ")} where id = $1`, [id, days]);
  } finally {
    await t.db.exec(`reset session_replication_role`);
  }
}

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"]] as const)
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

describe("R3-1: el barrido no cancela una oferta aceptada con el pago en curso", () => {
  it("con una sesión completada (método asíncrono pendiente) la oferta sigue aceptada; con una caducada o fallida sí se cancela", async () => {
    const settling = await acceptedWithSession();
    expect(await record(settling.id, settling.session, "completed")).toBe("completed");
    const expired = await acceptedWithSession();
    expect(await record(expired.id, expired.session, "expired")).toBe("expired");
    const failed = await acceptedWithSession();
    await record(failed.id, failed.session, "completed");
    expect(await record(failed.id, failed.session, "failed")).toBe("failed");
    const open = await acceptedWithSession();
    for (const o of [settling, expired, failed, open]) await age(o.id, 15);
    await sweep();
    expect((await row(settling.id)).status).toBe("accepted");
    expect((await row(expired.id)).status).toBe("cancelled");
    expect((await row(failed.id)).status).toBe("cancelled");
    expect((await row(open.id)).status).toBe("cancelled");
    // Cuando el pago asíncrono se liquida, la oferta se marca pagada con normalidad.
    expect(await pay(settling.id, settling.session, null, "pi_r3settled")).toBe("paid");
  });

  it("la sesión completada que luego falla libera la oferta para el barrido", async () => {
    const o = await acceptedWithSession();
    await record(o.id, o.session, "completed");
    await age(o.id, 20);
    await sweep();
    expect((await row(o.id)).status).toBe("accepted");
    await record(o.id, o.session, "failed");
    await sweep();
    expect(await row(o.id)).toMatchObject({ status: "cancelled", cancel_reason: "auto_unpaid" });
  });

  it("admin_offer_cancel avisa de un pago en curso (has_settling_payment), también al repetir, y lo deja en la auditoría", async () => {
    const o = await acceptedWithSession();
    await record(o.id, o.session, "completed");
    const c1 = await cancel(o.id);
    expect(c1).toMatchObject({ changed: true, has_settling_payment: true, open_session_ids: [] });
    expect(await cancel(o.id)).toMatchObject({ changed: false, has_settling_payment: true });
    expect((await audit("offer.cancel", o.id))[0]!.meta).toMatchObject({ settling_payment: true });
    const n = await acceptedWithSession();
    expect(await cancel(n.id)).toMatchObject({ changed: true, has_settling_payment: false, open_session_ids: [n.session] });
    const d = await create();
    expect(await cancel(d.id)).toMatchObject({ changed: true, has_settling_payment: false });
  });
});

describe("nit: el borrador se cancela por updated_at", () => {
  it("un borrador antiguo pero editado hace poco se conserva; sin tocar 90 días, se cancela", async () => {
    const edited = await create();
    const idle = await create();
    await age(edited.id, 91, ["created_at"]); // creado hace 91 días, editado ahora (updated_at = ahora)
    await age(idle.id, 91);
    await sweep();
    expect((await row(edited.id)).status).toBe("draft");
    expect(await row(idle.id)).toMatchObject({ status: "cancelled", cancel_reason: "auto_stale_draft", cancelled_by: ZERO });
  });
});

describe("nit: id de devolución con otro PaymentIntent", () => {
  it("el mismo id de devolución con un PaymentIntent distinto del registrado se rechaza (no cierra la oferta)", async () => {
    const o = await acceptedWithSession();
    expect(await pay(o.id, o.session, null, "pi_r3own")).toBe("paid");
    const refund = (pi: string, re: string) => svc<{ r: string }>(`select public.offer_mark_refunded($1, $2, $3, true) as r`, [o.id, pi, re]).then((r) => r[0]!.r);
    expect(await refund("pi_r3dup", "re_r3shared")).toBe("recorded_other");
    expect(await err(refund("pi_r3own", "re_r3shared"))).toMatch(/offer_invalid_data/);
    expect((await row(o.id)).status).toBe("paid");
    expect(await refund("pi_r3dup", "re_r3shared")).toBe("recorded_other"); // el reintento legítimo sigue valiendo
  });
});

describe("R3-3: baja de suscripción iniciada por el personal", () => {
  const mark = async (id: string, admin = ADMIN) =>
    (await svc<{ r: { changed: boolean; subscription_id: string } }>(`select public.admin_offer_mark_subscription_cancel($1, 'admin@ecc.test', $2) as r`, [admin, id]))[0]!.r;
  const marked = async (sub: string | null) => (await svc<{ r: boolean }>(`select public.offer_subscription_cancel_marked($1) as r`, [sub]))[0]!.r;

  it("se marca antes de cancelar en Stripe, es idempotente, queda auditada y el webhook la consulta por suscripción", async () => {
    const o = await paidSubscription();
    expect(await marked(o.sub)).toBe(false);
    expect(await mark(o.id)).toEqual({ changed: true, subscription_id: o.sub });
    expect(await mark(o.id)).toEqual({ changed: false, subscription_id: o.sub });
    expect(await marked(o.sub)).toBe(true);
    expect(await marked("sub_desconocida1")).toBe(false);
    expect(await marked(null)).toBe(false);
    expect(await err(marked("sub_mal-formada"))).toMatch(/offer_invalid_data/);
    expect(await row(o.id)).toMatchObject({ sub_cancel_by: ADMIN });
    expect((await row(o.id)).sub_cancel_at).not.toBeNull();
    const a = await audit("offer.sub_cancel", o.id);
    expect(a).toHaveLength(1);
    expect(JSON.stringify(a[0]!.meta)).not.toContain("acme");
  });

  it("solo con una oferta pagada, declinada o devuelta que tenga suscripción; solo un administrador", async () => {
    const accepted = await acceptedWithSession({ billing_interval: "month" });
    expect(await err(mark(accepted.id))).toMatch(/offer_invalid_data/);
    const oneOff = await acceptedWithSession();
    expect(await pay(oneOff.id, oneOff.session, null, "pi_r3one")).toBe("paid");
    expect(await err(mark(oneOff.id))).toMatch(/offer_invalid_data/); // sin suscripción
    expect(await err(mark("d2999999-0000-4000-8000-000000000000"))).toMatch(/offer_not_found/);
    const p = await paidSubscription();
    expect(await err(mark(p.id, CLIENT))).toMatch(/not an active admin|permission|admin/i);
    expect(await marked(p.sub)).toBe(false);
    await svc(`select public.admin_offer_decline($1, 'admin@ecc.test', $2, 'x')`, [ADMIN, p.id]);
    expect(await mark(p.id)).toMatchObject({ changed: true });
  });

  it("el disparador solo admite el marcado una vez, en estados con dinero, sin otro cambio; nunca en el INSERT", async () => {
    const o = await paidSubscription();
    expect(await owner(`update public.offers set sub_cancel_at = now() where id = $1`, [o.id])).toMatch(/offer_immutable/); // faltan los dos campos
    expect(await owner(`update public.offers set sub_cancel_at = now(), sub_cancel_by = '${ADMIN}', paid_at = now() where id = $1`, [o.id])).toMatch(/offer_immutable/);
    expect(await owner(`update public.offers set sub_cancel_at = now(), sub_cancel_by = '${ADMIN}' where id = $1`, [o.id])).toBe("ok");
    expect(await owner(`update public.offers set sub_cancel_by = '${CLIENT}' where id = $1`, [o.id])).toMatch(/offer_immutable/);
    expect(await owner(`update public.offers set sub_cancel_at = null, sub_cancel_by = null where id = $1`, [o.id])).toMatch(/offer_immutable/);
    const acc = await acceptedWithSession({ billing_interval: "month" });
    expect(await owner(`update public.offers set sub_cancel_at = now(), sub_cancel_by = '${ADMIN}' where id = $1`, [acc.id])).toMatch(/offer_immutable/);
    expect(
      await owner(`insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by, sub_cancel_at, sub_cancel_by)
        values ('ECC-O-2026-7001', 'v@acme.test', 'T', '[{"description":"x","quantity":1,"unit_amount_cents":100}]', 100, '${ADMIN}', now(), '${ADMIN}')`),
    ).toMatch(/offer_transition_invalid/);
  });

  it("las funciones nuevas son solo de service_role", async () => {
    for (const fn of ["admin_offer_mark_subscription_cancel", "offer_subscription_cancel_marked"]) {
      const r = await t.db.query<{ anon: boolean; auth: boolean; svc: boolean }>(
        `select has_function_privilege('anon', p.oid, 'EXECUTE') anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') auth, has_function_privilege('service_role', p.oid, 'EXECUTE') svc
           from pg_proc p where p.proname = $1`,
        [fn],
      );
      expect(r.rows, fn).toEqual([{ anon: false, auth: false, svc: true }]);
    }
  });
});
