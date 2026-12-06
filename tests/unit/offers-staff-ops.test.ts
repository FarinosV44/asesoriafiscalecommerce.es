/**
 * Operaciones del personal sobre ofertas (src/server/offers/staff-ops.ts) contra la base REAL de PGlite (todas las migraciones), con
 * Stripe y el correo como dobles: orden de las llamadas (base antes que Stripe; marca de baja antes de cancelar la cuota), reintentos
 * seguros, aviso de pago en curso, puerta de las cuotas recurrentes, claves de aviso cerradas y ningún token en los registros.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { DeliverDeps, EmailLogStore } from "@/server/email/deliver";
import { OfferError } from "@/server/offers/errors";
import { acceptOffer, createOfferDraft, linkOfferCheckoutSession, markOfferPaid, markOfferSubscriptionCancel, recordOfferSession, sendOffer, type OfferDb, type OfferDeps } from "@/server/offers/service";
import { OFFER_NOTICES } from "@/server/offers/labels";
import { anonymiseOfferFlow, cancelOfferFlow, cancelSubscriptionFlow, declineOfferFlow, noticeForOfferError, refundKey, sendOfferFlow, stripeOpsFrom, type StripeOps } from "@/server/offers/staff-ops";
import { createTestDb, type TestDb } from "./helpers/pglite";

const ADMIN = "e1000000-0000-4000-8000-000000000001";
const SUPPORT = "e1000000-0000-4000-8000-000000000002";
const CLIENT = "e1000000-0000-4000-8000-000000000003";
const actor = { id: ADMIN, email: "admin@ecc.test" };
let t: TestDb;

const db: OfferDb = {
  async rpc(fn, args = {}) {
    const keys = Object.keys(args);
    const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const values = keys.map((k) => (args[k] !== null && typeof args[k] === "object" ? JSON.stringify(args[k]) : args[k]));
    try {
      const rows = await t.asService<Record<string, unknown>>(fn === "admin_offer_list" ? `select * from public.${fn}(${named})` : `select public.${fn}(${named}) as r`, values);
      return { data: fn === "admin_offer_list" ? rows : rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
};
const deps: OfferDeps = { db };
const items = [{ description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 }];
const draft = async (extra: object = {}) => (await createOfferDraft(deps, actor, { recipient_email: "ana@acme.test", recipient_name: "Ana", title: "Representación fiscal", items, ...extra })).id;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const audit = async (action: string, id: string) => (await t.db.query(`select meta from public.admin_audit_log where action = $1 and target_id = $2`, [action, id])).rows;

let seq = 0;
const session = () => `cs_test_so${String(++seq).padStart(5, "0")}Zz`;
const accepted = async (extra: object = {}) => {
  const id = await draft(extra);
  const s = await sendOffer(deps, actor, id, { termsVersion: "v1" });
  await acceptOffer(deps, s.token, CLIENT);
  const sess = session();
  await linkOfferCheckoutSession(deps, id, CLIENT, sess, null);
  return { id, sess };
};
const paid = async (extra: object = {}, recurring = false) => {
  const a = await accepted(extra);
  await markOfferPaid(deps, a.id, { sessionId: a.sess, paymentStatus: "paid", amountSubtotalCents: 90_000, currency: "eur", payerId: CLIENT, paymentIntentId: `pi_so${++seq}`, ...(recurring ? { subscriptionId: `sub_so${seq}` } : {}) });
  return a;
};

/** Stripe doble: registra cada llamada en orden. */
function stripeDouble(over: Partial<StripeOps> = {}) {
  const calls: string[] = [];
  const ops: StripeOps = {
    expireSession: async (id) => (calls.push(`expire ${id}`), "expired"),
    refundPaymentIntent: async (pi, key) => (calls.push(`refund ${pi} ${key}`), "refunded" as const),
    cancelSubscription: async (sub) => (calls.push(`cancel ${sub}`), "cancelled" as const),
    ...over,
  };
  return { ops, calls };
}

/** Correo doble: registro en memoria con la misma semántica de «una vez por clave». */
function emailDouble(over: { configured?: boolean } = {}) {
  const sent: { to: string; subject: string; html: string; text: string; kind: string; idempotencyKey?: string }[] = [];
  const keys = new Map<string, string>();
  const claims: { userId: string; kind: string; dedupeKey: string; dailyMax?: number | null }[] = [];
  const store: EmailLogStore = {
    async claim(req) {
      claims.push({ userId: req.userId, kind: req.kind, dedupeKey: req.dedupeKey, dailyMax: req.dailyMax });
      if (keys.has(req.dedupeKey)) return { id: keys.get(req.dedupeKey)!, outcome: "duplicate", attempts: 1, createdAt: new Date() };
      const id = `log-${keys.size + 1}`;
      keys.set(req.dedupeKey, id);
      return { id, outcome: "claimed", attempts: 1, createdAt: new Date("2026-12-06T10:00:00Z") };
    },
    async finish() {},
  };
  const email: DeliverDeps = { store, isConfigured: () => over.configured !== false, send: async (m) => (sent.push(m), { status: "sent", id: "re_1" }), log: () => {} };
  return { email, sent, claims };
}

beforeAll(async () => {
  t = await createTestDb();
  await t.db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, 'admin@ecc.test', now()), ($2, 'soporte@ecc.test', now()), ($3, 'ana@acme.test', now())`, [ADMIN, SUPPORT, CLIENT]);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

afterEach(() => vi.restoreAllMocks());

describe("sendOfferFlow: enviar y reenviar", () => {
  const base = { deps, actor, lang: "es" as const, termsVersion: "2026-12-05", recurringOpen: false };

  it("envía un borrador de pago único: congela, devuelve el enlace en claro y manda el correo con kind offer_sent, dedupe por envío y tope por administrador", async () => {
    const id = await draft();
    const { email, sent, claims } = emailDouble();
    const r = await sendOfferFlow({ ...base, email, id, mode: "send" });
    expect(r.kind).toBe("sent");
    if (r.kind !== "sent") return;
    expect(r.delivery).toBe("sent");
    expect(r.sent.url).toMatch(/\/oferta\/[A-Za-z0-9_-]{43}\/$/);
    expect((await row(id)).status).toBe("sent");
    expect((await row(id)).terms_version).toBe("2026-12-05");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe("ana@acme.test");
    expect(sent[0]!.kind).toBe("offer_sent");
    expect(sent[0]!.html).toContain(r.sent.url);
    expect(sent[0]!.text).toContain(r.sent.url);
    expect(sent[0]!.text).toContain("900,00 €");
    expect(claims[0]).toMatchObject({ userId: ADMIN, kind: "offer_sent", dailyMax: 30 });
    expect(claims[0]!.dedupeKey).toMatch(/^offer_sent:[0-9a-f-]{36}:/);
    // ni el token ni el correo en la clave de idempotencia ni en el registro
    const token = r.sent.token;
    expect(JSON.stringify(claims)).not.toContain(token);
    expect(JSON.stringify(claims)).not.toContain("ana@acme.test");
  });

  it("un reenvío rota el enlace, manda otro correo (otra clave) y el enlace anterior deja de valer", async () => {
    const id = await draft();
    const { email, sent, claims } = emailDouble();
    const first = await sendOfferFlow({ ...base, email, id, mode: "send" });
    const second = await sendOfferFlow({ ...base, email, id, mode: "resend", lang: "en", confirmResend: true });
    if (first.kind !== "sent" || second.kind !== "sent") throw new Error("debían enviarse");
    expect(second.sent.resend).toBe(true);
    expect(second.sent.token).not.toBe(first.sent.token);
    expect(new Set(claims.map((c) => c.dedupeKey)).size).toBe(2);
    expect(sent).toHaveLength(2);
    expect(sent[1]!.subject).toMatch(/^Proposal ECC-O-/);
    expect(sent[1]!.text).toContain("€900.00");
    expect(sent[1]!.text).toContain(second.sent.url);
    expect(sent[1]!.text).not.toContain(first.sent.url);
    expect((await row(id)).send_count).toBe(2);
  });

  it("un envío repetido con la misma clave no manda dos correos (idempotente)", async () => {
    const id = await draft();
    const { email, sent } = emailDouble();
    const r = await sendOfferFlow({ ...base, email, id, mode: "send" });
    if (r.kind !== "sent") throw new Error("debía enviarse");
    const { sendOfferEmail } = await import("@/server/offers/offer-send");
    const again = await sendOfferEmail(email, r.sent, { adminId: ADMIN, lang: "es" });
    expect(again).toBe("duplicate");
    expect(sent).toHaveLength(1);
  });

  it("sin Resend configurado la oferta queda enviada y la pantalla recibe «disabled» con el enlace para copiarlo", async () => {
    const id = await draft();
    const { email, sent } = emailDouble({ configured: false });
    const r = await sendOfferFlow({ ...base, email, id, mode: "send" });
    expect(r.kind === "sent" && r.delivery).toBe("disabled");
    expect(sent).toHaveLength(0);
    expect((await row(id)).status).toBe("sent");
  });

  it("una oferta recurrente no se envía con la puerta cerrada (y la base no cambia); con la puerta abierta sí", async () => {
    const id = await draft({ billing_interval: "month" });
    const { email, sent } = emailDouble();
    expect(await sendOfferFlow({ ...base, email, id, mode: "send" })).toEqual({ kind: "refused", notice: "recurrente-bloqueado" });
    expect((await row(id)).status).toBe("draft");
    expect(sent).toHaveLength(0);
    expect((await sendOfferFlow({ ...base, email, id, mode: "send", recurringOpen: true })).kind).toBe("sent");
  });

  it("si la pantalla creía que era un envío y la oferta ya está enviada, se rechaza: un doble clic no rota el enlace recién enviado", async () => {
    const id = await draft();
    const { email, sent } = emailDouble();
    const first = await sendOfferFlow({ ...base, email, id, mode: "send" });
    const hash = (await row(id)).token_hash;
    expect(await sendOfferFlow({ ...base, email, id, mode: "send" })).toEqual({ kind: "refused", notice: "error-estado" });
    expect((await row(id)).token_hash).toBe(hash);
    expect(sent).toHaveLength(1);
    expect(first.kind).toBe("sent");
    // y al revés: «reenviar» un borrador tampoco
    const d2 = await draft();
    expect(await sendOfferFlow({ ...base, email, id: d2, mode: "resend", confirmResend: true })).toEqual({ kind: "refused", notice: "error-estado" });
    expect((await row(d2)).status).toBe("draft");
  });

  it("canceladas, caducadas, inexistentes: rechazo con clave cerrada y sin correo", async () => {
    const { email, sent } = emailDouble();
    const c = await draft();
    await cancelOfferFlow({ deps, actor, stripe: null, id: c, reason: null, confirmSettling: false });
    expect(await sendOfferFlow({ ...base, email, id: c, mode: "send" })).toEqual({ kind: "refused", notice: "no-enviable" });
    expect(await sendOfferFlow({ ...base, email, id: "e1000000-0000-4000-8000-0000000000ff", mode: "send" })).toEqual({ kind: "refused", notice: "no-existe" });
    expect(sent).toHaveLength(0);
  });
});

describe("cancelOfferFlow: cancelar y caducar las sesiones en Stripe", () => {
  it("cancela primero en la base y después caduca cada sesión abierta, anotándola caducada", async () => {
    const a = await accepted();
    const second = session();
    await linkOfferCheckoutSession(deps, a.id, CLIENT, second, a.sess);
    const s = stripeDouble();
    expect(await cancelOfferFlow({ deps, actor, stripe: s.ops, id: a.id, reason: "motivo", confirmSettling: false })).toBe("cancelada");
    expect((await row(a.id)).status).toBe("cancelled");
    expect(s.calls.sort()).toEqual([`expire ${a.sess}`, `expire ${second}`].sort());
    const states = (await t.db.query<{ state: string }>(`select state from app_private.offer_sessions where offer_id = $1`, [a.id])).rows.map((r) => r.state);
    expect(states).toEqual(["expired", "expired"]);
    expect(await audit("offer.cancel", a.id)).toHaveLength(1);
  });

  it("un pago en curso (sesión completada) exige confirmación: sin ella no cancela y no toca Stripe; con ella cancela y lo avisa", async () => {
    const a = await accepted();
    await recordOfferSession(deps, a.id, a.sess, "completed");
    const s = stripeDouble();
    expect(await cancelOfferFlow({ deps, actor, stripe: s.ops, id: a.id, reason: null, confirmSettling: false })).toBe("confirmar-pago");
    expect((await row(a.id)).status).toBe("accepted");
    expect(s.calls).toEqual([]);
    expect(await cancelOfferFlow({ deps, actor, stripe: s.ops, id: a.id, reason: null, confirmSettling: true })).toBe("cancelada-pago-en-curso");
    expect((await row(a.id)).status).toBe("cancelled");
  });

  it("una sesión que Stripe dice ya completada se anota completada (no caducada) y se avisa del pago en curso", async () => {
    const a = await accepted();
    const s = stripeDouble({ expireSession: async () => "complete" });
    expect(await cancelOfferFlow({ deps, actor, stripe: s.ops, id: a.id, reason: null, confirmSettling: false })).toBe("cancelada-pago-en-curso");
    const st = (await t.db.query<{ state: string }>(`select state from app_private.offer_sessions where session_id = $1`, [a.sess])).rows[0]!.state;
    expect(st).toBe("completed");
  });

  it("si Stripe falla al caducar, la oferta queda cancelada y se avisa (sin texto de Stripe); sin Stripe configurado, igual", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await accepted();
    const failing = stripeDouble({ expireSession: async () => { throw Object.assign(new Error("clave sk_live_SECRETA rechazada"), { type: "StripeAuthenticationError", code: "api_key_invalid" }); } });
    expect(await cancelOfferFlow({ deps, actor, stripe: failing.ops, id: a.id, reason: null, confirmSettling: false })).toBe("cancelada-stripe-fallo");
    expect((await row(a.id)).status).toBe("cancelled");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("SECRETA");
    const b = await accepted();
    expect(await cancelOfferFlow({ deps, actor, stripe: null, id: b.id, reason: null, confirmSettling: false })).toBe("cancelada-stripe-fallo");
  });

  it("un borrador o una enviada se cancelan sin sesiones; repetir dice «sin cambio»; una pagada no se cancela (la base lo rechaza)", async () => {
    const d = await draft();
    expect(await cancelOfferFlow({ deps, actor, stripe: null, id: d, reason: null, confirmSettling: false })).toBe("cancelada");
    expect(await cancelOfferFlow({ deps, actor, stripe: null, id: d, reason: null, confirmSettling: false })).toBe("cancelada-sin-cambio");
    const p = await paid();
    const e = await cancelOfferFlow({ deps, actor, stripe: null, id: p.id, reason: null, confirmSettling: false }).catch((x) => x);
    expect(e).toBeInstanceOf(OfferError);
    expect(noticeForOfferError(e)).toBe("no-cancelable");
    expect(await cancelOfferFlow({ deps, actor, stripe: null, id: "e1000000-0000-4000-8000-0000000000fe", reason: null, confirmSettling: false })).toBe("no-existe");
  });
});

describe("declineOfferFlow: rechazar el encargo y devolver", () => {
  it("declara en la base y pide la devolución íntegra con la clave ecc-offer-refund-<id>; repetirlo reintenta con la MISMA clave", async () => {
    const p = await paid();
    const s = stripeDouble();
    const pi = (await row(p.id)).stripe_payment_intent_id as string;
    expect(await declineOfferFlow({ deps, actor, stripe: s.ops, id: p.id, reason: "no aceptamos" })).toBe("rechazada");
    expect((await row(p.id)).status).toBe("declined");
    expect(s.calls).toEqual([`refund ${pi} ${refundKey(p.id)}`]);
    expect(refundKey(p.id)).toBe(`ecc-offer-refund-${p.id}`);
    expect(await declineOfferFlow({ deps, actor, stripe: s.ops, id: p.id, reason: null })).toBe("rechazada-sin-cambio");
    expect(s.calls).toEqual([`refund ${pi} ${refundKey(p.id)}`, `refund ${pi} ${refundKey(p.id)}`]);
    expect(await audit("offer.decline", p.id)).toHaveLength(1);
  });

  it("con cuota: marca la baja ANTES de cancelar la suscripción; si la marca falla, no se cancela", async () => {
    const p = await paid({ billing_interval: "month" }, true);
    const order: string[] = [];
    const sub = (await row(p.id)).stripe_subscription_id as string;
    const s = stripeDouble({
      refundPaymentIntent: async () => (order.push("refund"), "refunded" as const),
      cancelSubscription: async () => {
        order.push(`cancel (marca ya: ${(await row(p.id)).sub_cancel_at !== null})`);
        return "cancelled" as const;
      },
    });
    expect(await declineOfferFlow({ deps, actor, stripe: s.ops, id: p.id, reason: null })).toBe("rechazada");
    expect(order).toEqual(["refund", "cancel (marca ya: true)"]);
    expect(sub).toMatch(/^sub_/);
    // marca que falla: sin cancelación
    const q = await paid({ billing_interval: "month" }, true);
    const failingDb: OfferDb = { rpc: (fn, args) => (fn === "admin_offer_mark_subscription_cancel" ? Promise.resolve({ data: null, error: { message: "offer_invalid_data" } }) : db.rpc(fn, args)) };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const s2 = stripeDouble();
    expect(await declineOfferFlow({ deps: { db: failingDb }, actor, stripe: s2.ops, id: q.id, reason: null })).toBe("rechazada-stripe-fallo");
    expect(s2.calls.some((c) => c.startsWith("cancel"))).toBe(false);
    spy.mockRestore();
  });

  it("si Stripe falla al devolver, la oferta queda rechazada y se avisa; reintentar completa lo que falta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await paid();
    let fail = true;
    const calls: string[] = [];
    const ops = stripeDouble({ refundPaymentIntent: async (pi, key) => { calls.push(key); if (fail) throw Object.assign(new Error("x"), { type: "StripeConnectionError" }); return "refunded" as const; } }).ops;
    expect(await declineOfferFlow({ deps, actor, stripe: ops, id: p.id, reason: null })).toBe("rechazada-stripe-fallo");
    expect((await row(p.id)).status).toBe("declined");
    fail = false;
    expect(await declineOfferFlow({ deps, actor, stripe: ops, id: p.id, reason: null })).toBe("rechazada-sin-cambio");
    expect(new Set(calls)).toEqual(new Set([refundKey(p.id)]));
  });

  it("sin Stripe no se devuelve nada (avisa de hacerlo a mano); una oferta ya devuelta no hace nada; una no pagada no se puede rechazar", async () => {
    const p = await paid();
    expect(await declineOfferFlow({ deps, actor, stripe: null, id: p.id, reason: null })).toBe("rechazada-sin-stripe");
    expect((await row(p.id)).status).toBe("declined");
    const a = await accepted();
    const e = await declineOfferFlow({ deps, actor, stripe: stripeDouble().ops, id: a.id, reason: null }).catch((x) => x);
    expect(noticeForOfferError(e)).toBe("no-rechazable");
  });
});

describe("cancelSubscriptionFlow", () => {
  it("marca y después cancela; repetirlo es seguro; sin Stripe no marca nada; sin cuota no aplica", async () => {
    const p = await paid({ billing_interval: "month" }, true);
    const sub = (await row(p.id)).stripe_subscription_id as string;
    const none = await cancelSubscriptionFlow({ deps, actor, stripe: null, id: p.id });
    expect(none).toBe("cuota-sin-stripe");
    expect((await row(p.id)).sub_cancel_at).toBeNull();
    const s = stripeDouble();
    expect(await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: p.id })).toBe("cuota-cancelada");
    expect(await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: p.id })).toBe("cuota-cancelada");
    expect(s.calls).toEqual([`cancel ${sub}`, `cancel ${sub}`]);
    expect((await row(p.id)).sub_cancel_at).not.toBeNull();
    const one = await paid();
    expect(await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: one.id })).toBe("cuota-no-aplica");
    const acc = await accepted();
    expect(await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: acc.id })).toBe("cuota-no-aplica");
  });

  it("si Stripe falla se avisa y la marca queda (la baja la inició ECC)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await paid({ billing_interval: "month" }, true);
    const s = stripeDouble({ cancelSubscription: async () => { throw new Error("red"); } });
    expect(await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: p.id })).toBe("cuota-fallo");
    expect((await markOfferSubscriptionCancel(deps, actor, p.id)).changed).toBe(false); // ya constaba
  });
});

describe("anonymiseOfferFlow y los avisos cerrados", () => {
  it("anonimiza una cancelada; una viva o con dinero reciente se niega con su motivo", async () => {
    const c = await draft();
    await cancelOfferFlow({ deps, actor, stripe: null, id: c, reason: null, confirmSettling: false });
    expect(await anonymiseOfferFlow({ deps, actor, id: c })).toBe("anonimizada");
    expect(await anonymiseOfferFlow({ deps, actor, id: c })).toBe("anonimizada-sin-cambio");
    expect((await row(c)).recipient_email).toMatch(/^erased\+/);
    expect(await anonymiseOfferFlow({ deps, actor, id: await draft() })).toBe("no-borrable-vivo");
    const p = await paid();
    expect(await anonymiseOfferFlow({ deps, actor, id: p.id })).toBe("no-borrable-plazo");
    expect(await anonymiseOfferFlow({ deps, actor, id: "e1000000-0000-4000-8000-0000000000fd" })).toBe("no-existe");
  });

  it("un personal que no es administrador no puede nada (la base lo vuelve a exigir)", async () => {
    const id = await draft();
    const e = await cancelOfferFlow({ deps, actor: { id: SUPPORT, email: "soporte@ecc.test" }, stripe: null, id, reason: null, confirmSettling: false }).catch((x) => x);
    expect(e).toBeInstanceOf(OfferError);
    expect((e as OfferError).code).toBe("forbidden");
    expect(noticeForOfferError(e)).toBe("error");
  });

  it("noticeForOfferError solo devuelve claves con texto en OFFER_NOTICES", () => {
    const codes = ["invalid", "not_found", "not_available", "not_editable", "not_sendable", "not_cancellable", "not_declinable", "not_refundable", "not_erasable", "forbidden", "unavailable", "immutable"] as const;
    for (const c of codes) expect(OFFER_NOTICES, c).toHaveProperty(noticeForOfferError(new OfferError(c)));
    expect(noticeForOfferError(new OfferError("not_erasable", "accepted"))).toBe("no-borrable-vivo");
    expect(noticeForOfferError(new OfferError("not_erasable", "paid"))).toBe("no-borrable-plazo");
    expect(noticeForOfferError(new Error("connection refused: password=hunter2"))).toBe("error");
  });
});


describe("auditoría de O2: L1 carrera de envío, confirmación de reenvío, L3 rastro de Stripe, I-2", () => {
  const base = { deps, actor, lang: "es" as const, termsVersion: "2026-12-05", recurringOpen: false };
  const trail = async (id: string, action: string) => (await t.db.query<{ admin_id: string; meta: Record<string, unknown> }>(`select admin_id, meta from public.admin_audit_log where action = $1 and target_id = $2`, [action, id])).rows;

  it("L1: dos envíos que leyeron la ficha a la vez (el segundo con una lectura vieja) no rotan el enlace: gana el primero", async () => {
    const id = await draft();
    const { email, sent } = emailDouble();
    // lectura vieja: la ficha tal como la vio la pantalla antes de que el primer clic enviara
    const staleDetail = (await db.rpc("admin_offer_detail", { p_admin: ADMIN, p_admin_email: actor.email, p_id: id })).data;
    const first = await sendOfferFlow({ ...base, email, id, mode: "send" });
    expect(first.kind).toBe("sent");
    const hash = (await row(id)).token_hash;
    const staleDb: OfferDb = { rpc: (fn, args) => (fn === "admin_offer_detail" ? Promise.resolve({ data: staleDetail, error: null }) : db.rpc(fn, args)) };
    const e = await sendOfferFlow({ ...base, deps: { db: staleDb }, email, id, mode: "send" }).catch((x) => x);
    expect(e).toBeInstanceOf(OfferError);
    expect((e as OfferError).code).toBe("transition_invalid");
    expect(noticeForOfferError(e)).toBe("error-estado");
    expect((await row(id)).token_hash).toBe(hash);
    expect((await row(id)).send_count).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("un reenvío sin confirmar se rechaza sin tocar nada; confirmado, rota el enlace", async () => {
    const id = await draft();
    const { email, sent } = emailDouble();
    await sendOfferFlow({ ...base, email, id, mode: "send" });
    const hash = (await row(id)).token_hash;
    expect(await sendOfferFlow({ ...base, email, id, mode: "resend" })).toEqual({ kind: "refused", notice: "confirmar-reenvio" });
    expect((await row(id)).token_hash).toBe(hash);
    expect(sent).toHaveLength(1);
    expect((await sendOfferFlow({ ...base, email, id, mode: "resend", confirmResend: true })).kind).toBe("sent");
    expect((await row(id)).token_hash).not.toBe(hash);
  });

  it("L2: el correo sale con el importe y la periodicidad que devolvió la base al enviar, no con una lectura aparte", async () => {
    const id = await draft({ items: [{ description: "Alta", quantity: 3, unit_amount_cents: 123_450 }] });
    const { email, sent } = emailDouble();
    const r = await sendOfferFlow({ ...base, email, id, mode: "send" });
    if (r.kind !== "sent") throw new Error("debía enviarse");
    expect(r.sent).toMatchObject({ amountCents: 370_350, billingInterval: "one_off" });
    expect(sent[0]!.text).toContain("3.703,50 €");
  });

  it("L3: rechazar deja el rastro de la devolución con quién la pidió y el resultado; repetirlo por otro administrador también", async () => {
    const p = await paid();
    const s = stripeDouble();
    await declineOfferFlow({ deps, actor, stripe: s.ops, id: p.id, reason: null });
    const other = { id: SUPPORT, email: "soporte@ecc.test" };
    await t.db.query(`update public.staff set role = 'admin' where user_id = $1`, [SUPPORT]);
    await declineOfferFlow({ deps, actor: other, stripe: s.ops, id: p.id, reason: null });
    await t.db.query(`update public.staff set role = 'support' where user_id = $1`, [SUPPORT]);
    const rows = await trail(p.id, "offer.refund_requested");
    expect(rows.map((r) => [r.admin_id, r.meta.outcome])).toEqual([[ADMIN, "ok"], [SUPPORT, "ok"]]);
  });

  it("L3: un fallo de Stripe también deja su fila (failed), y I-2: «ya devuelto» es éxito con resultado already", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const p = await paid();
    const failing = stripeDouble({ refundPaymentIntent: async () => { throw Object.assign(new Error("x"), { type: "StripeConnectionError" }); } });
    expect(await declineOfferFlow({ deps, actor, stripe: failing.ops, id: p.id, reason: null })).toBe("rechazada-stripe-fallo");
    const already = stripeDouble({ refundPaymentIntent: async () => "already" });
    expect(await declineOfferFlow({ deps, actor, stripe: already.ops, id: p.id, reason: null })).toBe("rechazada-sin-cambio");
    expect((await trail(p.id, "offer.refund_requested")).map((r) => r.meta.outcome)).toEqual(["failed", "already"]);
  });

  it("L3: la cuota y la caducidad de sesiones dejan su rastro; sin marca no se llama a Stripe ni se audita", async () => {
    const p = await paid({ billing_interval: "month" }, true);
    const s = stripeDouble();
    await cancelSubscriptionFlow({ deps, actor, stripe: s.ops, id: p.id });
    expect((await trail(p.id, "offer.sub_cancel_stripe")).map((r) => [r.admin_id, r.meta.outcome])).toEqual([[ADMIN, "ok"]]);
    const gone = stripeDouble({ cancelSubscription: async () => "already" });
    await cancelSubscriptionFlow({ deps, actor, stripe: gone.ops, id: p.id });
    expect((await trail(p.id, "offer.sub_cancel_stripe")).map((r) => r.meta.outcome)).toEqual(["ok", "already"]);

    const a = await accepted();
    await linkOfferCheckoutSession(deps, a.id, CLIENT, session(), a.sess);
    await cancelOfferFlow({ deps, actor, stripe: stripeDouble().ops, id: a.id, reason: null, confirmSettling: false });
    const exp = await trail(a.id, "offer.session_expired");
    expect(exp).toHaveLength(1);
    expect(exp[0]!.meta).toMatchObject({ outcome: "ok", count: 2 });

    const q = await paid({ billing_interval: "month" }, true);
    const failDb: OfferDb = { rpc: (fn, args) => (fn === "admin_offer_mark_subscription_cancel" ? Promise.resolve({ data: null, error: { message: "offer_invalid_data" } }) : db.rpc(fn, args)) };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const s2 = stripeDouble();
    await cancelSubscriptionFlow({ deps: { db: failDb }, actor, stripe: s2.ops, id: q.id });
    expect(s2.calls).toEqual([]);
    expect(await trail(q.id, "offer.sub_cancel_stripe")).toEqual([]);
  });

  it("si la auditoría falla, la operación de Stripe ya hecha no se deshace ni cambia el aviso", async () => {
    const p = await paid();
    vi.spyOn(console, "error").mockImplementation(() => {});
    const noAudit: OfferDb = { rpc: (fn, args) => (fn === "admin_offer_audit_stripe" ? Promise.resolve({ data: null, error: { message: "boom" } }) : db.rpc(fn, args)) };
    expect(await declineOfferFlow({ deps: { db: noAudit }, actor, stripe: stripeDouble().ops, id: p.id, reason: null })).toBe("rechazada");
  });
});
describe("stripeOpsFrom: el adaptador real sobre el cliente de Stripe", () => {
  it("devolución con la clave de idempotencia, cancelación tolerante a «ya no existe» y caducidad que distingue sesión completada", async () => {
    const calls: unknown[] = [];
    const client = {
      refunds: { create: async (p: unknown, o: unknown) => { calls.push(["refund", p, o]); if ((p as { payment_intent: string }).payment_intent === "pi_done") throw Object.assign(new Error("x"), { code: "charge_already_refunded" }); if ((p as { payment_intent: string }).payment_intent === "pi_bad") throw Object.assign(new Error("y"), { code: "api_connection_error" }); } },
      subscriptions: { cancel: async (id: string) => { calls.push(["cancel", id]); if (id === "sub_gone") throw Object.assign(new Error("x"), { code: "resource_missing" }); if (id === "sub_bad") throw new Error("y"); } },
      checkout: {
        sessions: {
          expire: async (id: string) => { if (id !== "cs_open") throw new Error("only open"); },
          retrieve: async (id: string) => ({ status: id === "cs_done" ? "complete" : id === "cs_old" ? "expired" : "open" }),
        },
      },
    };
    const ops = stripeOpsFrom(client as never);
    expect(await ops.refundPaymentIntent("pi_1", "ecc-offer-refund-x")).toBe("refunded");
    expect(calls[0]).toEqual(["refund", { payment_intent: "pi_1" }, { idempotencyKey: "ecc-offer-refund-x" }]);
    await expect(ops.cancelSubscription("sub_gone")).resolves.toBe("already");
    await expect(ops.cancelSubscription("sub_live")).resolves.toBe("cancelled");
    await expect(ops.cancelSubscription("sub_bad")).rejects.toThrow();
    // I-2: «charge_already_refunded» es éxito (el dinero ya salió); cualquier otro error de Stripe sigue siéndolo
    expect(await ops.refundPaymentIntent("pi_done", "k")).toBe("already");
    await expect(ops.refundPaymentIntent("pi_bad", "k")).rejects.toThrow("y");
    expect(await ops.expireSession("cs_open")).toBe("expired");
    expect(await ops.expireSession("cs_done")).toBe("complete");
    expect(await ops.expireSession("cs_old")).toBe("expired");
    await expect(ops.expireSession("cs_weird")).rejects.toThrow("only open");
  });
});
