/**
 * Dobles de Stripe para probar la facturación sin red ni claves: un cliente con las llamadas que usa el código (registradas con
 * vi.fn) y constructores de objetos con la forma mínima de Stripe (suscripción, sesión de Checkout, cargo, evento).
 * Sigue dos reglas de Stripe que ya causaron errores reales: la idempotencia (misma clave y mismos parámetros devuelven la primera
 * respuesta; misma clave y otros parámetros es un error) y que solo una sesión abierta se puede cerrar.
 */
import { vi } from "vitest";
import type Stripe from "stripe";

export const PRICE_MONTH = "price_ctrlmonth01";
export const PRICE_YEAR = "price_ctrlyear001";

export function priceObj(over: Record<string, unknown> = {}) {
  return {
    id: PRICE_MONTH,
    active: true,
    unit_amount: 2900,
    currency: "eur",
    tax_behavior: "exclusive",
    billing_scheme: "per_unit",
    transform_quantity: null,
    recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    metadata: { ecc_plan: "control" },
    ...over,
    // Quien cambia solo el periodo (recurring: { interval: "year", ... }) sigue teniendo un Price licenciado, como el real.
    ...(over.recurring ? { recurring: "usage_type" in (over.recurring as object) ? over.recurring : { usage_type: "licensed", ...(over.recurring as object) } } : {}),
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
  /** Reloj de la prueba: con él se valida `expires_at` como lo hace Stripe (entre 30 minutos y 24 horas desde ahora). */
  now?: () => Date;
  /** Vista previa de factura (cambio de periodo): sobrescribe el total y las líneas por defecto. */
  preview?: Record<string, unknown>;
  /** Error que lanza `subscriptions.update` / `invoices.createPreview` (p. ej. un pago rechazado). */
  failUpdate?: Error;
  failPreview?: Error;
  /** Funciones del portal que se sobrescriben en `billingPortal.configurations.retrieve` (p. ej. `{ subscription_cancel: { enabled: true } }`). */
  portalFeatures?: Record<string, unknown>;
}

/** Error que Stripe devuelve al reutilizar una clave de idempotencia con otros parámetros (HTTP 400, `idempotency_error`). */
export const idempotencyError = () =>
  Object.assign(new Error("Keys for idempotent requests can only be used with the same parameters they were first used with."), {
    type: "StripeIdempotencyError",
    code: "idempotency_error",
    statusCode: 400,
  });

/** Huella de unos parámetros con las claves ordenadas: dos llamadas con los mismos parámetros dan la misma. */
const fingerprint = (v: unknown): string =>
  JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/**
 * Regla de idempotencia de Stripe: misma clave y mismos parámetros devuelven la PRIMERA respuesta tal cual (aunque el objeto haya
 * cambiado después: una sesión que ya caducó vuelve como `open`); misma clave y otros parámetros es un error.
 */
function idempotent<R>(cache: Map<string, { params: string; response: R }>, key: string | undefined, params: unknown, run: () => R): R {
  if (!key) return run();
  const fp = fingerprint(params);
  const hit = cache.get(key);
  if (hit) {
    if (hit.params !== fp) throw idempotencyError();
    return structuredClone(hit.response);
  }
  const response = run();
  cache.set(key, { params: fp, response: structuredClone(response) });
  return response;
}

const invalidRequest = (message: string) => Object.assign(new Error(message), { type: "StripeInvalidRequestError", code: "parameter_invalid_integer", statusCode: 400 });

/**
 * Cliente de Stripe de mentira, con estado: las sesiones creadas se pueden listar, consultar y cerrar, y las suscripciones
 * sembradas se listan por cliente. Todo queda en `.mock` (vi.fn) para comprobarlo.
 */
export function fakeStripe(opts: FakeStripeOptions = {}) {
  const sessions: Record<string, Partial<Stripe.Checkout.Session>> = { ...(opts.sessions ?? {}) };
  const subscriptions = { ...(opts.subscriptions ?? {}) };
  const sessionKeys = new Map<string, { params: string; response: Stripe.Checkout.Session }>();
  const customerKeys = new Map<string, { params: string; response: { id: string } }>();
  const updateKeys = new Map<string, { params: string; response: Stripe.Subscription }>();
  let counter = 0;
  const customerOf = (s: { customer?: unknown }) => (typeof s.customer === "string" ? s.customer : (s.customer as { id?: string } | null | undefined)?.id);
  const stripe = {
    prices: { retrieve: vi.fn(async (id: string) => priceObj({ id, ...(opts.price ?? {}) })) },
    customers: { create: vi.fn(async (params: unknown, o?: { idempotencyKey?: string }) => idempotent(customerKeys, o?.idempotencyKey, params, () => ({ id: "cus_new" }))) },
    checkout: {
      sessions: {
        create: vi.fn(async (params: Record<string, unknown>, o?: { idempotencyKey?: string }) =>
          idempotent(sessionKeys, o?.idempotencyKey, params, () => {
            if (opts.now && typeof params.expires_at === "number") {
              const ahead = params.expires_at - opts.now().getTime() / 1000;
              if (ahead < 30 * 60 || ahead > 24 * 3600) throw invalidRequest("The `expires_at` timestamp must be between 30 minutes and 24 hours from now.");
            }
            const id = `cs_test_created${String(++counter).padStart(4, "0")}`;
            sessions[id] = {
              mode: params.mode as Stripe.Checkout.Session.Mode,
              status: "open",
              payment_status: "unpaid",
              customer: params.customer as string,
              client_reference_id: params.client_reference_id as string,
              metadata: (params.metadata ?? {}) as Record<string, string>,
              expires_at: params.expires_at as number,
              url: `https://checkout.stripe.com/c/pay/${id}`,
            };
            return sessionObj({ id, ...sessions[id] });
          }),
        ),
        retrieve: vi.fn(async (id: string) => {
          const s = sessions[id];
          if (!s) throw Object.assign(new Error("No such checkout.session"), { code: "resource_missing" });
          return sessionObj({ id, ...s });
        }),
        // Como Stripe: solo una sesión abierta se puede cerrar.
        expire: vi.fn(async (id: string) => {
          const s = sessions[id];
          if (!s) throw Object.assign(new Error("No such checkout.session"), { code: "resource_missing" });
          if (s.status !== "open") throw invalidRequest("Only Checkout Sessions with a status in open can be expired.");
          s.status = "expired";
          s.url = null;
          return sessionObj({ id, ...s });
        }),
        list: vi.fn(async (p?: { customer?: string; status?: string }) => ({
          data: Object.entries(sessions)
            .map(([id, s]) => sessionObj({ id, ...s }))
            .filter((s) => (!p?.customer || customerOf(s) === p.customer) && (!p?.status || s.status === p.status)),
        })),
      },
    },
    paymentIntents: { retrieve: vi.fn(async (id: string) => ({ id, metadata: {} as Record<string, string> })) },
    // Configuración del portal como la deja scripts/stripe-setup.mjs (sin baja, cambio de plan ni pausa); `opts.portalFeatures` la cambia.
    billingPortal: {
      sessions: { create: vi.fn(async (_p: unknown) => ({ url: "https://billing.stripe.com/p/session/test_1" })) },
      configurations: { retrieve: vi.fn(async (id: string) => ({ id, features: { subscription_cancel: { enabled: false }, subscription_update: { enabled: false }, subscription_pause: { enabled: false }, ...(opts.portalFeatures ?? {}) } })) },
    },
    subscriptions: {
      retrieve: vi.fn(async (id: string) => {
        const s = subscriptions[id];
        if (!s) throw Object.assign(new Error("No such subscription"), { code: "resource_missing", statusCode: 404 });
        return s;
      }),
      list: vi.fn(async (p?: { customer?: string; status?: string }) => ({
        data: Object.values(subscriptions).filter((s) => (!p?.customer || customerOf(s) === p.customer) && (!p?.status || p.status === "all" || s.status === p.status)),
      })),
      // Como Stripe: misma clave y mismos parámetros devuelven la PRIMERA respuesta sin volver a aplicar nada. Solo modela lo que usa
      // PLANUI: la baja al final del periodo (que también fija `cancel_at`, como la API), la reactivación y el cambio de Price.
      update: vi.fn(async (id: string, params: Record<string, unknown>, o?: { idempotencyKey?: string }) =>
        idempotent(updateKeys, o?.idempotencyKey, { id, params }, () => {
          const s = subscriptions[id] as unknown as Record<string, unknown> & { items: { data: Array<{ id?: string; current_period_end: number; price: unknown }> } };
          if (!s) throw Object.assign(new Error("No such subscription"), { code: "resource_missing", statusCode: 404 });
          if (opts.failUpdate) throw opts.failUpdate;
          if (typeof params.cancel_at_period_end === "boolean") {
            s.cancel_at_period_end = params.cancel_at_period_end;
            s.cancel_at = params.cancel_at_period_end ? s.items.data[0]!.current_period_end : null;
          }
          // Como Stripe: poner `cancel_at` (fecha) deja `cancel_at_period_end` en falso.
          if (typeof params.cancel_at === "number") {
            s.cancel_at = params.cancel_at;
            s.cancel_at_period_end = false;
          }
          // Metadatos: se fusionan con los que hay y un valor vacío borra la clave (también como Stripe).
          if (params.metadata) {
            const m: Record<string, string> = { ...((s.metadata as Record<string, string> | undefined) ?? {}) };
            for (const [k, v] of Object.entries(params.metadata as Record<string, string>)) {
              if (v === "") delete m[k];
              else m[k] = v;
            }
            s.metadata = m;
          }
          if (params.cancellation_details) s.cancellation_details = params.cancellation_details;
          const items = params.items as Array<{ price: string }> | undefined;
          if (items?.[0]) s.items.data[0]!.price = priceObj({ id: items[0].price, ...(opts.price ?? {}) });
          return s as unknown as Stripe.Subscription;
        }),
      ),
    },
    invoices: {
      createPreview: vi.fn(async (_p: Record<string, unknown>) => {
        if (opts.failPreview) throw opts.failPreview;
        return { total: 28_000, total_excluding_tax: 23_141, lines: { data: [{ description: "Unused time on Control", amount: -1_000 }, { description: "Remaining time on Control", amount: 24_141 }] }, ...(opts.preview ?? {}) };
      }),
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
