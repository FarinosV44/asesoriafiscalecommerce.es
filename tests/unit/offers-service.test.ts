/**
 * Capa de servicio de ofertas (src/server/offers/service.ts) contra la base REAL de PGlite (todas las migraciones): validación en la
 * frontera, token en claro solo en la respuesta del envío (la base guarda su sha256), reloj de la base (sin hora del llamante),
 * traducción de errores a códigos específicos y auditoría de cada acción del personal. No llama a Stripe.
 */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { generateLinkToken, hashLinkToken } from "@/lib/security/link-token";
import { OfferError } from "@/server/offers/errors";
import {
  acceptOffer,
  anonymiseOffer,
  bindOfferPaymentIntent,
  cancelOffer,
  createOfferDraft,
  declineOffer,
  expireDueOffers,
  getOfferDetail,
  linkOfferCheckoutSession,
  listOffers,
  loadOfferForCheckout,
  isOfferSubscriptionCancelMarked,
  lookupOfferByStripe,
  markOfferSubscriptionCancel,
  lookupOfferByToken,
  markOfferPaid,
  markOfferRefunded,
  markOfferViewed,
  offerRecipientEmail,
  offerUrl,
  purgeDueOffers,
  recordOfferSession,
  sendOffer,
  updateOfferDraft,
  type OfferDb,
  type OfferDeps,
} from "@/server/offers/service";
import { isOpenOffer } from "@/server/offers/schema";
import { createTestDb, type TestDb } from "./helpers/pglite";

const ADMIN = "e0000000-0000-4000-8000-000000000001";
const SUPPORT = "e0000000-0000-4000-8000-000000000002";
const CLIENT = "e0000000-0000-4000-8000-000000000003";
const OTHER = "e0000000-0000-4000-8000-000000000004";
const actor = { id: ADMIN, email: "admin@ecc.test" };

let t: TestDb;

/** Adaptador: las RPC del servicio (argumentos con nombre) contra PGlite como service_role. */
const db: OfferDb = {
  async rpc(fn, args = {}) {
    const keys = Object.keys(args);
    const named = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
    const values = keys.map((k) => {
      const v = args[k];
      return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
    });
    try {
      const rows = await t.asService<Record<string, unknown>>(fn === "admin_offer_list" ? `select * from public.${fn}(${named})` : `select public.${fn}(${named}) as r`, values);
      return { data: fn === "admin_offer_list" ? rows : rows[0]?.r, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string; hint?: string };
      return { data: null, error: { message: err.message, code: err.code, hint: err.hint } };
    }
  },
};
const deps = (extra: Partial<OfferDeps> = {}): OfferDeps => ({ db, ...extra });
const input = (extra: object = {}) => ({ recipient_email: `${CLIENT}@example.test`, title: "Gestión recurrente", items: [{ description: "Cuota por país", quantity: 2, unit_amount_cents: 25_000 }], ...extra });
const code = async (p: Promise<unknown>) => (await p.then(() => null).catch((e) => e)) as OfferError | null;
const row = (id: string) => t.one<Record<string, unknown>>(`select * from public.offers where id = $1`, [id]);
/** Envejece la oferta (solo el propietario, sin disparadores). */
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
  await t.users(ADMIN, SUPPORT, CLIENT, OTHER);
  await t.db.query(`update auth.users set email_confirmed_at = now()`);
  await t.db.query(`insert into public.staff (user_id, role, display_name) values ($1, 'admin', 'Admin'), ($2, 'support', 'Soporte')`, [ADMIN, SUPPORT]);
  await t.db.query(`update public.profiles set privacy_accepted_at = now()`);
}, 60_000);

describe("validación en la frontera (antes de tocar la base)", () => {
  it("rechaza datos no válidos con OfferError('invalid') y sin llamar a la base", async () => {
    const spy = vi.spyOn(db, "rpc");
    for (const bad of [
      null,
      "texto",
      {},
      input({ recipient_email: "no-es-correo" }),
      input({ items: [] }),
      input({ items: [{ description: "x", quantity: 1.5, unit_amount_cents: 100 }] }),
      input({ items: [{ description: "x", quantity: 1, unit_amount_cents: 0 }] }),
      input({ items: [{ description: "x", quantity: 1, unit_amount_cents: 100_000_000 }] }), // por línea ≤ 99.999.999
      input({ items: Array.from({ length: 2 }, () => ({ description: "x", quantity: 100, unit_amount_cents: 99_999_999 })) }), // total > tope
      input({ billing_interval: "week" }),
      input({ validity_days: 91 }),
      input({ importe: 1 }), // clave desconocida
      input({ plan_limits: { seats: 3 }, grants_plan: null }),
      input({ plan_limits: { desconocido: 1 }, grants_plan: "empresa" }),
      input({ currency: "usd" }),
    ]) {
      const e = await code(createOfferDraft(deps(), actor, bad));
      expect(e, JSON.stringify(bad)).toBeInstanceOf(OfferError);
      expect(e!.code).toBe("invalid");
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("normaliza el correo (minúsculas ASCII; el signo Kelvin no se pliega) y deja pasar un alta completa", async () => {
    const r = await createOfferDraft(deps(), actor, input({ recipient_email: "  CLIENTE@Example.test ", billing_interval: "quarter", grants_plan: "empresa", plan_limits: { seats: 10, apiPrivate: true }, validity_days: 45, conditions: "Pago a 30 días" }));
    expect(r.reference).toMatch(/^ECC-O-\d{4}-\d{4}$/);
    expect(await row(r.id)).toMatchObject({ recipient_email: "cliente@example.test", billing_interval: "quarter", validity_days: 45, grants_plan: "empresa" });
    const kelvin = `${String.fromCharCode(0x212a)}ai@Acme.test`;
    const k = await createOfferDraft(deps(), actor, input({ recipient_email: kelvin }));
    expect((await row(k.id)).recipient_email).toBe(`${String.fromCharCode(0x212a)}ai@acme.test`);
  });

  it("sendOffer: un recuento o un updated_at esperados mal formados no llegan a la base", async () => {
    const id = "33333333-3333-4333-8333-333333333333";
    for (const expectSendCount of [-1, 1.5, Number.NaN, 10_001]) expect((await code(sendOffer(deps(), actor, id, { termsVersion: "v1", expectSendCount })))!.code, String(expectSendCount)).toBe("invalid");
    for (const expectUpdatedAt of ["", "ayer", "2026-12-06", "2026-12-06T10:00:00+00:00'; --", "x".repeat(60)]) expect((await code(sendOffer(deps(), actor, id, { termsVersion: "v1", expectUpdatedAt })))!.code, expectUpdatedAt).toBe("invalid");
  });

  it("ids y actor no válidos no llegan a la base", async () => {
    expect((await code(sendOffer(deps(), actor, "no-uuid", { termsVersion: "v1" })))!.code).toBe("invalid");
    expect((await code(createOfferDraft(deps(), { id: "x", email: "a@b.test" }, input())))!.code).toBe("forbidden");
    expect((await code(updateOfferDraft(deps(), actor, "no-uuid", { title: "x" })))!.code).toBe("invalid");
    expect((await code(updateOfferDraft(deps(), actor, "e9999999-0000-4000-8000-000000000000", {})))!.code).toBe("invalid"); // cambio vacío
    expect((await code(linkOfferCheckoutSession(deps(), "e9999999-0000-4000-8000-000000000000", CLIENT, "cs_test_a-b", null)))!.code).toBe("invalid");
    expect((await code(markOfferPaid(deps(), "e9999999-0000-4000-8000-000000000000", { paymentStatus: "paid", sessionId: "cs_test_1", amountSubtotalCents: 1.5, currency: "eur", payerId: CLIENT, paymentIntentId: "pi_1" })))!.code).toBe("invalid");
    expect((await code(markOfferRefunded(deps(), "e9999999-0000-4000-8000-000000000000", { paymentIntentId: "pi_1", refundId: "xx", full: true })))!.code).toBe("invalid");
  });

  it("un usuario sin rol de administrador recibe 'forbidden' desde la base (también en el listado y la ficha)", async () => {
    expect((await code(createOfferDraft(deps(), { id: SUPPORT, email: "s@ecc.test" }, input())))!.code).toBe("forbidden");
    expect((await code(createOfferDraft(deps(), { id: CLIENT, email: "c@ecc.test" }, input())))!.code).toBe("forbidden");
    expect((await code(listOffers(deps(), { id: SUPPORT, email: "s@ecc.test" })))!.code).toBe("forbidden");
    expect((await code(declineOffer(deps(), { id: SUPPORT, email: "s@ecc.test" }, "e9999999-0000-4000-8000-000000000000", null)))!.code).toBe("forbidden");
    expect((await code(anonymiseOffer(deps(), { id: CLIENT, email: "c@ecc.test" }, "e9999999-0000-4000-8000-000000000000")))!.code).toBe("forbidden");
  });
});

describe("ciclo completo por la capa de servicio", () => {
  it("borrador → envío (token en claro solo aquí) → ver (GET no marca) → vista (POST) → aceptar → sesión → cobro validado", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    await updateOfferDraft(deps(), actor, o.id, { title: "Gestión recurrente por país", validity_days: 10 });

    const fixed = generateLinkToken(() => Buffer.alloc(32, 9));
    const sent = await sendOffer(deps({ newToken: () => fixed }), actor, o.id, { termsVersion: "2026-12-06" });
    expect(sent).toMatchObject({ id: o.id, reference: o.reference, resend: false, termsVersion: "2026-12-06", recipientEmail: `${CLIENT}@example.test`, token: fixed.token });
    expect(sent.url).toBe(offerUrl(fixed.token));
    expect(sent.url).toMatch(/\/oferta\/[A-Za-z0-9_-]{43}\/$/);
    expect(new Date(sent.expiresAt).getTime() - Date.now()).toBeGreaterThan(10 * 86_400_000 - 120_000); // reloj de la base + 10 días
    expect(new Date(sent.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(10 * 86_400_000);
    // En la base: solo el sha256.
    const saved = await row(o.id);
    expect(saved.token_hash).toBe(createHash("sha256").update(fixed.token).digest("hex"));
    expect(JSON.stringify(saved)).not.toContain(fixed.token);

    const seen = await lookupOfferByToken(deps(), fixed.token);
    expect(seen).toMatchObject({ id: o.id, status: "sent", title: "Gestión recurrente por país", amount_cents: 50_000, recipient_email_masked: `${CLIENT[0]}***@example.test` });
    expect(JSON.stringify(seen)).not.toContain(`${CLIENT}@example.test`);
    expect(isOpenOffer(seen!)).toBe(true);
    expect(await offerRecipientEmail(deps(), fixed.token)).toBe(`${CLIENT}@example.test`);
    expect((await row(o.id)).status).toBe("sent"); // el GET no marca vista

    expect(await markOfferViewed(deps(), fixed.token)).toMatchObject({ status: "viewed" });
    expect(await markOfferViewed(deps(), fixed.token)).toMatchObject({ status: "viewed" });

    expect((await code(acceptOffer(deps(), fixed.token, OTHER)))!.code).toBe("email_mismatch");
    const accepted = await acceptOffer(deps(), fixed.token, CLIENT);
    expect(accepted).toMatchObject({ status: "accepted" });
    expect((await code(acceptOffer(deps(), fixed.token, OTHER)))!.code).toBe("not_available");

    const data = await loadOfferForCheckout(deps(), o.id, CLIENT);
    expect(data).toMatchObject({ id: o.id, status: "accepted", amount_cents: 50_000, billing_interval: "one_off", terms_version: "2026-12-06", has_completed_session: false });
    expect(await loadOfferForCheckout(deps(), o.id, OTHER)).toBeNull();

    expect(await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_svc1", null)).toBe(true);
    expect(await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_svc2", null)).toBe(false);
    expect((await code(linkOfferCheckoutSession(deps(), o.id, OTHER, "cs_test_svc3", "cs_test_svc1")))!.code).toBe("not_found");
    const paid = { paymentStatus: "paid", sessionId: "cs_test_svc1", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT, paymentIntentId: "pi_svc1" };
    expect((await code(markOfferPaid(deps(), o.id, { ...paid, amountSubtotalCents: 49_999 })))!.code).toBe("payment_mismatch");
    expect((await code(markOfferPaid(deps(), o.id, { ...paid, payerId: OTHER })))!.code).toBe("payment_mismatch");
    expect((await code(markOfferPaid(deps(), o.id, { ...paid, sessionId: "cs_test_otra" })))!.code).toBe("session_unknown");
    expect(await markOfferPaid(deps(), o.id, paid)).toBe("paid");
    expect(await markOfferPaid(deps(), o.id, paid)).toBe("already_paid");
    expect((await code(linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_svc4", "cs_test_svc1")))!.code).toBe("not_payable");
    expect((await code(cancelOffer(deps(), actor, o.id, "tarde")))!.code).toBe("not_cancellable");
    // Estado final: el enlace solo muestra referencia y estado.
    expect(await lookupOfferByToken(deps(), fixed.token)).toEqual({ reference: o.reference, status: "paid" });
    expect(await offerRecipientEmail(deps(), fixed.token)).toBeNull();
    // ECC rechaza el encargo y se devuelve el importe (D-045).
    expect(await declineOffer(deps(), actor, o.id, "Conflicto de intereses")).toBe(true);
    expect(await declineOffer(deps(), actor, o.id, "otra vez")).toBe(false);
    expect(await markOfferRefunded(deps(), o.id, { paymentIntentId: "pi_svc1", refundId: "re_svc1", full: true })).toBe("refunded");
    expect(await markOfferRefunded(deps(), o.id, { paymentIntentId: "pi_svc1", refundId: "re_svc1", full: true })).toBe("already_refunded");
    expect(await row(o.id)).toMatchObject({ status: "refunded", stripe_refund_id: "re_svc1" });
  });

  it("sesión completada: no se abre otra (session_completed) y una sesión antigua pagada se reconoce; el segundo cobro es duplicate", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await acceptOffer(deps(), s.token, CLIENT);
    await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_old1", null);
    await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_new1", "cs_test_old1");
    expect(await recordOfferSession(deps(), o.id, "cs_test_old1", "completed")).toBe("completed");
    expect((await code(linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_new2", "cs_test_new1")))!.code).toBe("session_completed");
    const base = { paymentStatus: "paid", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT };
    let n = 0; // cada cobro lleva su PaymentIntent
    expect(await markOfferPaid(deps(), o.id, { ...base, sessionId: "cs_test_old1", paymentIntentId: `pi_old${++n}` })).toBe("paid");
    expect(await markOfferPaid(deps(), o.id, { ...base, sessionId: "cs_test_new1", paymentIntentId: `pi_old${++n}` })).toBe("duplicate");
    expect((await code(recordOfferSession(deps(), o.id, "cs_test_zzz", "expired")))!.code).toBe("session_unknown");
  });

  it("cancelar devuelve la sesión abierta para caducarla en Stripe", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await acceptOffer(deps(), s.token, CLIENT);
    await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_cancel1", null);
    expect(await cancelOffer(deps(), actor, o.id, "error de importe")).toEqual({ changed: true, openSessionIds: ["cs_test_cancel1"], hasSettlingPayment: false });
    expect(await cancelOffer(deps(), actor, o.id, "otra vez")).toEqual({ changed: false, openSessionIds: ["cs_test_cancel1"], hasSettlingPayment: false });
    expect(await markOfferPaid(deps(), o.id, { paymentStatus: "paid", sessionId: "cs_test_cancel1", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT, paymentIntentId: "pi_cancel1" })).toBe("not_payable");
  });

  it("un token mal formado o desconocido: null/not_found, sin consultar la base con basura", async () => {
    const spy = vi.spyOn(db, "rpc");
    for (const bad of ["", "abc", "a".repeat(44), null, undefined, 42, `${"a".repeat(42)}=`]) {
      expect(await lookupOfferByToken(deps(), bad)).toBeNull();
      expect(await markOfferViewed(deps(), bad)).toBeNull();
      expect(await offerRecipientEmail(deps(), bad)).toBeNull();
      expect((await code(acceptOffer(deps(), bad, CLIENT)))!.code).toBe("not_found");
    }
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await lookupOfferByToken(deps(), generateLinkToken().token)).toBeNull();
    expect((await code(acceptOffer(deps(), generateLinkToken().token, CLIENT)))!.code).toBe("not_found");
  });

  it("reenviar rota el enlace: el antiguo deja de valer y el nuevo muestra la misma oferta", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    const first = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await age(o.id, 2);
    const second = await sendOffer(deps(), actor, o.id, { termsVersion: "v-otra" });
    expect(second.resend).toBe(true);
    expect(second.token).not.toBe(first.token);
    expect(second.termsVersion).toBe("v1");
    expect(second.contentSha256).toBe(first.contentSha256);
    expect(await lookupOfferByToken(deps(), first.token)).toBeNull();
    expect(await lookupOfferByToken(deps(), second.token)).toMatchObject({ id: o.id });
    expect(hashLinkToken(second.token)).toBe((await row(o.id)).token_hash);
  });

  it("tras enviar ya no se edita (not_editable) ni se reenvía una cancelada (not_sendable)", async () => {
    const o = await createOfferDraft(deps(), actor, input());
    await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    expect((await code(updateOfferDraft(deps(), actor, o.id, { title: "Otro" })))!.code).toBe("not_editable");
    expect(await cancelOffer(deps(), actor, o.id, "error de importe")).toEqual({ changed: true, openSessionIds: [], hasSettlingPayment: false });
    expect((await cancelOffer(deps(), actor, o.id, "otra vez")).changed).toBe(false);
    expect((await code(sendOffer(deps(), actor, o.id, { termsVersion: "v1" })))!.code).toBe("not_sendable");
    expect((await code(cancelOffer(deps(), actor, "e9999999-0000-4000-8000-000000000000", null)))!.code).toBe("not_found");
  });

  it("caducidad con el reloj de la base: la búsqueda la muestra vencida, no se reenvía y el barrido la marca", async () => {
    const o = await createOfferDraft(deps(), actor, input({ validity_days: 1 }));
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await age(o.id, 2);
    expect(await lookupOfferByToken(deps(), s.token)).toEqual({ reference: o.reference, status: "expired" });
    expect((await code(sendOffer(deps(), actor, o.id, { termsVersion: "v1" })))!.code).toBe("not_sendable");
    expect(await expireDueOffers(deps())).toBeGreaterThanOrEqual(1);
    expect((await row(o.id)).status).toBe("expired");
    expect((await code(acceptOffer(deps(), s.token, CLIENT)))!.code).toBe("not_available");
  });

  it("anonimización y purga: una cancelada se anonimiza al momento; una pagada reciente, no", async () => {
    const o = await createOfferDraft(deps(), actor, input({ recipient_name: "Ana Pérez" }));
    await cancelOffer(deps(), actor, o.id, "x");
    expect(await anonymiseOffer(deps(), actor, o.id)).toBe(true);
    expect(await anonymiseOffer(deps(), actor, o.id)).toBe(false);
    expect(await row(o.id)).toMatchObject({ recipient_email: `erased+${o.id}@invalid.invalid`, recipient_name: null });
    const p = await createOfferDraft(deps(), actor, input());
    const s = await sendOffer(deps(), actor, p.id, { termsVersion: "v1" });
    await acceptOffer(deps(), s.token, CLIENT);
    await linkOfferCheckoutSession(deps(), p.id, CLIENT, "cs_test_priv1", null);
    await markOfferPaid(deps(), p.id, { paymentStatus: "paid", sessionId: "cs_test_priv1", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT, paymentIntentId: "pi_priv1" });
    expect((await code(anonymiseOffer(deps(), actor, p.id)))!.code).toBe("not_erasable");
    expect(await purgeDueOffers(deps())).toBeGreaterThanOrEqual(0);
    expect((await row(p.id)).anonymised_at).toBeNull();
  });

  it("ronda 2: solo se marca pagada con payment_status paid; devoluciones por PaymentIntent; sesión failed; búsqueda por ids de Stripe", async () => {
    const o = await createOfferDraft(deps(), actor, input({ billing_interval: "month" }));
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await acceptOffer(deps(), s.token, CLIENT);
    await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_r2a", null);
    const spy = vi.spyOn(db, "rpc");
    const pay = { sessionId: "cs_test_r2a", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT, subscriptionId: "sub_r2a", paymentIntentId: "pi_r2first" };
    expect((await code(markOfferPaid(deps(), o.id, { ...pay, paymentStatus: "unpaid" })))!.code).toBe("payment_not_settled");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(await recordOfferSession(deps(), o.id, "cs_test_r2a", "completed")).toBe("completed");
    expect(await recordOfferSession(deps(), o.id, "cs_test_r2a", "failed")).toBe("failed"); // async_payment_failed
    expect(await loadOfferForCheckout(deps(), o.id, CLIENT)).toMatchObject({ has_completed_session: false });
    expect(await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_r2b", "cs_test_r2a")).toBe(true);
    expect(await markOfferPaid(deps(), o.id, { ...pay, sessionId: "cs_test_r2b", paymentStatus: "paid" })).toBe("paid");
    expect(await lookupOfferByStripe(deps(), { sessionId: "cs_test_r2a" })).toBe(o.id);
    expect(await lookupOfferByStripe(deps(), { subscriptionId: "sub_r2a" })).toBe(o.id);
    expect(await lookupOfferByStripe(deps(), { subscriptionId: "sub_otra" })).toBeNull();
    expect((await code(lookupOfferByStripe(deps(), { paymentIntentId: "no vale" })))!.code).toBe("invalid");
    // El PaymentIntent es obligatorio al marcar pagada (auditoría final de O1): sin él, o con otra forma, no se llama a la base.
    const spy2 = vi.spyOn(db, "rpc");
    expect((await code(markOfferPaid(deps(), o.id, { ...pay, paymentStatus: "paid", paymentIntentId: "" })))!.code).toBe("invalid");
    expect((await code(markOfferPaid(deps(), o.id, { ...pay, paymentStatus: "paid", paymentIntentId: undefined as unknown as string })))!.code).toBe("invalid");
    expect(spy2).not.toHaveBeenCalled();
    spy2.mockRestore();
    expect(await bindOfferPaymentIntent(deps(), o.id, "sub_r2a", "pi_r2other")).toBe(false); // ya consta el de la primera factura: no se reescribe
    expect(await lookupOfferByStripe(deps(), { paymentIntentId: "pi_r2first" })).toBe(o.id);
    expect(await markOfferRefunded(deps(), o.id, { paymentIntentId: "pi_r2dup", refundId: "re_r2dup", full: true })).toBe("recorded_other");
    expect(await markOfferRefunded(deps(), o.id, { paymentIntentId: "pi_r2first", refundId: "re_r2part", full: false })).toBe("partial");
    expect((await row(o.id)).status).toBe("paid");
    expect(await markOfferRefunded(deps(), o.id, { paymentIntentId: "pi_r2first", refundId: "re_r2full", full: true })).toBe("refunded");
    expect((await code(markOfferRefunded(deps(), o.id, { paymentIntentId: "no vale", refundId: "re_x1", full: true })))!.code).toBe("invalid");
  });

  it("ronda 3: aviso de pago en curso al cancelar y marca de baja de suscripción por el personal", async () => {
    const a = await createOfferDraft(deps(), actor, input());
    const sa = await sendOffer(deps(), actor, a.id, { termsVersion: "v1" });
    await acceptOffer(deps(), sa.token, CLIENT);
    await linkOfferCheckoutSession(deps(), a.id, CLIENT, "cs_test_r3a", null);
    await recordOfferSession(deps(), a.id, "cs_test_r3a", "completed");
    expect(await cancelOffer(deps(), actor, a.id, "x")).toEqual({ changed: true, openSessionIds: [], hasSettlingPayment: true });

    const o = await createOfferDraft(deps(), actor, input({ billing_interval: "month" }));
    const s = await sendOffer(deps(), actor, o.id, { termsVersion: "v1" });
    await acceptOffer(deps(), s.token, CLIENT);
    await linkOfferCheckoutSession(deps(), o.id, CLIENT, "cs_test_r3b", null);
    expect((await code(markOfferSubscriptionCancel(deps(), actor, o.id)))!.code).toBe("invalid"); // aún sin pagar
    await markOfferPaid(deps(), o.id, { paymentStatus: "paid", sessionId: "cs_test_r3b", amountSubtotalCents: 50_000, currency: "eur", payerId: CLIENT, subscriptionId: "sub_r3x", paymentIntentId: "pi_r3x" });
    expect(await isOfferSubscriptionCancelMarked(deps(), "sub_r3x")).toBe(false);
    expect(await markOfferSubscriptionCancel(deps(), actor, o.id)).toEqual({ changed: true, subscriptionId: "sub_r3x" });
    expect(await markOfferSubscriptionCancel(deps(), actor, o.id)).toEqual({ changed: false, subscriptionId: "sub_r3x" });
    expect(await isOfferSubscriptionCancelMarked(deps(), "sub_r3x")).toBe(true);
    expect((await code(isOfferSubscriptionCancelMarked(deps(), "no vale")))!.code).toBe("invalid");
  });

  it("un cursor de fecha mal escrito (22007) sale como 'invalid', no como fallo de infraestructura", async () => {
    const broken: OfferDb = { rpc: async () => ({ data: null, error: { message: 'invalid input syntax for type timestamp with time zone: "zzz"', code: "22007" } }) };
    expect((await code(listOffers({ db: broken }, actor, { afterCreated: "zzz" })))!.code).toBe("invalid");
  });

  it("la URL del enlace sale siempre del origen del sitio (no se acepta otro)", () => {
    const tok = generateLinkToken().token;
    expect(offerUrl(tok)).toMatch(/^https?:\/\/[^/]+\/oferta\/[A-Za-z0-9_-]{43}\/$/);
    expect(offerUrl.length).toBe(1);
  });
});

describe("listado, ficha y auditoría", () => {
  it("lista con filtros validados (como administrador) y la ficha audita la lectura; el listado también", async () => {
    const o = await createOfferDraft(deps(), actor, input({ title: "Oferta cebra única" }));
    const found = await listOffers(deps(), actor, { search: "cebra única", status: "draft" });
    expect(found.map((r) => r.id)).toEqual([o.id]);
    expect(found[0]).toMatchObject({ effective_status: "draft" });
    expect((await code(listOffers(deps(), actor, { status: "otro" as never })))!.code).toBe("invalid");
    expect((await code(listOffers(deps(), actor, { limit: 5000 })))!.code).toBe("invalid");
    const d = await getOfferDetail(deps(), actor, o.id);
    expect(d).toMatchObject({ id: o.id, stored_status: "draft", has_link: false, sessions: [] });
    expect(d).not.toHaveProperty("token_hash");
    expect(await getOfferDetail(deps(), actor, "e9999999-0000-4000-8000-000000000000")).toBeNull();
    const audits = (await t.db.query<{ action: string }>(`select action from public.admin_audit_log where target_id = $1 order by id`, [o.id])).rows.map((r) => r.action);
    expect(audits).toEqual(["offer.create", "offer.detail"]);
    const listed = (await t.db.query<{ meta: Record<string, unknown> }>(`select meta from public.admin_audit_log where action = 'offer.list' order by id desc limit 1`)).rows[0]!;
    expect(listed.meta).toMatchObject({ status: "draft", search_chars: 11 });
    expect(JSON.stringify(listed.meta)).not.toContain("cebra");
  });

  it("un fallo de infraestructura sale como 'unavailable' y no filtra el texto de Postgres ni valores", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken: OfferDb = { rpc: async () => ({ data: null, error: { message: 'connection to "db.internal" failed for ana@acme.test', code: "08006" } }) };
    const e = await code(createOfferDraft({ db: broken }, actor, input()));
    expect(e).toBeInstanceOf(OfferError);
    expect(e!.code).toBe("unavailable");
    expect(e!.message).toBe("offer_unavailable");
    expect(JSON.stringify(log.mock.calls)).not.toContain("acme.test");
    expect(JSON.stringify(log.mock.calls)).not.toContain("db.internal");
    log.mockRestore();
  });

  it("errores de la base con mensaje de la máquina de estados se traducen a códigos específicos (immutable, transition_invalid, rango)", async () => {
    const mk = (message: string, c = "P0001"): OfferDb => ({ rpc: async () => ({ data: null, error: { message, code: c } }) });
    const run = (message: string, c?: string) => code(createOfferDraft({ db: mk(message, c) }, actor, input()));
    expect((await run("offer_immutable"))!.code).toBe("immutable");
    expect((await run("offer_resend_must_rotate"))!.code).toBe("immutable");
    expect((await run("offer_transition_invalid"))!.code).toBe("transition_invalid");
    expect((await run("offer_session_completed"))!.code).toBe("session_completed");
    expect((await run("integer out of range", "22003"))!.code).toBe("invalid");
  });
});
