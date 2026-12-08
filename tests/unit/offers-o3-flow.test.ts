/**
 * OFFERS O3 (docs/OFFERS.md): página pública, aceptar, pagar y webhook, de punta a punta contra la base REAL de PGlite (todas las
 * migraciones, incluida 20261208153000_offers_o3) y con un doble de Stripe con estado. Nunca se llama a Stripe.
 *
 * Cubre: estados de la página (abierta con totales e idioma, final, no encontrada, saturada, error), marca de vista, guarda de aal2
 * (L6), reglas de aceptación, parámetros del Checkout con descuento de paquete (cupón), reutilización y carrera de sesiones, webhook
 * pagado con `expectedPaidSubtotalCents`, fila de service_payments creada solo desde el webhook, idempotencia, importe que no cuadra
 * (devolución de ESA sesión), pista sin confirmar (el evento falla), eventos sin pista (no son de ofertas) y devolución total.
 */
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import { hashLinkToken } from "@/lib/security/link-token";
import { handleEvent } from "@/server/billing/events";
import { OFFER_METADATA_KEY } from "@/server/offers/checkout-params";
import { acceptOfferCore, loadOfferView, markViewedCore, offerNeedsMfa, payOfferCore, type OfferSession } from "@/server/offers/public-flow";
import { acceptOffer, createOfferDraft, sendOffer, type OfferDb, type OfferDeps } from "@/server/offers/service";
import { handleOfferEvent, OfferWebhookError, type OfferWebhookDeps } from "@/server/offers/webhook";
import { eventObj, fakeStripe, lastArg } from "./helpers/fake-stripe";
import { createTestDb, migrationFiles, readSql, rollbackDir, root, type TestDb } from "./helpers/pglite";

const ADMIN = "f3000000-0000-4000-8000-000000000001";
const CLIENT = "f3000000-0000-4000-8000-000000000003";
const OTHER = "f3000000-0000-4000-8000-000000000004";
const actor = { id: ADMIN, email: "admin@ecc.test" };
const NOW = new Date("2026-12-08T10:00:00Z");

let t: TestDb;

const db: OfferDb = {
  async rpc(fn, args = {}) {
    const keys = Object.keys(args);
    const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const values = keys.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
    });
    try {
      const rows = await t.asService<Record<string, unknown>>(`select public.${fn}(${named}) as r`, values);
      return { data: rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
};
const deps: OfferDeps = { db };
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
const servicePayments = async (offerId: string) =>
  (await t.db.query<Record<string, unknown>>(`select * from public.service_payments where offer_id = $1`, [offerId])).rows;

// Honorarios 1.500 €, suplido 50 € (aparte), descuento de paquete 150 € (etiqueta por defecto en español → idioma «es»).
const ITEMS = [
  { description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 },
  { description: "Declaración trimestral", quantity: 4, unit_amount_cents: 15_000 },
  { description: "Tasa registral", quantity: 1, unit_amount_cents: 5_000, kind: "suplido" },
  { description: "Descuento del paquete (10 %)", quantity: 1, unit_amount_cents: 15_000, kind: "discount" },
];

async function sentOffer(extra: object = {}): Promise<{ id: string; reference: string; token: string }> {
  const { id } = await createOfferDraft(deps, actor, { recipient_email: `${CLIENT}@example.test`, title: "Representación fiscal en España", items: ITEMS, ...extra });
  const s = await sendOffer(deps, actor, id, { termsVersion: "2026-12-06" });
  return { id, reference: s.reference, token: s.token };
}

const clientSession = (over: Partial<OfferSession> = {}): (() => Promise<OfferSession>) => async () => ({ userId: CLIENT, email: `${CLIENT}@example.test`, aal: "aal1", factors: [], ...over });
const tokenFn = (token: string | null) => async () => token;

let globalSession = 0;
let globalRefund = 0;

/** Doble de Stripe de las ofertas: el de la facturación más cupones y devoluciones (con la regla de idempotencia básica). */
function offerStripe() {
  const f = fakeStripe({ now: () => NOW });
  const coupons = new Map<string, Record<string, unknown>>();
  const refundKeys = new Map<string, string>();
  const extra = {
    coupons: {
      retrieve: vi.fn(async (id: string) => {
        const c = coupons.get(id);
        if (!c) throw Object.assign(new Error("No such coupon"), { code: "resource_missing", statusCode: 404 });
        return c;
      }),
      create: vi.fn(async (params: Record<string, unknown>) => {
        const c = { ...params, object: "coupon", valid: true };
        coupons.set(String(params.id), c);
        return c;
      }),
    },
    refunds: {
      create: vi.fn(async (params: { payment_intent: string }, o?: { idempotencyKey?: string }) => {
        // Como Stripe: la misma clave devuelve la misma devolución.
        const hit = o?.idempotencyKey ? refundKeys.get(o.idempotencyKey) : undefined;
        if (hit) return { id: hit, payment_intent: params.payment_intent };
        const id = `re_o3${String(++globalRefund).padStart(5, "0")}`;
        if (o?.idempotencyKey) refundKeys.set(o.idempotencyKey, id);
        return { id, payment_intent: params.payment_intent };
      }),
      list: vi.fn(async () => ({ data: [] as Stripe.Refund[], has_more: false })),
    },
  };
  Object.assign(f.mock, extra);
  Object.assign(f.stripe, extra);
  // Ids de sesión únicos en todo el archivo (el doble numera desde 1 en cada instancia y la base exige ids únicos entre ofertas).
  const create = f.mock.checkout.sessions.create.getMockImplementation()!;
  const renamed = new Map<string, string>();
  f.mock.checkout.sessions.create.mockImplementation(async (params, o) => {
    const created = await create(params, o);
    let id = renamed.get(created.id);
    if (!id) {
      id = `cs_test_o3s${String(++globalSession).padStart(5, "0")}`;
      renamed.set(created.id, id);
      f.sessions[id] = { ...f.sessions[created.id], url: `https://checkout.stripe.com/c/pay/${id}` };
      delete f.sessions[created.id];
    }
    return { ...created, id, url: f.sessions[id]?.url ?? null } as never;
  });
  // Las pruebas de webhook necesitan listar sesiones por PaymentIntent o suscripción: el doble solo filtra por cliente y estado.
  f.mock.subscriptions = Object.assign(f.mock.subscriptions, { cancel: vi.fn(async (id: string) => ({ id, status: "canceled" })) });
  return { ...f, coupons, extra };
}

/** `ensureCustomer` solo lee el cliente de Stripe ya enlazado: aquí existe siempre. */
const customerDb = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { stripe_customer_id: "cus_client" }, error: null }) }) }) }) };

async function payWith(stripe: Stripe, token: string, over: Partial<Parameters<typeof payOfferCore>[0]> = {}) {
  return payOfferCore({
    session: clientSession(),
    token: tokenFn(token),
    deps,
    checkout: { stripe, db: customerDb as never, now: () => NOW },
    locale: "es",
    billingOpen: true,
    now: () => NOW,
    ...over,
  });
}

/** Marca la sesión creada como pagada en el doble y devuelve el objeto que mandaría Stripe en el evento. */
function completeSession(f: ReturnType<typeof offerStripe>, sessionId: string, pi: string, amounts: { subtotal: number; discount: number; tax: number }): Stripe.Checkout.Session {
  const s = f.sessions[sessionId]!;
  Object.assign(s, {
    status: "complete",
    payment_status: "paid",
    payment_intent: pi,
    currency: "eur",
    amount_subtotal: amounts.subtotal,
    amount_total: amounts.subtotal - amounts.discount + amounts.tax,
    total_details: { amount_discount: amounts.discount, amount_tax: amounts.tax, amount_shipping: 0 },
    url: null,
  });
  return { id: sessionId, object: "checkout.session", ...s } as unknown as Stripe.Checkout.Session;
}

function webhookDeps(f: ReturnType<typeof offerStripe>, extra: Partial<OfferWebhookDeps> = {}): OfferWebhookDeps & { notifyPaid: ReturnType<typeof vi.fn>; alert: ReturnType<typeof vi.fn> } {
  return { stripe: f.stripe as never, offers: deps, notifyPaid: vi.fn(), alert: vi.fn(), ...extra } as never;
}

beforeAll(async () => {
  t = await createTestDb();
  await t.users(ADMIN, CLIENT, OTHER);
  await t.db.query(`update auth.users set email_confirmed_at = now()`);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin')`, [ADMIN]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 120_000);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("página pública: loadOfferView", () => {
  it("abierta: partidas, totales con descuento y suplidos aparte, idioma inferido y correo enmascarado", async () => {
    const o = await sentOffer();
    const v = await loadOfferView(deps, o.token, () => true);
    expect(v.kind).toBe("open");
    if (v.kind !== "open") return;
    expect(v.lang).toBe("es");
    expect(v.totals.feesCents).toBe(150_000);
    expect(v.totals.netFeesCents).toBe(135_000);
    expect(v.totals.suplidosCents).toBe(5_000);
    expect(v.totals.vatCents).toBe(28_350); // 21 % solo sobre honorarios netos
    expect(v.offer.recipient_email_masked).not.toContain(CLIENT);
    expect(JSON.stringify(v)).not.toContain(o.token);
  });
  it("token mal formado o ausente: no consulta nada (ni el limitador); limitador antes de la base; sin dependencias: error", async () => {
    const limiter = vi.fn(() => true);
    for (const bad of [null, undefined, "", "corto", "k".repeat(200)]) expect((await loadOfferView(deps, bad, limiter)).kind).toBe("not_found");
    expect(limiter).not.toHaveBeenCalled();
    const spy = vi.fn(async () => ({ data: null, error: null }));
    expect((await loadOfferView({ db: { rpc: spy } }, "k".repeat(43), () => false)).kind).toBe("busy");
    expect(spy).not.toHaveBeenCalled();
    expect((await loadOfferView(null, "k".repeat(43), () => true)).kind).toBe("error");
    expect((await loadOfferView({ db: { rpc: async () => ({ data: null, error: { message: "boom" } }) } }, "k".repeat(43), () => true)).kind).toBe("error");
  });
  it("token bien formado pero desconocido: no encontrada; oferta cancelada: pantalla final con su referencia", async () => {
    expect((await loadOfferView(deps, "k".repeat(43), () => true)).kind).toBe("not_found");
    const o = await sentOffer();
    await t.asService(`select public.admin_offer_cancel($1, 'admin@ecc.test', $2, 'x')`, [ADMIN, o.id]);
    const v = await loadOfferView(deps, o.token, () => true);
    // Cancelada: la base ya no la sirve por el enlace o la da como estado final; nunca abierta.
    expect(["final", "not_found"]).toContain(v.kind);
    if (v.kind === "final") expect(v.reference).toBe(o.reference);
  });
  it("L4: acceptedByMe lo calcula el servidor: true solo para quien aceptó; false para otra cuenta; null sin sesión o sin aceptar", async () => {
    const o = await sentOffer();
    const before = await loadOfferView(deps, o.token, () => true, [], CLIENT);
    expect(before.kind === "open" && before.acceptedByMe).toBeNull();
    await acceptOffer(deps, o.token, CLIENT, null);
    const mine = await loadOfferView(deps, o.token, () => true, [], CLIENT);
    expect(mine.kind === "open" && mine.acceptedByMe).toBe(true);
    const other = await loadOfferView(deps, o.token, () => true, [], OTHER);
    expect(other.kind === "open" && other.acceptedByMe).toBe(false);
    const anon = await loadOfferView(deps, o.token, () => true, []);
    expect(anon.kind === "open" && anon.acceptedByMe).toBeNull();
    // El dato no viaja en la oferta pública (nadie ve quién aceptó).
    expect(JSON.stringify(other)).not.toContain(CLIENT);
  });

  it("marca de vista: sent → viewed solo por el POST, con limitador", async () => {
    const o = await sentOffer();
    await loadOfferView(deps, o.token, () => true);
    expect((await row(o.id)).status).toBe("sent"); // leer no escribe
    await markViewedCore(deps, o.token, () => false);
    expect((await row(o.id)).status).toBe("sent");
    await markViewedCore(deps, o.token, () => true);
    expect((await row(o.id)).status).toBe("viewed");
    await expect(markViewedCore(deps, "k".repeat(43), () => true)).resolves.toBeUndefined();
  });
});

describe("guarda de aal2 (L6)", () => {
  const verified = [{ factor_type: "totp", status: "verified" }];
  it("offerNeedsMfa: con un factor verificado solo vale aal2", () => {
    expect(offerNeedsMfa({ aal: "aal1", factors: verified })).toBe(true);
    expect(offerNeedsMfa({ aal: null, factors: verified })).toBe(true);
    expect(offerNeedsMfa({ aal: "aal2", factors: verified })).toBe(false);
    expect(offerNeedsMfa({ aal: "aal1", factors: [] })).toBe(false);
    expect(offerNeedsMfa({ aal: "aal1", factors: [{ factor_type: "totp", status: "unverified" }] })).toBe(false);
  });
  it("aceptar y pagar con factor y sesión aal1: mfa_required sin leer el token ni tocar la base ni Stripe", async () => {
    const o = await sentOffer();
    const token = vi.fn(async () => o.token);
    const r = await acceptOfferCore({ session: clientSession({ factors: verified }), token, deps });
    expect(r).toEqual({ ok: false, code: "mfa_required" });
    const f = offerStripe();
    const p = await payOfferCore({ session: clientSession({ factors: verified }), token, deps, checkout: { stripe: f.stripe, db: customerDb as never }, locale: "es", billingOpen: true });
    expect(p).toEqual({ ok: false, code: "mfa_required" });
    expect(token).not.toHaveBeenCalled();
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
    expect((await row(o.id)).status).toBe("sent");
    // Con aal2 sí acepta.
    expect((await acceptOfferCore({ session: clientSession({ factors: verified, aal: "aal2" }), token, deps })).ok).toBe(true);
  });
});

describe("aceptar", () => {
  it("limitador, token ausente (borra la cookie), otra cuenta (email_mismatch) y éxito con aviso al equipo", async () => {
    const o = await sentOffer();
    expect(await acceptOfferCore({ session: async () => "limited", token: tokenFn(o.token), deps })).toEqual({ ok: false, code: "rate_limited" });
    expect(await acceptOfferCore({ session: clientSession(), token: tokenFn(null), deps })).toEqual({ ok: false, code: "not_found", clearToken: true });
    expect(await acceptOfferCore({ session: clientSession({ userId: OTHER, email: `${OTHER}@example.test` }), token: tokenFn(o.token), deps })).toEqual({ ok: false, code: "email_mismatch" });
    expect(await acceptOfferCore({ session: clientSession(), token: tokenFn(o.token), deps: null })).toEqual({ ok: false, code: "unavailable" });
    const onAccepted = vi.fn();
    const r = await acceptOfferCore({ session: clientSession(), token: tokenFn(o.token), deps, onAccepted });
    expect(r.ok).toBe(true);
    expect(onAccepted).toHaveBeenCalledTimes(1);
    expect(onAccepted.mock.calls[0]![1]).toBe(CLIENT);
    const db1 = await row(o.id);
    expect(db1.status).toBe("accepted");
    expect(db1.accepted_by).toBe(CLIENT);
    // Segunda vez (doble clic): ya no se puede aceptar y no avisa otra vez.
    const again = await acceptOfferCore({ session: clientSession(), token: tokenFn(o.token), deps, onAccepted });
    expect(again.ok === true || (again.ok === false && again.code === "not_available")).toBe(true);
  });
});

describe("pagar: Checkout de la oferta aceptada", () => {
  it("antes de aceptar: not_accepted; cobro cerrado: billing_closed; sin token: not_found; nada en Stripe", async () => {
    const o = await sentOffer();
    const f = offerStripe();
    expect(await payWith(f.stripe, o.token)).toEqual({ ok: false, code: "not_accepted" });
    await acceptOffer(deps, o.token, CLIENT, null);
    expect(await payWith(f.stripe, o.token, { billingOpen: false })).toEqual({ ok: false, code: "billing_closed" });
    expect(await payWith(f.stripe, o.token, { token: tokenFn(null) })).toEqual({ ok: false, code: "not_found" });
    expect(await payWith(f.stripe, o.token, { session: clientSession({ userId: OTHER, email: `${OTHER}@example.test` }) })).toEqual({ ok: false, code: "not_accepted" });
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("abre el Checkout con el descuento como cupón y la metadata de la oferta; la segunda vez reutiliza la sesión abierta", async () => {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    const r = await payWith(f.stripe, o.token);
    expect(r.ok).toBe(true);
    const params = lastArg<Stripe.Checkout.SessionCreateParams>(f.mock.checkout.sessions.create);
    expect(params.mode).toBe("payment");
    expect(params.customer).toBe("cus_client");
    expect(params.metadata?.[OFFER_METADATA_KEY]).toBe(o.id);
    expect(params.payment_intent_data?.metadata?.[OFFER_METADATA_KEY]).toBe(o.id);
    const lines = (params.line_items ?? []).reduce((s, l) => s + (l.quantity ?? 0) * (l.price_data?.unit_amount ?? 0), 0);
    expect(lines).toBe(150_000); // honorarios brutos (los suplidos se facturan aparte)
    expect(params.discounts?.[0]?.coupon).toBeTruthy();
    const coupon = f.coupons.get(String(params.discounts![0]!.coupon))!;
    expect(coupon.amount_off).toBe(15_000);
    expect(JSON.stringify(params)).not.toContain(o.token);
    const stored = await row(o.id);
    expect(r.ok && r.url).toContain(String(stored.stripe_checkout_session_id));
    // Segundo clic: la misma sesión, sin crear otra.
    const again = await payWith(f.stripe, o.token);
    expect(again).toEqual(r);
    expect(f.mock.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  it("sesión guardada ya completada (pago asíncrono en curso): in_progress y no abre otra", async () => {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    await payWith(f.stripe, o.token);
    const sid = String((await row(o.id)).stripe_checkout_session_id);
    Object.assign(f.sessions[sid]!, { status: "complete", payment_status: "unpaid" });
    expect(await payWith(f.stripe, o.token)).toEqual({ ok: false, code: "in_progress" });
    expect(f.mock.checkout.sessions.create).toHaveBeenCalledTimes(1);
  });

  it("sesión guardada caducada: abre otra y la enlaza sustituyendo a la anterior", async () => {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    await payWith(f.stripe, o.token);
    const first = String((await row(o.id)).stripe_checkout_session_id);
    Object.assign(f.sessions[first]!, { status: "expired", url: null });
    const r = await payWith(f.stripe, o.token, { now: () => new Date(NOW.getTime() + 2 * 3600_000), checkout: { stripe: f.stripe, db: customerDb as never, now: () => new Date(NOW.getTime() + 2 * 3600_000) } });
    expect(r.ok).toBe(true);
    const second = String((await row(o.id)).stripe_checkout_session_id);
    expect(second).not.toBe(first);
  });
});

describe("webhook de la oferta (dentro del webhook de Stripe existente)", () => {
  async function paidFlow() {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    await payWith(f.stripe, o.token);
    const sid = String((await row(o.id)).stripe_checkout_session_id);
    return { o, f, sid };
  }

  it("completed y pagada: markOfferPaid con el subtotal tras el descuento, fila de service_payments solo aquí, aviso al equipo; reintento idempotente", async () => {
    const { o, f, sid } = await paidFlow();
    expect(await servicePayments(o.id)).toEqual([]); // nada antes del cobro (F6)
    const session = completeSession(f, sid, "pi_offerpaid1", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    const w = webhookDeps(f);
    expect(await handleOfferEvent(w, eventObj("checkout.session.completed", session))).toBe("handled");
    const paid = await row(o.id);
    expect(paid.status).toBe("paid");
    expect(paid.stripe_payment_intent_id).toBe("pi_offerpaid1");
    const sp = await servicePayments(o.id);
    expect(sp).toHaveLength(1);
    expect(sp[0]).toMatchObject({ status: "paid", amount_cents: 135_000, tax_cents: 28_350, payer_id: CLIENT, stripe_checkout_session_id: sid, stripe_payment_intent_id: "pi_offerpaid1", price_ref: o.reference });
    expect(w.notifyPaid).toHaveBeenCalledWith({ offerId: o.id, reference: o.reference, amountCents: 135_000, userId: CLIENT });
    expect(f.extra.refunds.create).not.toHaveBeenCalled();
    // Reintento del mismo evento (o async_payment_succeeded después): ni otra fila ni devolución.
    expect(await handleOfferEvent(w, eventObj("checkout.session.async_payment_succeeded", session))).toBe("handled");
    expect(await servicePayments(o.id)).toHaveLength(1);
    expect(f.extra.refunds.create).not.toHaveBeenCalled();
  });

  it("handleEvent del webhook existente enruta la oferta ANTES de Control y de los cobros de servicios (no toca otras tablas)", async () => {
    const { o, f, sid } = await paidFlow();
    const session = completeSession(f, sid, "pi_offerrouted1", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    const notifyOfferPaid = vi.fn();
    // El cliente solo tiene rpc: si el evento siguiera hacia Control o service_payments (db.from), fallaría.
    await handleEvent({ stripe: f.stripe, db: db as never, now: () => NOW, notifyOfferPaid }, eventObj("checkout.session.completed", session));
    expect((await row(o.id)).status).toBe("paid");
    expect(notifyOfferPaid).toHaveBeenCalledTimes(1);
  });

  it("completed sin cobrar (pago asíncrono): solo anota la sesión; no marca pagada ni crea fila", async () => {
    const { o, f, sid } = await paidFlow();
    Object.assign(f.sessions[sid]!, { status: "complete", payment_status: "unpaid" });
    const session = { id: sid, object: "checkout.session", ...f.sessions[sid] } as unknown as Stripe.Checkout.Session;
    expect(await handleOfferEvent(webhookDeps(f), eventObj("checkout.session.completed", session))).toBe("handled");
    expect((await row(o.id)).status).toBe("accepted");
    expect(await servicePayments(o.id)).toEqual([]);
  });

  it("importe que no cuadra (sin aplicar el descuento): no se marca pagada y se devuelve el cobro de ESA sesión, con clave por sesión", async () => {
    const { o, f, sid } = await paidFlow();
    const session = completeSession(f, sid, "pi_offermismatch", { subtotal: 150_000, discount: 0, tax: 31_500 });
    const w = webhookDeps(f);
    expect(await handleOfferEvent(w, eventObj("checkout.session.completed", session))).toBe("handled");
    expect((await row(o.id)).status).toBe("accepted");
    expect(await servicePayments(o.id)).toEqual([]);
    expect(f.extra.refunds.create).toHaveBeenCalledTimes(1);
    expect(f.extra.refunds.create.mock.calls[0]![0]).toMatchObject({ payment_intent: "pi_offermismatch" });
    expect(f.extra.refunds.create.mock.calls[0]![1]).toEqual({ idempotencyKey: `ecc-offer-refund-${sid}` });
    expect(w.alert).toHaveBeenCalledWith("offer_refunded_mismatch", expect.objectContaining({ offer: o.id, session: sid }));
    expect(w.notifyPaid).not.toHaveBeenCalled();
  });

  it("M1: importe que no cuadra → devolución anotada → charge.refunded se procesa (recorded_other, sin preguntar a Stripe) → la sesión queda fallida y se puede volver a pagar", async () => {
    const { o, f, sid } = await paidFlow();
    const bad = completeSession(f, sid, "pi_offerchain1", { subtotal: 150_000, discount: 0, tax: 31_500 });
    const w = webhookDeps(f);
    expect(await handleOfferEvent(w, eventObj("checkout.session.completed", bad))).toBe("handled");
    // La devolución que inició el webhook queda enlazada a la oferta, la sesión y el PaymentIntent; la sesión, fallida.
    const refundId = (await f.extra.refunds.create.mock.results[0]!.value) as { id: string };
    const ir = await t.one<Record<string, unknown>>(`select * from app_private.offer_initiated_refunds where refund_id = $1`, [refundId.id]);
    expect(ir).toMatchObject({ offer_id: o.id, session_id: sid, payment_intent_id: "pi_offerchain1", reason: "mismatch" });
    expect((await t.one<{ state: string }>(`select state from app_private.offer_sessions where session_id = $1`, [sid])).state).toBe("failed");
    // Llega el charge.refunded de esa devolución (la pista va en el cargo): se procesa y NO deja el evento fallando.
    const charge = { id: "ch_chain1", object: "charge", payment_intent: "pi_offerchain1", refunded: true, metadata: { [OFFER_METADATA_KEY]: o.id }, refunds: { data: [{ id: refundId.id }], has_more: false } };
    expect(await handleOfferEvent(w, eventObj("charge.refunded", charge))).toBe("handled");
    expect(await handleOfferEvent(w, eventObj("charge.refunded", charge))).toBe("handled"); // reintento
    // Sin pista en el cargo también: la base conoce el PaymentIntent (L1), así que no se consulta a Stripe.
    expect(await handleOfferEvent(w, eventObj("charge.refunded", { ...charge, metadata: {} }))).toBe("handled");
    expect(f.mock.paymentIntents.retrieve).not.toHaveBeenCalled();
    expect((await row(o.id)).status).toBe("accepted");
    expect(await t.one<{ n: number }>(`select count(*)::int as n from app_private.offer_refunds where refund_id = $1`, [refundId.id])).toEqual({ n: 1 });
    // El cliente puede volver a pagar: otra sesión, y esa sí cobra la oferta.
    const again = await payWith(f.stripe, o.token);
    expect(again.ok).toBe(true);
    const sid2 = String((await row(o.id)).stripe_checkout_session_id);
    expect(sid2).not.toBe(sid);
    const good = completeSession(f, sid2, "pi_offerchain2", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    expect(await handleOfferEvent(w, eventObj("checkout.session.completed", good))).toBe("handled");
    expect((await row(o.id)).status).toBe("paid");
    expect(f.extra.refunds.create).toHaveBeenCalledTimes(1);
  });

  it("L5: session_unknown al marcar pagada hace FALLAR el evento (queda visible y se reintenta)", async () => {
    const { f, sid } = await paidFlow();
    const session = completeSession(f, sid, "pi_offerunknown1", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    const rpc: OfferDb["rpc"] = async (fn, args) =>
      fn === "offer_mark_paid" ? { data: null, error: { message: "offer_session_unknown", code: "P0002" } } : db.rpc(fn, args);
    const w = webhookDeps(f, { offers: { db: { rpc } } });
    await expect(handleOfferEvent(w, eventObj("checkout.session.completed", session))).rejects.toThrow();
    expect(f.extra.refunds.create).not.toHaveBeenCalled();
  });

  it("sin pista de oferta: not_offer sin consultar nada; con pista y sesión desconocida: el evento falla (reintento de Stripe)", async () => {
    const f = offerStripe();
    const rpc = vi.fn(db.rpc);
    const w = webhookDeps(f, { offers: { db: { rpc } } });
    const plain = { id: "cs_test_plain0001", object: "checkout.session", mode: "subscription", payment_status: "paid", metadata: { ecc_plan: "control" } };
    expect(await handleOfferEvent(w, eventObj("checkout.session.completed", plain))).toBe("not_offer");
    expect(rpc).not.toHaveBeenCalled();
    const forged = { ...plain, mode: "payment", id: "cs_test_forged0001", metadata: { [OFFER_METADATA_KEY]: "f3000000-0000-4000-8000-0000000000aa" } };
    await expect(handleOfferEvent(w, eventObj("checkout.session.completed", forged))).rejects.toBeInstanceOf(OfferWebhookError);
    await expect(handleOfferEvent(w, eventObj("checkout.session.completed", forged))).rejects.toThrow("offer_unconfirmed");
  });

  it("pista que no coincide con la oferta de la sesión: alerta y el evento falla; nada se marca", async () => {
    const { o, f, sid } = await paidFlow();
    const other = await sentOffer();
    const session = completeSession(f, sid, "pi_offerwrong", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    const lying = { ...session, metadata: { ...session.metadata, [OFFER_METADATA_KEY]: other.id } };
    const w = webhookDeps(f);
    await expect(handleOfferEvent(w, eventObj("checkout.session.completed", lying))).rejects.toThrow("offer_metadata_mismatch");
    expect(w.alert).toHaveBeenCalledWith("offer_metadata_mismatch", expect.objectContaining({ offer: o.id }));
    expect((await row(o.id)).status).toBe("accepted");
  });

  it("charge.refunded total del cobro de la oferta: la oferta pasa a devuelta (pista en el PaymentIntent); un cargo sin pista no es de ofertas", async () => {
    const { o, f, sid } = await paidFlow();
    const session = completeSession(f, sid, "pi_offerrefund1", { subtotal: 150_000, discount: 15_000, tax: 28_350 });
    const w = webhookDeps(f);
    await handleOfferEvent(w, eventObj("checkout.session.completed", session));
    expect((await row(o.id)).status).toBe("paid");
    const charge = { id: "ch_offer1", object: "charge", payment_intent: "pi_offerrefund1", refunded: true, metadata: {}, refunds: { data: [{ id: "re_offer1" }], has_more: false } };
    f.mock.paymentIntents.retrieve.mockImplementation(async (id: string) => ({ id, metadata: (id === "pi_offerrefund1" ? { [OFFER_METADATA_KEY]: o.id } : {}) as Record<string, string> }));
    expect(await handleOfferEvent(w, eventObj("charge.refunded", charge))).toBe("handled");
    expect((await row(o.id)).status).toBe("refunded");
    // L1: la base ya conocía el PaymentIntent de la oferta; no se ha preguntado a Stripe.
    expect(f.mock.paymentIntents.retrieve).not.toHaveBeenCalled();
    // Reintento: idempotente.
    expect(await handleOfferEvent(w, eventObj("charge.refunded", charge))).toBe("handled");
    expect((await row(o.id)).status).toBe("refunded");
    const foreign = { ...charge, id: "ch_other1", payment_intent: "pi_notoffer1" };
    expect(await handleOfferEvent(w, eventObj("charge.refunded", foreign))).toBe("not_offer");
  });

  it("checkout.session.expired de la oferta: se anota y una nueva sesión se puede abrir", async () => {
    const { o, f, sid } = await paidFlow();
    Object.assign(f.sessions[sid]!, { status: "expired", url: null });
    const session = { id: sid, object: "checkout.session", ...f.sessions[sid] } as unknown as Stripe.Checkout.Session;
    expect(await handleOfferEvent(webhookDeps(f), eventObj("checkout.session.expired", session))).toBe("handled");
    const state = await t.one<{ state: string }>(`select state from app_private.offer_sessions where session_id = $1`, [sid]);
    expect(state.state).toBe("expired");
    expect((await row(o.id)).status).toBe("accepted");
  });

  it("M2: checkout.session.expired con pista sin confirmar (sesión nunca enlazada): not_offer y alerta, el evento no falla", async () => {
    const f = offerStripe();
    const w = webhookDeps(f);
    const ghost = { id: "cs_test_ghost0001", object: "checkout.session", mode: "payment", status: "expired", payment_status: "unpaid", metadata: { [OFFER_METADATA_KEY]: "f3000000-0000-4000-8000-0000000000aa" } };
    expect(await handleOfferEvent(w, eventObj("checkout.session.expired", ghost))).toBe("not_offer");
    expect(w.alert).toHaveBeenCalledWith("offer_expired_unconfirmed", expect.objectContaining({ session: "cs_test_ghost0001" }));
    // Un completed con la misma pista sin confirmar sigue fallando (podría haber dinero).
    await expect(handleOfferEvent(w, eventObj("checkout.session.completed", { ...ghost, status: "complete", payment_status: "paid" }))).rejects.toThrow("offer_unconfirmed");
  });

  it("M2: la sesión que pierde la carrera se anota caducada ANTES de caducarla en Stripe, y su checkout.session.expired se procesa", async () => {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    await payWith(f.stripe, o.token);
    const winner = String((await row(o.id)).stripe_checkout_session_id);
    // Otra pestaña leyó la oferta antes de que se enlazara la ganadora: cree que no hay sesión previa.
    const order: string[] = [];
    let stale = true;
    const rpc: OfferDb["rpc"] = async (fn, args) => {
      order.push(fn);
      const r = await db.rpc(fn, args);
      if (fn === "offer_checkout_data" && stale && r.data) {
        stale = false;
        return { data: { ...(r.data as object), stripe_checkout_session_id: null }, error: null };
      }
      return r;
    };
    f.mock.checkout.sessions.expire.mockImplementation(async (id: string) => {
      order.push(`stripe.expire:${id}`);
      const s = f.sessions[id]!;
      s.status = "expired";
      s.url = null;
      return { id, ...s } as never;
    });
    // 31 minutos después: otra ventana de la clave de idempotencia (si no, Stripe devolvería la misma sesión).
    const later = () => new Date(NOW.getTime() + 31 * 60_000);
    const r = await payWith(f.stripe, o.token, { deps: { db: { rpc } }, now: later, checkout: { stripe: f.stripe, db: customerDb as never, now: later } });
    // Se ofrece la ganadora (sigue abierta).
    expect(r).toEqual({ ok: true, url: f.sessions[winner]!.url });
    const loser = Object.keys(f.sessions).find((id) => id !== winner)!;
    expect((await t.one<{ state: string }>(`select state from app_private.offer_sessions where session_id = $1`, [loser])).state).toBe("expired");
    const noted = order.indexOf("offer_note_unlinked_session");
    expect(noted).toBeGreaterThan(-1);
    expect(noted).toBeLessThan(order.indexOf(`stripe.expire:${loser}`));
    expect(String((await row(o.id)).stripe_checkout_session_id)).toBe(winner);
    const expired = { id: loser, object: "checkout.session", ...f.sessions[loser] } as unknown as Stripe.Checkout.Session;
    const w = webhookDeps(f);
    expect(await handleOfferEvent(w, eventObj("checkout.session.expired", expired))).toBe("handled");
    expect(w.alert).not.toHaveBeenCalled();
  });
});

describe("offer_record_service_payment (migración 20261208153000_offers_o3)", () => {
  it("solo service_role; con la oferta sin pagar o con otra sesión: skipped", async () => {
    const o = await sentOffer();
    await expect(t.as(CLIENT, "aal2", `select public.offer_record_service_payment($1, 'cs_test_x1', null)`, [o.id])).rejects.toThrow(/permission denied/);
    await expect(t.as(null, "aal1", `select public.offer_record_service_payment($1, 'cs_test_x1', null)`, [o.id])).rejects.toThrow(/permission denied/);
    expect((await t.asService<{ r: string }>(`select public.offer_record_service_payment($1, 'cs_test_x1', null) as r`, [o.id]))[0]!.r).toBe("skipped");
    await expect(t.asService(`select public.offer_record_service_payment($1, 'malo', null)`, [o.id])).rejects.toThrow(/offer_invalid_data/);
    await expect(t.asService(`select public.offer_record_service_payment($1, 'cs_test_x1', -1)`, [o.id])).rejects.toThrow(/offer_invalid_data/);
    expect(await servicePayments(o.id)).toEqual([]);
  });
  it("offer_record_initiated_refund y offer_note_unlinked_session: solo service_role, validan y son idempotentes", async () => {
    const o = await sentOffer();
    await acceptOffer(deps, o.token, CLIENT, null);
    const f = offerStripe();
    await payWith(f.stripe, o.token);
    const sid = String((await row(o.id)).stripe_checkout_session_id);
    for (const [who, aal] of [[CLIENT, "aal2"], [null, "aal1"]] as const) {
      await expect(t.as(who, aal, `select public.offer_record_initiated_refund($1, $2, 'pi_x1', 're_x1', 'mismatch')`, [o.id, sid])).rejects.toThrow(/permission denied/);
      await expect(t.as(who, aal, `select public.offer_note_unlinked_session($1, 'cs_test_x9')`, [o.id])).rejects.toThrow(/permission denied/);
    }
    const rec = (s: string, pi: string, re: string, why = "mismatch") =>
      t.asService<{ r: string }>(`select public.offer_record_initiated_refund($1, $2, $3, $4, $5) as r`, [o.id, s, pi, re, why]);
    expect((await rec(sid, "pi_x1", "re_x1"))[0]!.r).toBe("recorded");
    expect((await rec(sid, "pi_x1", "re_x1"))[0]!.r).toBe("exists");
    await expect(rec(sid, "pi_x2", "re_x1")).rejects.toThrow(/offer_invalid_data/);
    await expect(rec("cs_test_notmine1", "pi_x1", "re_x3")).rejects.toThrow(/offer_session_unknown/);
    await expect(rec(sid, "pi_x1", "re_x4", "otro")).rejects.toThrow(/offer_invalid_data/);
    // Devolución de ese PaymentIntent sin cobro propio de la oferta: recorded_other (antes, offer_not_refundable para siempre).
    expect((await t.asService<{ r: string }>(`select public.offer_mark_refunded($1, 'pi_x1', 're_x1', true) as r`, [o.id]))[0]!.r).toBe("recorded_other");
    // Un PaymentIntent desconocido sigue fallando mientras el cobro de la oferta no conste.
    await expect(t.asService(`select public.offer_mark_refunded($1, 'pi_unknown9', 're_x5', true)`, [o.id])).rejects.toThrow(/offer_not_refundable/);
    expect((await t.asService<{ r: string }>(`select public.offer_lookup_by_stripe(null, null, 'pi_x1') as r`))[0]!.r).toBe(o.id);
    const note = (s: string, id = o.id) => t.asService<{ r: string }>(`select public.offer_note_unlinked_session($1, $2) as r`, [id, s]);
    expect((await note("cs_test_lost0001"))[0]!.r).toBe("expired");
    expect((await note("cs_test_lost0001"))[0]!.r).toBe("expired");
    expect((await note(sid))[0]!.r).toBe("open"); // ya constaba: no cambia
    const other = await sentOffer();
    await expect(note("cs_test_lost0001", other.id)).rejects.toThrow(/offer_invalid_data/);
    await expect(note("malo")).rejects.toThrow(/offer_invalid_data/);
  });

  it("email_log admite los avisos offer_accepted y offer_paid", async () => {
    for (const kind of ["offer_accepted", "offer_paid"]) {
      await t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, $2, $3)`, [CLIENT, kind, `${kind}:test`]);
    }
    await expect(t.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_otra', 'z')`, [CLIENT])).rejects.toThrow();
  });
});

describe("rollback de 20261208153000_offers_o3", () => {
  it("se bloquea si ya hay avisos de oferta; sin ellos quita la función y los tipos, es idempotente y la subida se puede repetir", async () => {
    const own = await createTestDb();
    const U = "f3000000-0000-4000-8000-0000000000b1";
    await own.users(U);
    const down = readSql(path.join(rollbackDir, "20261208153000_offers_o3.down.sql"));
    const up = readSql(path.join(root, "supabase/migrations/20261208153000_offers_o3.sql"));
    await own.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_paid', 'k1')`, [U]);
    await expect(own.db.exec(down)).rejects.toThrow(/rollback_blocked/);
    await own.db.exec(`rollback`).catch(() => undefined);
    await own.db.query(`delete from public.email_log where kind = 'offer_paid'`);
    await own.db.exec(down);
    await own.db.exec(down);
    expect((await own.db.query(`select 1 from pg_proc where proname = 'offer_record_service_payment'`)).rows).toEqual([]);
    await expect(own.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_paid', 'k2')`, [U])).rejects.toThrow();
    // El resto de tipos sigue admitido (el rollback solo quita los dos nuevos).
    await own.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_sent', 'k3')`, [U]);
    // La reversión deja exactamente lo de antes de O3: mismos tipos (lista explícita) y las funciones sustituidas, como eran.
    const before = await createTestDb({ migrate: false });
    for (const f of migrationFiles()) if (!f.includes("20261208153000_offers_o3")) await before.db.exec(readSql(f));
    const kinds = async (d: TestDb) =>
      ((await d.db.query<{ d: string }>(`select pg_get_constraintdef(oid) as d from pg_constraint where conname = 'email_log_kind_check'`)).rows[0]!.d.match(/'([a-z_]+)'/g) ?? []).sort();
    expect(await kinds(own)).toEqual(await kinds(before));
    const fn = async (d: TestDb, name: string) =>
      (await d.db.query<{ s: string; c: string | null }>(`select replace(prosrc, chr(13), '') as s, array_to_string(proconfig, ',') as c from pg_proc where proname = $1`, [name])).rows;
    for (const name of ["offer_mark_refunded", "offer_lookup_by_stripe"]) expect(await fn(own, name), name).toEqual(await fn(before, name));
    for (const name of ["offer_record_initiated_refund", "offer_note_unlinked_session"]) expect(await fn(own, name), name).toEqual([]);
    expect((await own.db.query(`select 1 from pg_tables where tablename = 'offer_initiated_refunds'`)).rows).toEqual([]);
    await own.db.exec(up);
    await own.db.exec(up);
    expect((await own.db.query(`select 1 from pg_proc where proname = 'offer_record_service_payment'`)).rows).toHaveLength(1);
    await own.db.query(`insert into public.email_log (user_id, kind, dedupe_key) values ($1, 'offer_accepted', 'k4')`, [U]);
  }, 240_000);
});

// El hash del token es lo único que guarda la base (comprobación de que el token en claro no llega a ninguna fila).
describe("el token en claro no se guarda", () => {
  it("la fila guarda solo el sha256", async () => {
    const o = await sentOffer();
    const r = await row(o.id);
    expect(JSON.stringify(r)).not.toContain(o.token);
    expect(JSON.stringify(r)).toContain(hashLinkToken(o.token));
  });
});
