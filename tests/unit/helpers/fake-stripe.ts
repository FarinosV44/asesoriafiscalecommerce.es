/**
 * Dobles de Stripe para probar la facturación sin red ni claves: un cliente con las llamadas que usa el código (registradas con
 * vi.fn) y constructores de objetos con la forma mínima de Stripe (suscripción, sesión de Checkout, cargo, evento).
 */
import { vi } from "vitest";
import type Stripe from "stripe";

export const PRICE_MONTH = "price_ctrlmonth01";
export const PRICE_YEAR = "price_ctrlyear001";

export function priceObj(over: Record<string, unknown> = {}) {
  return {
    id: PRICE_MONTH,
    active: true,
    unit_amount: 1900,
    currency: "eur",
    tax_behavior: "exclusive",
    recurring: { interval: "month", interval_count: 1 },
    metadata: { ecc_plan: "control" },
    ...over,
  };
}

export function subscriptionObj(over: Record<string, unknown> = {}, price: Record<string, unknown> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ current_period_end: 1_800_000_000, price: priceObj(price) }] },
    ...over,
  } as unknown as Stripe.Subscription;
}

export function sessionObj(over: Record<string, unknown> = {}): Stripe.Checkout.Session {
  return {
    id: "cs_test_aaaaaaaaaaaa",
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    currency: "eur",
    amount_subtotal: 15000,
    amount_total: 18150,
    total_details: { amount_tax: 3150 },
    client_reference_id: "u-1",
    customer: "cus_1",
    payment_intent: "pi_1",
    subscription: null,
    metadata: {},
    url: "https://checkout.stripe.com/c/pay/cs_test_aaaaaaaaaaaa",
    ...over,
  } as unknown as Stripe.Checkout.Session;
}

export function eventObj(type: string, object: unknown, over: Record<string, unknown> = {}): Stripe.Event {
  return { id: `evt_${type.replace(/\W/g, "_")}_1`, type, created: 1_800_000_000, data: { object }, ...over } as unknown as Stripe.Event;
}

export interface FakeStripeOptions {
  price?: Record<string, unknown>;
  sessions?: Record<string, Partial<Stripe.Checkout.Session>>;
  subscriptions?: Record<string, Stripe.Subscription>;
}

/** Cliente de Stripe de mentira. Todo queda en `.calls` para comprobarlo. */
export function fakeStripe(opts: FakeStripeOptions = {}) {
  const sessions = { ...(opts.sessions ?? {}) };
  const subscriptions = { ...(opts.subscriptions ?? {}) };
  const stripe = {
    prices: { retrieve: vi.fn(async (id: string) => priceObj({ id, ...(opts.price ?? {}) })) },
    customers: { create: vi.fn(async () => ({ id: "cus_new" })) },
    checkout: {
      sessions: {
        create: vi.fn(async (_p: unknown) => sessionObj({ id: "cs_test_created0001", mode: "payment", status: "open", url: "https://checkout.stripe.com/c/pay/cs_test_created0001" })),
        retrieve: vi.fn(async (id: string) => {
          const s = sessions[id];
          if (!s) throw Object.assign(new Error("No such checkout.session"), { code: "resource_missing" });
          return sessionObj({ id, ...s });
        }),
        expire: vi.fn(async (_id: string) => ({})),
        list: vi.fn(async (_p: unknown) => ({ data: [] as Stripe.Checkout.Session[] })),
      },
    },
    billingPortal: { sessions: { create: vi.fn(async (_p: unknown) => ({ url: "https://billing.stripe.com/p/session/test_1" })) } },
    subscriptions: {
      retrieve: vi.fn(async (id: string) => {
        const s = subscriptions[id];
        if (!s) throw Object.assign(new Error("No such subscription"), { code: "resource_missing", statusCode: 404 });
        return s;
      }),
      list: vi.fn(async (_p: unknown) => ({ data: [] as Stripe.Subscription[] })),
    },
    events: { retrieve: vi.fn(async (id: string) => { throw Object.assign(new Error(`No such event ${id}`), { code: "resource_missing" }); }) },
  };
  return { stripe: stripe as unknown as Stripe, mock: stripe, sessions, subscriptions };
}

/** Argumentos con los que se llamó a un método (primer argumento de la última llamada). */
export const lastArg = <T = Record<string, unknown>>(fn: { mock: { calls: unknown[][] } }): T => {
  const c = fn.mock.calls.at(-1);
  if (!c) throw new Error("sin llamadas");
  return c[0] as T;
};
