/**
 * Segunda ronda de la auditoría de OFFERS (F1 a F8 y N1 a N5): reembolsos ligados al PaymentIntent de la oferta, pago solo con
 * payment_status = paid, estado «failed» de sesión, búsqueda por ids de Stripe, sal por oferta en la huella y borrado de textos,
 * cancelación automática de ofertas aceptadas sin pagar y borradores viejos, y los detalles menores. PGlite con todas las migraciones.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { generateLinkToken } from "@/lib/security/link-token";
import { createTestDb, type TestDb } from "./helpers/pglite";

const ADMIN = "d1000000-0000-4000-8000-000000000001";
const CLIENT = "d1000000-0000-4000-8000-000000000002";
const OTHER = "d1000000-0000-4000-8000-000000000003";
const ZERO = "00000000-0000-0000-0000-000000000000";
const ITEMS = [{ description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 }];

let t: TestDb;
const svc = <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => t.asService<T>(sql, params);
const err = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => String((e as Error).message));
const owner = (sql: string, params: unknown[] = []) => err(t.db.query(sql, params));
const create = async (extra: object = {}): Promise<{ id: string; reference: string }> =>
  (await svc<{ r: { id: string; reference: string } }>(`select public.admin_offer_create($1, 'admin@ecc.test', $2::jsonb) as r`, [ADMIN, JSON.stringify({ recipient_email: "ana@acme.test", title: "Oferta", items: ITEMS, ...extra })]))[0]!.r;
const send = async (id: string, hash: string) => (await svc<{ r: Record<string, unknown> }>(`select public.admin_offer_send($1, 'admin@ecc.test', $2, $3, 'v1') as r`, [ADMIN, id, hash]))[0]!.r;
const sent = async (extra: object = {}) => {
  const o = await create(extra);
  const tok = generateLinkToken();
  await send(o.id, tok.hash);
  return { ...o, ...tok };
};
const accept = async (hash: string, user: string) => (await svc<{ r: Record<string, unknown> }>(`select public.offer_accept($1, $2, null) as r`, [hash, user]))[0]!.r;
const cancel = async (id: string) =>
  (await svc<{ r: { changed: boolean; open_session_ids: string[] } }>(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'x') as r`, [ADMIN, id]))[0]!.r;
const setSession = async (id: string, s: string, prev: string | null) => (await svc<{ r: boolean }>(`select public.offer_set_checkout_session($1, $2, $3, $4) as r`, [id, CLIENT, s, prev]))[0]!.r;
const record = async (id: string, s: string, state: string) => (await svc<{ r: string }>(`select public.offer_record_session($1, $2, $3) as r`, [id, s, state]))[0]!.r;
let piSeq = 0;
const payRaw = (id: string, s: string | null, over: { status?: string | null; pi?: string | null; payer?: string | null; amount?: number } = {}) =>
  svc<{ r: string }>(`select public.offer_mark_paid($1, $2, null, $3, $4, 'eur', $5, $6) as r`, [
    id, s, over.pi === undefined ? `pi_${++piSeq}` : over.pi, over.amount ?? 90_000, over.payer === undefined ? CLIENT : over.payer, over.status === undefined ? "paid" : over.status,
  ]).then((r) => r[0]!.r);
const refund = async (id: string, pi: string, re: string, full = true) =>
  (await svc<{ r: string }>(`select public.offer_mark_refunded($1, $2, $3, $4) as r`, [id, pi, re, full]))[0]!.r;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const sessions = async (id: string) => (await t.db.query<{ session_id: string; state: string }>(`select session_id, state from app_private.offer_sessions where offer_id = $1 order by created_at, session_id`, [id])).rows;
let sSeq = 0;
const newSession = () => `cs_test_h${String(++sSeq).padStart(5, "0")}Zz`;
const acceptedWithSession = async (extra: object = {}) => {
  const o = await sent(extra);
  await accept(o.hash, CLIENT);
  const session = newSession();
  expect(await setSession(o.id, session, null)).toBe(true);
  return { ...o, session };
};
const paidOffer = async (pi = `pi_good${++piSeq}`) => {
  const o = await acceptedWithSession();
  expect(await payRaw(o.id, o.session, { pi })).toBe("paid");
  return { ...o, pi };
};
async function age(id: string, days: number) {
  await t.db.exec(`set session_replication_role = replica`);
  try {
    const cols = ["created_at", "updated_at", "sent_at", "last_sent_at", "expires_at", "first_viewed_at", "accepted_at", "paid_at", "declined_at", "refunded_at", "cancelled_at"];
    await t.db.query(`update public.offers set ${cols.map((c) => `${c} = ${c} - make_interval(days => $2)`).join(", ")} where id = $1`, [id, days]);
  } finally {
    await t.db.exec(`reset session_replication_role`);
  }
}

beforeAll(async () => {
  t = await createTestDb();
  for (const [id, email] of [[ADMIN, "admin@ecc.test"], [CLIENT, "ana@acme.test"], [OTHER, "other@acme.test"]] as const)
    await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [id, email]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

describe("F1: la devolución se liga al PaymentIntent de la oferta y es total", () => {
  it("devolver SOLO el cobro duplicado no cierra la oferta bien pagada (queda registrada, estado intacto)", async () => {
    const o = await acceptedWithSession();
    const B = newSession();
    await setSession(o.id, B, o.session);
    expect(await payRaw(o.id, o.session, { pi: "pi_GOOD" })).toBe("paid");
    expect(await payRaw(o.id, B, { pi: "pi_DUP" })).toBe("duplicate");
    expect(await refund(o.id, "pi_DUP", "re_DUP1")).toBe("recorded_other");
    expect(await row(o.id)).toMatchObject({ status: "paid", stripe_payment_intent_id: "pi_GOOD", stripe_refund_id: null });
    const rec = await t.db.query(`select payment_intent_id, full_refund from app_private.offer_refunds where offer_id = $1`, [o.id]);
    expect(rec.rows).toEqual([{ payment_intent_id: "pi_DUP", full_refund: true }]);
    expect(await refund(o.id, "pi_DUP", "re_DUP1")).toBe("recorded_other"); // idempotente
    expect((await t.db.query(`select 1 from app_private.offer_refunds where offer_id = $1`, [o.id])).rows).toHaveLength(1);
  });

  it("una devolución PARCIAL del cobro de la oferta se registra sin cerrarla; la total sí", async () => {
    const p = await paidOffer("pi_PART1");
    expect(await refund(p.id, "pi_PART1", "re_PARTIAL", false)).toBe("partial");
    expect((await row(p.id)).status).toBe("paid");
    expect(await refund(p.id, "pi_PART1", "re_FULL1", true)).toBe("refunded");
    expect(await row(p.id)).toMatchObject({ status: "refunded", stripe_refund_id: "re_FULL1" });
    expect(await refund(p.id, "pi_PART1", "re_FULL1", true)).toBe("already_refunded");
    expect(await refund(p.id, "pi_OTRO", "re_X2", true)).toBe("recorded_other");
  });

  it("declinada + devolución total del cobro de la oferta → refunded", async () => {
    const p = await paidOffer("pi_DECL1");
    await svc(`select public.admin_offer_decline($1, 'a@b.test', $2, 'x')`, [ADMIN, p.id]);
    expect(await refund(p.id, "pi_DECL1", "re_D1")).toBe("refunded");
  });

  it("la devolución de un cobro de oferta cancelada (not_payable) se registra; antes de pagar la oferta falla para reintentar", async () => {
    const c = await acceptedWithSession();
    await cancel(c.id);
    expect(await payRaw(c.id, c.session, { pi: "pi_NP1" })).toBe("not_payable");
    expect(await refund(c.id, "pi_NP1", "re_NP1")).toBe("recorded_other");
    const early = await acceptedWithSession(); // aceptada, el pago aún no marcado: reintentar
    expect(await err(refund(early.id, "pi_EARLY", "re_EARLY"))).toMatch(/offer_not_refundable/);
  });

  it("valida los ids (pi_ y re_) y que la devolución no sea de otra oferta", async () => {
    const p = await paidOffer("pi_VAL1");
    expect(await err(refund(p.id, "mal id", "re_ok1"))).toMatch(/offer_invalid_data/);
    expect(await err(refund(p.id, "pi_VAL1", "xx"))).toMatch(/offer_invalid_data/);
    const q = await paidOffer("pi_VAL2");
    expect(await refund(q.id, "pi_VAL2", "re_SHARED1")).toBe("refunded");
    expect(await err(refund(p.id, "pi_VAL1", "re_SHARED1"))).toMatch(/offer_invalid_data/);
  });

  it("oferta recurrente: el PaymentIntent de la primera factura se enlaza después (una sola vez) y entonces la devolución total la cierra", async () => {
    const r = await acceptedWithSession({ billing_interval: "month" });
    await svc(`select public.offer_mark_paid($1, $2, 'sub_REC1', 'pi_INV1', 90000, 'eur', $3, 'paid')`, [r.id, r.session, CLIENT]);
    // offer_mark_paid ya exige el PaymentIntent (O2): este estado (pagada sin PaymentIntent) solo existe en filas anteriores a esa
    // migración; se reproduce con el propietario para seguir probando el vínculo de respaldo.
    await t.db.exec(`set session_replication_role = replica`);
    await t.db.query(`update public.offers set stripe_payment_intent_id = null where id = $1`, [r.id]);
    await t.db.exec(`reset session_replication_role`);
    expect(await err(refund(r.id, "pi_INV2", "re_INV0"))).toMatch(/offer_not_refundable/); // aún sin enlazar: reintentar
    const bind = async (sub: string, pi: string) => (await svc<{ r: boolean }>(`select public.offer_bind_payment_intent($1, $2, $3) as r`, [r.id, sub, pi]))[0]!.r;
    expect(await err(bind("sub_OTRA", "pi_INV2"))).toMatch(/offer_invalid_data/); // la suscripción no es la de la oferta
    expect(await bind("sub_REC1", "pi_INV2")).toBe(true);
    expect(await bind("sub_REC1", "pi_INV3")).toBe(false); // ya enlazado: no se reescribe
    expect(await refund(r.id, "pi_INV2", "re_INV2")).toBe("refunded");
  });
});

describe("F2: solo se marca pagada con payment_status = paid", () => {
  it("unpaid, no_payment_required, nulo o cualquier otro valor se rechazan y no cambian nada", async () => {
    const o = await acceptedWithSession();
    for (const status of ["unpaid", "no_payment_required", "PAID", "", null]) {
      expect(await err(payRaw(o.id, o.session, { status })), String(status)).toMatch(/offer_payment_not_settled|offer_invalid_data/);
    }
    expect(await row(o.id)).toMatchObject({ status: "accepted" });
    expect(await payRaw(o.id, o.session, { status: "paid" })).toBe("paid");
  });
});

describe("F4: estado «failed» de sesión", () => {
  it("completed → failed (async_payment_failed) no bloquea abrir otra sesión; failed no vuelve a completed ni a expired", async () => {
    const o = await acceptedWithSession();
    expect(await record(o.id, o.session, "completed")).toBe("completed");
    expect(await err(setSession(o.id, newSession(), o.session))).toMatch(/offer_session_completed/);
    expect(await record(o.id, o.session, "failed")).toBe("failed");
    expect((await sessions(o.id))[0]!.state).toBe("failed");
    const data = (await svc<{ r: { has_completed_session: boolean } }>(`select public.offer_checkout_data($1, $2) as r`, [o.id, CLIENT]))[0]!.r;
    expect(data.has_completed_session).toBe(false);
    const next = newSession();
    expect(await setSession(o.id, next, o.session)).toBe(true);
    expect(await record(o.id, o.session, "completed")).toBe("failed");
    expect(await record(o.id, o.session, "expired")).toBe("failed");
  });

  it("una sesión que ya cobró la oferta no pasa a failed; un estado desconocido se rechaza", async () => {
    const p = await paidOffer();
    expect(await record(p.id, p.session, "failed")).toBe("completed");
    expect(await err(record(p.id, p.session, "open"))).toMatch(/offer_invalid_data/);
  });
});

describe("F5: búsqueda de la oferta por ids de Stripe", () => {
  const lookup = async (a: { s?: string | null; sub?: string | null; pi?: string | null }) =>
    (await svc<{ r: string | null }>(`select public.offer_lookup_by_stripe($1, $2, $3) as r`, [a.s ?? null, a.sub ?? null, a.pi ?? null]))[0]!.r;
  it("resuelve por sesión (también una antigua), por suscripción y por PaymentIntent; null si no hay nada", async () => {
    const o = await acceptedWithSession({ billing_interval: "month" });
    const B = newSession();
    await setSession(o.id, B, o.session);
    await svc(`select public.offer_mark_paid($1, $2, 'sub_LK1', 'pi_LK1', 90000, 'eur', $3, 'paid')`, [o.id, B, CLIENT]);
    expect(await lookup({ s: o.session })).toBe(o.id);
    expect(await lookup({ s: B })).toBe(o.id);
    expect(await lookup({ sub: "sub_LK1" })).toBe(o.id);
    expect(await lookup({ pi: "pi_LK1" })).toBe(o.id);
    expect(await lookup({ s: "cs_test_nadie1" })).toBeNull();
    expect(await lookup({})).toBeNull();
    expect(await err(lookup({ s: "mal id" }))).toMatch(/offer_invalid_data/);
  });
});

describe("F7 y N5: la huella lleva sal por oferta; el borrado quita sal, título y partidas", () => {
  it("dos ofertas con el mismo contenido tienen huellas distintas; la sal no se cambia tras enviar", async () => {
    const a = await sent({ title: "Igual" });
    const b = await sent({ title: "Igual", recipient_email: "ana@acme.test" });
    const ra = await row(a.id);
    const rb = await row(b.id);
    expect(ra.content_salt).toMatch(/^[0-9a-f]{32}$/);
    expect(ra.content_salt).not.toBe(rb.content_salt);
    expect(ra.content_sha256).not.toBe(rb.content_sha256);
    expect(await owner(`update public.offers set content_salt = repeat('a', 32) where id = $1`, [a.id])).toMatch(/offer_immutable/);
    await send(a.id, generateLinkToken().hash);
    expect((await row(a.id)).content_salt).toBe(ra.content_salt);
    expect((await row(a.id)).content_sha256).toBe(ra.content_sha256);
  });

  it("anonimizar anula la sal y sustituye título y texto de las partidas (importes y cantidades se conservan); no se puede adivinar el correo con la huella", async () => {
    const c = await sent({ recipient_email: "ana@acme.test", title: "Representación de Acme", items: [{ description: "Servicio X de Acme GmbH", quantity: 2, unit_amount_cents: 5000 }] });
    await cancel(c.id);
    const before = await row(c.id);
    expect((await svc<{ r: boolean }>(`select public.admin_offer_anonymise($1, 'a@b.test', $2) as r`, [ADMIN, c.id]))[0]!.r).toBe(true);
    const r = await row(c.id);
    expect(r).toMatchObject({ content_salt: null, title: "[erased]", amount_cents: 10_000, content_sha256: before.content_sha256 });
    expect(r.items).toEqual([{ description: "[erased]", quantity: 2, unit_amount_cents: 5000 }]);
    // Sin la sal, probar un correo candidato no confirma nada.
    const guess = await t.one<{ hit: boolean }>(`select encode(sha256(convert_to(jsonb_build_object('reference', reference, 'recipient_email', 'ana@acme.test') ::text, 'UTF8')), 'hex') = content_sha256 as hit from public.offers where id = $1`, [c.id]);
    expect(guess.hit).toBe(false);
    expect(await owner(`update public.offers set title = 'Otra cosa' where id = $1`, [c.id])).toMatch(/offer_immutable/);
  });

  it("el borrado solo vale con la forma exacta (título, partidas y sal incluidos)", async () => {
    const c = await sent({ title: "Secreto", items: [{ description: "Secreto", quantity: 1, unit_amount_cents: 700 }] });
    await cancel(c.id);
    const base = `recipient_email = 'erased+' || id::text || '@invalid.invalid', recipient_name = null, conditions = null, accepted_by = null, cancel_reason = null, decline_reason = null, anonymised_at = now()`;
    expect(await owner(`update public.offers set ${base} where id = $1`, [c.id])).toMatch(/offer_immutable/); // título y partidas sin borrar
    expect(await owner(`update public.offers set ${base}, title = '[erased]', items = '[{"description":"[erased]","quantity":1,"unit_amount_cents":700}]'::jsonb where id = $1`, [c.id])).toMatch(/offer_immutable/); // sal sin borrar
    expect(await owner(`update public.offers set ${base}, title = '[erased]', content_salt = null, items = '[{"description":"otro","quantity":1,"unit_amount_cents":700}]'::jsonb where id = $1`, [c.id])).toMatch(/offer_immutable/);
    expect(await owner(`update public.offers set ${base}, title = '[erased]', content_salt = null, items = '[{"description":"[erased]","quantity":1,"unit_amount_cents":700}]'::jsonb where id = $1`, [c.id])).toBe("ok");
  });
});

describe("F8: cancelación automática y correo solo en estados vivos", () => {
  it("el barrido cancela las aceptadas sin pagar pasados 14 días y los borradores de más de 90 días; las pagadas y los borradores recientes, no", async () => {
    const acc = await sent();
    await accept(acc.hash, CLIENT);
    const accNew = await sent();
    await accept(accNew.hash, CLIENT);
    const paid = await paidOffer();
    const old = await create({ recipient_name: "Borrador viejo", conditions: "pii" });
    const young = await create();
    await age(acc.id, 15);
    await age(accNew.id, 13);
    await age(paid.id, 400);
    await age(old.id, 91);
    await age(young.id, 89);
    const n = (await svc<{ r: number }>(`select public.offers_expire_due() as r`))[0]!.r;
    expect(n).toBeGreaterThanOrEqual(2);
    expect(await row(acc.id)).toMatchObject({ status: "cancelled", cancelled_by: ZERO });
    expect((await row(acc.id)).cancelled_at).not.toBeNull();
    expect((await row(accNew.id)).status).toBe("accepted");
    expect((await row(paid.id)).status).toBe("paid");
    expect((await row(old.id)).status).toBe("cancelled");
    expect((await row(young.id)).status).toBe("draft");
    const a = await t.db.query<{ meta: Record<string, number> }>(`select meta from public.admin_audit_log where action = 'offer.expire_sweep' order by id desc limit 1`);
    expect(a.rows[0]!.meta).toMatchObject({ auto_cancelled_unpaid: 1, auto_cancelled_drafts: 1 });
    expect((await svc<{ r: number }>(`select public.offers_expire_due() as r`))[0]!.r).toBe(0);
    // Un cobro tardío de la oferta cancelada automáticamente se devuelve (not_payable).
    const late = await acceptedWithSession();
    await age(late.id, 15);
    await svc(`select public.offers_expire_due()`);
    expect(await payRaw(late.id, late.session)).toBe("not_payable");
  });

  it("la purga anonimiza lo cancelado automáticamente pasados 90 días más", async () => {
    const old = await create({ recipient_name: "Borrador viejo" });
    await age(old.id, 91);
    await svc(`select public.offers_expire_due()`);
    expect((await row(old.id)).anonymised_at).toBeNull();
    await age(old.id, 91);
    expect((await svc<{ r: number }>(`select public.offers_purge_due() as r`))[0]!.r).toBeGreaterThanOrEqual(1);
    expect((await row(old.id)).recipient_email).toBe(`erased+${old.id}@invalid.invalid`);
  });

  it("offer_recipient_email solo con la oferta viva (enviada o vista y vigente), no aceptada ni final", async () => {
    const email = async (hash: string) => (await svc<{ r: string | null }>(`select public.offer_recipient_email($1) as r`, [hash]))[0]!.r;
    const o = await sent();
    expect(await email(o.hash)).toBe("ana@acme.test");
    await svc(`select public.offer_mark_viewed($1)`, [o.hash]);
    expect(await email(o.hash)).toBe("ana@acme.test");
    await accept(o.hash, CLIENT);
    expect(await email(o.hash)).toBeNull();
  });
});

describe("N1: el INSERT valida todos los campos, no solo el estado", () => {
  it("un borrador insertado con campos de pago, aceptación, enlace o anonimización se rechaza", async () => {
    const tok = generateLinkToken();
    const cols: [string, string][] = [
      ["token_hash", `'${tok.hash}'`], ["send_count", "3"], ["accepted_by", `'${CLIENT}'`], ["accepted_at", "now()"], ["paid_at", "now()"],
      ["stripe_checkout_session_id", "'cs_test_forged'"], ["stripe_payment_intent_id", "'pi_forged'"], ["stripe_subscription_id", "'sub_forged'"],
      ["anonymised_at", "now()"], ["first_viewed_at", "now()"], ["declined_at", "now()"], ["refunded_at", "now()"], ["stripe_refund_id", "'re_forged'"],
      ["terms_version", "'v1'"], ["content_sha256", `repeat('a', 64)`], ["content_salt", `repeat('a', 32)`], ["sent_at", "now()"], ["expires_at", "now()"],
      ["cancelled_at", "now()"], ["cancelled_by", `'${ADMIN}'`], ["cancel_reason", "'x'"], ["decline_reason", "'x'"],
    ];
    for (const [col, val] of cols) {
      const e = await owner(`insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by, ${col})
        values ('ECC-O-2026-9${String(piSeq++).padStart(3, "0")}', 'v@acme.test', 'T', '[{"description":"x","quantity":1,"unit_amount_cents":100}]', 100, '${ADMIN}', ${val})`);
      expect(e, col).toMatch(/offer_transition_invalid|offers_|check|violates/);
    }
    const okRow = await owner(`insert into public.offers (reference, recipient_email, title, items, amount_cents, created_by, entity_id)
      values ('ECC-O-2026-8001', 'v@acme.test', 'T', '[{"description":"x","quantity":1,"unit_amount_cents":100}]', 100, '${ADMIN}', null)`);
    expect(okRow).toBe("ok");
  });
});

describe("N2: la caducidad se acota al reenviar y no se caduca antes de tiempo", () => {
  it("un reenvío con caducidad a 10 años, en el pasado o con la ya vigente no rotada se rechaza; el legítimo pasa", async () => {
    const o = await sent({ validity_days: 5 });
    const h = () => generateLinkToken().hash;
    expect(await owner(`update public.offers set status = 'sent', token_hash = $2, send_count = send_count + 1, expires_at = now() + interval '10 years' where id = $1`, [o.id, h()])).toMatch(/offer_immutable/);
    expect(await owner(`update public.offers set status = 'sent', token_hash = $2, send_count = send_count + 1, expires_at = now() - interval '1 day' where id = $1`, [o.id, h()])).toMatch(/offer_immutable/);
    expect(await owner(`update public.offers set status = 'sent', token_hash = $2, send_count = send_count + 1, expires_at = now() + interval '5 days' where id = $1`, [o.id, h()])).toBe("ok");
  });

  it("sent/viewed → expired solo cuando el enlace venció (por cualquier camino)", async () => {
    const s = await sent();
    expect(await owner(`update public.offers set status = 'expired' where id = $1`, [s.id])).toMatch(/offer_transition_invalid|offer_immutable/);
    const v = await sent();
    await svc(`select public.offer_mark_viewed($1)`, [v.hash]);
    expect(await owner(`update public.offers set status = 'expired' where id = $1`, [v.id])).toMatch(/offer_transition_invalid|offer_immutable/);
    await age(s.id, 40);
    expect(await owner(`update public.offers set status = 'expired' where id = $1`, [s.id])).toBe("ok");
  });
});

describe("N3: el pagador no puede ser nulo", () => {
  it("con accepted_by nulo (cuenta borrada) y pagador nulo no se marca pagada", async () => {
    const o = await acceptedWithSession();
    await t.db.query(`update public.offers set accepted_by = null where id = $1`, [o.id]); // lo que hace ON DELETE SET NULL
    expect(await err(payRaw(o.id, o.session, { payer: null }))).toMatch(/offer_payment_mismatch/);
    expect(await err(payRaw(o.id, o.session, { payer: CLIENT }))).toMatch(/offer_payment_mismatch/);
    expect((await row(o.id)).status).toBe("accepted");
  });
});

describe("N4: cancelar devuelve TODAS las sesiones abiertas", () => {
  it("dos sesiones abiertas salen las dos, ordenadas; las expiradas no", async () => {
    const o = await acceptedWithSession();
    const B = newSession();
    const C = newSession();
    await setSession(o.id, B, o.session);
    await setSession(o.id, C, B);
    await record(o.id, B, "expired");
    const c = await cancel(o.id);
    expect(c.open_session_ids).toEqual([o.session, C]);
    expect((await cancel(o.id)).changed).toBe(false);
    expect((await cancel(o.id)).open_session_ids).toEqual([o.session, C]);
  });
});
