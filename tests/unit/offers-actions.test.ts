/**
 * Acciones de /admin/ofertas/ con una sesión de administrador simulada (la guarda ya la recorre admin-guard.test.ts): lo que hacen
 * cuando el administrador SÍ pasa. Validación antes de la base, errores como clave cerrada (sin texto de la base), el enlace en claro solo
 * en el estado del formulario de envío, y el tope por administrador.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_OK, harness, type Harness } from "./helpers/admin-session";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });
vi.mock("server-only", () => ({}));

let h: Harness;
vi.mock("@/lib/supabase/server", () => ({ createSessionClient: () => h.createSessionClient(), createServiceClient: () => h.createServiceClient() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ origin: "https://ecc.test", host: "ecc.test" }), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/billing/stripe", () => ({ stripe: () => null }));
vi.mock("@/server/email/account-emails", () => ({
  liveDeliverDeps: () => ({
    store: { claim: async () => ({ id: "l1", outcome: "claimed", attempts: 1, createdAt: new Date() }), finish: async () => {} },
    isConfigured: () => false,
    send: async () => ({ status: "sent", id: "x" }),
    log: () => {},
  }),
}));

const actions = await import("@/app/admin/(panel)/ofertas/actions");
const { OFFER_LIMITS } = await import("@/server/offers/rate-limits");

const ID = "33333333-3333-4333-8333-333333333333";
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const digestOf = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
  return "ok";
};
const screen = () => ({ expect_send_count: "0", expect_updated_at: "2026-12-06T10:00:00.123456+00:00" });
const DETAIL = {
  id: ID, reference: "ECC-O-1", status: "sent", stored_status: "sent", recipient_email: "ana@acme.test", recipient_name: null, entity_id: null, title: "Oferta",
  items: [{ description: "Alta", quantity: 1, unit_amount_cents: 90_000 }], amount_cents: 90_000, currency: "eur", billing_interval: "one_off", grants_plan: null,
  plan_limits: {}, engagement_template: null, conditions: null, validity_days: 30, terms_version: "v1", content_sha256: "a".repeat(64), send_count: 1,
  sent_at: null, last_sent_at: null, expires_at: null, first_viewed_at: null, accepted_at: null, accepted_by_email: null, paid_at: null, declined_at: null,
  refunded_at: null, cancelled_at: null, cancelled_by: null, has_link: true, anonymised_at: null, stripe_checkout_session_id: null, stripe_subscription_id: null,
  stripe_payment_intent_id: null, stripe_refund_id: null, sessions: [], refunds: [], sub_cancel_at: null, sub_cancel_by: null, created_by: null,
  created_at: "2026-12-06T09:00:00+00:00", updated_at: "2026-12-06T10:00:00+00:00",
};
const okForm = { recipient_email: "ana@acme.test", title: "Oferta", billing_interval: "one_off", item_description: "Alta", item_quantity: "1", item_price: "900", validity_days: "30" };

beforeEach(() => {
  h = harness(ADMIN_OK);
});

describe("createOfferAction", () => {
  it("un formulario no válido devuelve la clave y lo escrito, sin tocar la base", async () => {
    const r = await actions.createOfferAction(null, form({ ...okForm, item_price: "abc" }));
    expect(r).toMatchObject({ error: "importe", values: { title: "Oferta", recipient_email: "ana@acme.test" } });
    expect(h.db.calls).toEqual([]);
  });

  it("con la puerta cerrada, una cuota recurrente no se crea", async () => {
    expect(await actions.createOfferAction(null, form({ ...okForm, billing_interval: "month" }))).toMatchObject({ error: "recurrente-bloqueado" });
    expect(h.db.calls).toEqual([]);
  });

  it("crea con importes en céntimos, identidad del administrador y abre la ficha con ?r=creada", async () => {
    h.db.on("admin_offer_create", () => ({ id: ID, reference: "ECC-O-2026-0001" }));
    const d = await digestOf(actions.createOfferAction(null, form(okForm)));
    expect(d).toContain(`/admin/ofertas/${ID}/?r=creada`);
    expect(h.db.calls[0]).toMatchObject({ rpc: "admin_offer_create", args: { p_admin: "00000000-0000-4000-8000-0000000000aa", p_admin_email: "admin@example.test" } });
    expect((h.db.calls[0]!.args.p_data as { items: unknown[] }).items).toEqual([{ description: "Alta", quantity: 1, unit_amount_cents: 90_000 }]);
  });

  it("un fallo de la base devuelve «error» sin su texto", async () => {
    h.db.on("admin_offer_create", () => {
      throw new Error("connection refused: password=hunter2");
    });
    const r = await actions.createOfferAction(null, form(okForm));
    expect(r).toMatchObject({ error: "error" });
    expect(JSON.stringify(r)).not.toContain("hunter2");
  });
});

describe("updateOfferAction", () => {
  it("un id inválido es 404 sin tocar la base; un borrador ya enviado dice «no-editable» y conserva lo escrito", async () => {
    expect(await digestOf(actions.updateOfferAction(null, form({ ...okForm, id: "no-uuid" })))).toContain("404");
    expect(h.db.calls).toEqual([]);
    h.db.on("admin_offer_update", () => {
      throw Object.assign(new Error("offer_not_editable"), { code: "P0001", hint: "" });
    });
    const r = await actions.updateOfferAction(null, form({ ...okForm, id: ID }));
    expect(r).toMatchObject({ values: { title: "Oferta" } });
    expect(r?.error).toMatch(/^(no-editable|error)$/);
  });
});

describe("sendOfferAction", () => {
  it("un id inválido es 404; un envío rechazado devuelve la clave cerrada del aviso", async () => {
    expect(await digestOf(actions.sendOfferAction(null, form({ id: "x", mode: "send" })))).toContain("404");
    h.db.on("admin_offer_detail", () => null);
    expect(await actions.sendOfferAction(null, form({ id: ID, mode: "send", lang: "es", ...screen() }))).toEqual({ ok: false, notice: "no-existe" });
  });

  it("L1 residuo y N2: sin el recuento y el updated_at que pintó la pantalla (o con valores que no son lo esperado) no se llega a la base", async () => {
    const calls = () => h.db.calls.filter((c) => c.rpc === "admin_offer_detail" || c.rpc === "admin_offer_send").length;
    const bad: Record<string, string>[] = [
      {}, // campos ocultos ausentes
      { expect_send_count: "1" }, // falta updated_at
      { expect_updated_at: "2026-12-06T10:00:00.123456+00:00" }, // falta el recuento
      { ...screen(), expect_send_count: "-1" },
      { ...screen(), expect_send_count: "1.5" },
      { ...screen(), expect_send_count: "1e3" },
      { ...screen(), expect_send_count: " 1" },
      { ...screen(), expect_send_count: "" },
      { ...screen(), expect_send_count: "99999999999999999999" },
      { ...screen(), expect_send_count: "10001" },
      { ...screen(), expect_updated_at: "ayer" },
      { ...screen(), expect_updated_at: "2026-12-06" },
      { ...screen(), expect_updated_at: "2026-12-06T10:00:00Z'; drop table offers;--" },
      { ...screen(), expect_updated_at: "x".repeat(5000) },
    ];
    for (const extra of bad) {
      expect(await actions.sendOfferAction(null, form({ id: ID, mode: "send", lang: "es", ...extra })), JSON.stringify(extra).slice(0, 80)).toEqual({ ok: false, notice: "error-estado" });
    }
    expect(calls()).toBe(0);
    // un valor válido llega a la base
    h.db.on("admin_offer_detail", () => null);
    expect(await actions.sendOfferAction(null, form({ id: ID, mode: "send", lang: "es", expect_send_count: "0", expect_updated_at: "2026-12-06T10:00:00.123456+00:00" }))).toEqual({ ok: false, notice: "no-existe" });
    expect(calls()).toBe(1);
  });

  it("a la base va lo que PINTÓ la pantalla (no una relectura de la ficha): p_expect_send_count y p_expect_updated_at salen del formulario", async () => {
    h.db.on("admin_offer_detail", () => ({ ...DETAIL, send_count: 5, updated_at: "2026-12-06T12:00:00.5+00:00" })); // la ficha actual ya va por el envío 5
    h.db.on("admin_offer_send", () => {
      throw new Error("offer_transition_invalid");
    });
    const r = await actions.sendOfferAction(null, form({ id: ID, mode: "resend", lang: "es", confirm_resend: "on", expect_send_count: "1", expect_updated_at: "2026-12-06T10:00:00.123456+00:00" }));
    expect(r).toEqual({ ok: false, notice: "error-estado" });
    const call = h.db.calls.find((c) => c.rpc === "admin_offer_send")!;
    expect(call.args.p_expect_send_count).toBe(1);
    expect(call.args.p_expect_updated_at).toBe("2026-12-06T10:00:00.123456+00:00");
  });
});

describe("confirmaciones del servidor (M4): sin la casilla no se toca la base ni Stripe", () => {
  it("rechazar y devolver exige confirm_refund; cancelar la cuota exige confirm_sub_cancel", async () => {
    expect(await digestOf(actions.declineOfferAction(form({ id: ID, reason: "x" })))).toContain("r=confirmar-devolucion");
    expect(await digestOf(actions.cancelOfferSubscriptionAction(form({ id: ID })))).toContain("r=confirmar-baja");
    expect(h.db.calls).toEqual([]);
  });
});

describe("error de partida (M3)", () => {
  it("el estado lleva la fila (desde 0) del error para marcarla en el formulario", async () => {
    const f = form(okForm);
    f.append("item_description", "Otra");
    f.append("item_quantity", "1");
    f.append("item_price", "no");
    expect(await actions.createOfferAction(null, f)).toMatchObject({ error: "importe", row: 1 });
  });
});

describe("tope por administrador", () => {
  it("al agotar el cupo de anonimizar, la acción redirige a «limite-uso» sin llegar a la base", async () => {
    const results: string[] = [];
    for (let i = 0; i < OFFER_LIMITS.erase + 2; i++) results.push(await digestOf(actions.anonymiseOfferAction(form({ id: ID }))));
    expect(results.at(-1)).toContain("r=limite-uso");
    const callsAtLimit = h.db.calls.length;
    await digestOf(actions.anonymiseOfferAction(form({ id: ID })));
    expect(h.db.calls.length).toBe(callsAtLimit);
  });
});
