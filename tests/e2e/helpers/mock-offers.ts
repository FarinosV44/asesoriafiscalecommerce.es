import type { MockExtra } from "./mock-supabase";

/**
 * Funciones `admin_offer_*` y `admin_audit_log` simuladas en memoria para los E2E de /admin/ofertas/ (OFFERS O2). Respetan la forma de
 * lo que devuelve la base real (los esquemas zod de src/server/offers/detail.ts y service.ts las validan al leer), con datos pensados
 * para romper la maqueta: correos y títulos largos, todos los estados, un pago en curso con más de 7 días y una cuota recurrente.
 */
const ID = (n: number) => `e3000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const T = (days: number) => new Date(Date.parse("2026-12-06T09:00:00Z") + days * 86_400_000).toISOString();

interface Offer {
  id: string;
  reference: string;
  status: string;
  recipient_email: string;
  recipient_name: string | null;
  title: string;
  items: { description: string; quantity: number; unit_amount_cents: number }[];
  billing_interval: string;
  grants_plan: string | null;
  plan_limits: Record<string, unknown>;
  engagement_template: string | null;
  conditions: string | null;
  validity_days: number;
  send_count: number;
  sent_at: string | null;
  expires_at: string | null;
  sessions: { session_id: string; state: string }[];
  stripe_subscription_id: string | null;
  stripe_payment_intent_id: string | null;
  sub_cancel_at: string | null;
  accepted_at: string | null;
  paid_at: string | null;
  cancelled_at: string | null;
  declined_at: string | null;
  anonymised_at: string | null;
  created_at: string;
  settling_overdue: boolean;
}

const base = (n: number, over: Partial<Offer>): Offer => ({
  id: ID(n),
  reference: `ECC-O-2026-${String(n).padStart(4, "0")}`,
  status: "draft",
  recipient_email: `cliente${n}@empresa-con-un-dominio-largo.example.test`,
  recipient_name: "Ana García",
  title: "Representación fiscal en España y alta en el registro de IVA",
  items: [{ description: "Alta y representación fiscal anual", quantity: 1, unit_amount_cents: 90_000 }],
  billing_interval: "one_off",
  grants_plan: null,
  plan_limits: {},
  engagement_template: null,
  conditions: "Las condiciones del encargo se firman al aceptarlo.",
  validity_days: 30,
  send_count: 0,
  sent_at: null,
  expires_at: null,
  sessions: [],
  stripe_subscription_id: null,
  stripe_payment_intent_id: null,
  sub_cancel_at: null,
  accepted_at: null,
  paid_at: null,
  cancelled_at: null,
  declined_at: null,
  anonymised_at: null,
  created_at: T(-n),
  settling_overdue: false,
  ...over,
});

export function seedOffers(): Offer[] {
  return [
    base(1, { status: "draft", created_at: T(-1), items: [{ description: "Alta", quantity: 2, unit_amount_cents: 123_450 }, { description: "Gestión trimestral del IVA de no establecidos, con presentación del modelo 303 y del resumen de operaciones", quantity: 4, unit_amount_cents: 25_000 }], grants_plan: "empresa", plan_limits: { seats: 5, entities: null } }),
    base(2, { status: "sent", created_at: T(-5), send_count: 1, sent_at: T(-2), expires_at: T(28), title: "Propuesta", recipient_name: null }),
    base(3, { status: "accepted", created_at: T(-20), accepted_at: T(-10), send_count: 1, sent_at: T(-12), expires_at: T(18), sessions: [{ session_id: "cs_test_a1B2c3D4e5F6g7H8", state: "completed" }], settling_overdue: true }),
    base(4, { status: "paid", created_at: T(-30), accepted_at: T(-17), send_count: 1, sent_at: T(-20), expires_at: T(10), paid_at: T(-15), stripe_payment_intent_id: "pi_3Pabcdefghij0123456789" }),
    base(5, { status: "paid", created_at: T(-30), accepted_at: T(-17), billing_interval: "month", send_count: 1, sent_at: T(-20), expires_at: T(10), paid_at: T(-15), stripe_payment_intent_id: "pi_3Pabcdefghij0123456780", stripe_subscription_id: "sub_1Pabcdefghij0123456789", items: [{ description: "Cuota mensual de representación", quantity: 1, unit_amount_cents: 29_900 }] }),
    base(6, { status: "declined", created_at: T(-45), accepted_at: T(-24), declined_at: T(-3), stripe_payment_intent_id: "pi_3Pabcdefghij0123456711", send_count: 1, sent_at: T(-30), paid_at: T(-20) }),
    base(7, { status: "cancelled", created_at: T(-12), cancelled_at: T(-4), send_count: 1, sent_at: T(-9) }),
    base(8, { status: "expired", created_at: T(-70), send_count: 1, sent_at: T(-60), expires_at: T(-30) }),
  ];
}

export interface TrailRow { id: number; at: string; admin_email: string | null; action: string; meta: Record<string, unknown> | null; target_id: string }

const total = (o: Offer) => o.items.reduce((s, i) => s + i.quantity * i.unit_amount_cents, 0);

function detail(o: Offer) {
  const sent = o.status !== "draft";
  return {
    id: o.id, reference: o.reference, status: o.status, stored_status: o.status, recipient_email: o.recipient_email, recipient_name: o.recipient_name,
    entity_id: null, title: o.title, items: o.items, amount_cents: total(o), currency: "eur", billing_interval: o.billing_interval, grants_plan: o.grants_plan,
    plan_limits: o.plan_limits, engagement_template: o.engagement_template, conditions: o.conditions, validity_days: o.validity_days,
    terms_version: sent ? "2026-12-05" : null, content_sha256: sent ? "a3f1c2d4e5b6978899aabbccddeeff00112233445566778899aabbccddeeff00" : null,
    send_count: o.send_count, sent_at: o.sent_at, last_sent_at: o.sent_at, expires_at: o.expires_at, first_viewed_at: null,
    accepted_at: o.accepted_at, accepted_by_email: o.accepted_at ? o.recipient_email : null,
    paid_at: o.paid_at, declined_at: o.declined_at, refunded_at: null, cancelled_at: o.cancelled_at, cancelled_by: o.cancelled_at ? ID(900) : null, has_link: sent,
    anonymised_at: o.anonymised_at, stripe_checkout_session_id: o.sessions[0]?.session_id ?? null, stripe_subscription_id: o.stripe_subscription_id,
    stripe_payment_intent_id: o.stripe_payment_intent_id, stripe_refund_id: null, sessions: o.sessions, refunds: [], sub_cancel_at: o.sub_cancel_at, sub_cancel_by: o.sub_cancel_at ? ID(900) : null,
    created_by: ID(900), created_at: o.created_at, updated_at: o.created_at,
  };
}

function listRow(o: Offer) {
  return {
    id: o.id, reference: o.reference, recipient_email: o.recipient_email, recipient_name: o.recipient_name, title: o.title, amount_cents: total(o),
    billing_interval: o.billing_interval, grants_plan: o.grants_plan, status: o.status, effective_status: o.status, created_at: o.created_at,
    sent_at: o.sent_at, expires_at: o.expires_at, settling_overdue: o.settling_overdue,
  };
}

/** Estado en memoria + el gancho para startMockSupabase. `calls` guarda cada función llamada (para comprobar el orden desde el spec). */
export function offersMock() {
  const offers = seedOffers();
  const trail: TrailRow[] = [];
  const calls: { fn: string; body: Record<string, unknown> }[] = [];
  let seq = 10;
  const audit = (action: string, target: string, meta: Record<string, unknown> = {}) => trail.push({ id: trail.length + 1, at: new Date().toISOString(), admin_email: "admin@example.test", action, meta, target_id: target });
  const find = (id: unknown) => offers.find((o) => o.id === id);

  const extra: MockExtra = (req, url, body, send) => {
    if (url.pathname === "/rest/v1/admin_audit_log") {
      if (req.method === "POST") return send(201, null), true;
      const id = (url.searchParams.get("target_id") ?? "").replace(/^eq\./, "");
      return send(200, trail.filter((t) => t.target_id === id && t.action !== "offer.detail").reverse()), true;
    }
    const m = /^\/rest\/v1\/rpc\/(admin_offer_[a-z_]+)$/.exec(url.pathname);
    if (!m || req.method !== "POST") return false;
    const fn = m[1]!;
    const b = (body ?? {}) as Record<string, unknown>;
    calls.push({ fn, body: b });
    const fail = (message: string) => send(400, { code: "P0001", message, details: null, hint: null });
    switch (fn) {
      case "admin_offer_list": {
        const status = b.p_status as string | null;
        const q = ((b.p_search as string | null) ?? "").toLowerCase();
        const rows = offers.filter((o) => (!status || o.status === status) && (!q || `${o.recipient_email} ${o.reference} ${o.title}`.toLowerCase().includes(q)));
        return send(200, rows.map(listRow)), true;
      }
      case "admin_offer_detail": {
        const o = find(b.p_id);
        return send(200, o ? detail(o) : null), true;
      }
      case "admin_offer_create": {
        const d = b.p_data as Partial<Offer> & { items: Offer["items"] };
        const n = ++seq;
        const o = base(n, { id: ID(n), created_at: new Date().toISOString(), title: d.title ?? "", recipient_email: d.recipient_email ?? "", recipient_name: d.recipient_name ?? null, items: d.items, billing_interval: d.billing_interval ?? "one_off", grants_plan: d.grants_plan ?? null, plan_limits: d.plan_limits ?? {}, conditions: d.conditions ?? null, validity_days: d.validity_days ?? 30 });
        offers.unshift(o);
        audit("offer.create", o.id, { reference: o.reference });
        return send(200, { id: o.id, reference: o.reference }), true;
      }
      case "admin_offer_update": {
        const o = find(b.p_id);
        if (!o) return fail("offer_not_found"), true;
        if (o.status !== "draft") return fail("offer_not_editable"), true;
        Object.assign(o, b.p_data as object);
        audit("offer.update", o.id, { fields: Object.keys(b.p_data as object) });
        return send(200, null), true;
      }
      case "admin_offer_send": {
        const o = find(b.p_id);
        if (!o) return fail("offer_not_found"), true;
        // Como la base real: el recuento esperado se comprueba antes de tocar nada (L1 de la auditoría).
        if (typeof b.p_expect_send_count === "number" && b.p_expect_send_count !== o.send_count) return fail("offer_transition_invalid"), true;
        const first = o.status === "draft";
        o.status = o.status === "draft" ? "sent" : o.status;
        o.send_count += 1;
        o.sent_at = new Date().toISOString();
        o.expires_at = new Date(Date.now() + o.validity_days * 86_400_000).toISOString();
        audit(first ? "offer.send" : "offer.resend", o.id, { from: first ? "draft" : "sent", send_count: o.send_count });
        return send(200, { id: o.id, reference: o.reference, recipient_email: o.recipient_email, recipient_name: o.recipient_name, title: o.title, expires_at: o.expires_at, terms_version: "2026-12-05", content_sha256: "a".repeat(64), amount_cents: total(o), billing_interval: o.billing_interval, resend: !first }), true;
      }
      case "admin_offer_audit_stripe": {
        const o = find(b.p_id);
        if (!o) return fail("offer_not_found"), true;
        audit(String(b.p_action), o.id, { reference: o.reference, outcome: b.p_outcome, count: b.p_count });
        return send(200, null), true;
      }
      case "admin_offer_cancel": {
        const o = find(b.p_id);
        if (!o) return fail("offer_not_found"), true;
        const settling = o.sessions.some((s) => s.state === "completed");
        o.status = "cancelled";
        o.cancelled_at = new Date().toISOString();
        audit("offer.cancel", o.id, { from: "sent", settling_payment: settling });
        return send(200, { changed: true, open_session_ids: o.sessions.filter((s) => s.state === "open").map((s) => s.session_id), has_settling_payment: settling }), true;
      }
      default:
        return fail("offer_not_available"), true;
    }
  };
  return { extra, offers, trail, calls };
}
