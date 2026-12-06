/**
 * Acciones de servidor del cobro (src/server/billing/actions.ts), derechos (entitlements.ts) y el módulo puro de límites
 * (src/content/plan-limits.ts). Sin red: la sesión, Stripe y la base de datos son dobles; redirect() lanza como en Next.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FEATURE_MIN_PLAN, FREE_ENTITLEMENTS, LIMIT_KEYS, limitReached, mergeLimits, OPEN_ENTITLEMENTS, parseEntitlements, parseLimits, PLAN_LIMITS, planAllows, planLimitMessage, resolveEntitlements,
} from "@/content/plan-limits";
import { BILLING_LIMITS } from "@/server/billing/rate-limits";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, PRICE_MONTH, PRICE_YEAR, subscriptionObj } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const SP = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({
  session: vi.fn(),
  deps: null as null | { stripe: unknown; db: unknown },
}));
vi.mock("@/content/feature-build", async (orig) => (await import("./helpers/all-built")).allBuiltFactory(orig as never));
vi.mock("@/server/session", () => ({ requireSessionUser: h.session }));
vi.mock("@/server/billing/deps", () => ({ billingDeps: () => h.deps }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
/** Ejecuta una acción y devuelve el destino de su redirect. */
async function dest(fn: () => Promise<void>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    const to = (e as { to?: string }).to;
    if (to) return to;
    throw e;
  }
  throw new Error("la acción no redirigió");
}

beforeEach(() => {
  vi.stubEnv("BILLING_ENABLED", "true");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_unit_tests_only_0000000000");
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_test");
  // El tope por usuario vive en memoria y el usuario es el mismo en todas las pruebas: cada una corre en su propia ventana de
  // 10 minutos (solo se simula Date; los temporizadores siguen siendo reales).
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(Date.UTC(2026, 11, 5) + ++clockStep * 11 * 60_000));
  h.session.mockReset();
  h.session.mockResolvedValue({ supabase: {}, user: { id: U, email: "a@example.test" }, amr: [], sessionId: null });
  const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
  h.deps = { stripe: fakeStripe().stripe, db };
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
let clockStep = 0;

const actions = () => import("@/server/billing/actions");

// Carga fría del módulo (Stripe, Supabase, zod) con toda la suite en paralelo: no debe contar en el tiempo de la primera prueba.
beforeAll(async () => {
  await actions();
}, 60_000);

describe("startCheckout", () => {
  it("exige sesión: sin ella (o sin el segundo factor) la política de sesión corta antes de llegar a Stripe", async () => {
    h.session.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { to: "/acceso/?next=%2Fapp%2Fplan%2F" }));
    const { startCheckout } = await actions();
    const stripeMock = (h.deps!.stripe as { checkout: { sessions: { create: ReturnType<typeof vi.fn> } } }).checkout.sessions.create;
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/acceso/?next=%2Fapp%2Fplan%2F");
    expect(h.session).toHaveBeenCalledWith("/app/plan/");
    expect(stripeMock).not.toHaveBeenCalled();
  });

  it("LEGAL-2: sin aceptación vigente de las condiciones la guarda de sesión corta antes de Stripe, y ninguna acción de cobro pide la excepción allowPendingTerms", async () => {
    const { startCheckout, openPortal, startServiceCheckout } = await actions();
    const stripeMock = (h.deps!.stripe as { checkout: { sessions: { create: ReturnType<typeof vi.fn> } } }).checkout.sessions.create;
    const toAccept = () => h.session.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { to: "/aceptar-condiciones/?next=%2Fapp%2Fplan%2F" }));
    toAccept();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    toAccept();
    expect(await dest(() => openPortal())).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    toAccept();
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP })))).toBe("/aceptar-condiciones/?next=%2Fapp%2Fplan%2F");
    expect(stripeMock).not.toHaveBeenCalled();
    // Cada llamada pide la sesión con el destino y nada más: la guarda por defecto (con aceptación) es la que se aplica.
    for (const call of h.session.mock.calls) expect(call).toHaveLength(1);
  });

  it("con cobro apagado (por defecto) no abre nada y devuelve a /planes/", async () => {
    vi.stubEnv("BILLING_ENABLED", "");
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/planes/");
  });

  it("sin Stripe configurado devuelve a /planes/", async () => {
    h.deps = null;
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/planes/");
  });

  it("abre el Checkout de Control con un periodo válido y redirige a la URL de Stripe", async () => {
    const f = fakeStripe({ price: { unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } } });
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]) };
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "year", locale: "es" })))).toBe("https://checkout.stripe.com/c/pay/cs_test_created0001");
    expect(f.mock.checkout.sessions.create.mock.calls[0][0]).toMatchObject({ line_items: [{ price: PRICE_YEAR, quantity: 1 }], locale: "es", client_reference_id: U });
  });

  it.each([["semanal"], [""], ["month; drop table"], ["empresa"]])("un periodo no válido (%j) no llega a Stripe", async (interval) => {
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval })))).toBe("/planes/");
    expect((h.deps!.stripe as ReturnType<typeof fakeStripe>["mock"]).checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("con una suscripción viva no abre un segundo Checkout (evita cobrar dos veces)", async () => {
    h.deps = { stripe: fakeStripe().stripe, db: new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1", stripe_subscription_id: "sub_1", status: "active" }]) };
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=subscribed");
  });

  it("si la fila local aún no sabe de la suscripción pero Stripe ya la tiene viva, tampoco abre otro Checkout (A1)", async () => {
    const f = fakeStripe({ subscriptions: { sub_1: subscriptionObj({ id: "sub_1", customer: "cus_1" }) } });
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1", status: "active" }]) };
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=subscribed");
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("si el Price de Stripe no coincide con el mostrado, no cobra y lo dice sin detalles", async () => {
    const f = fakeStripe({ price: { unit_amount: 1900 } }); // el precio anterior (19 €), ya no es el mostrado
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]) };
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=price");
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("sin Price configurado en el entorno: error 'unavailable'", async () => {
    vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", "");
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=unavailable");
  });
});

describe("openPortal", () => {
  it("abre el portal del cliente de la sesión", async () => {
    const { openPortal } = await actions();
    expect(await dest(() => openPortal(form({ locale: "en" })))).toBe("https://billing.stripe.com/p/session/test_1");
  });
  it("con el cobro abierto y sin STRIPE_PORTAL_CONFIGURATION no abre el portal por defecto del Dashboard (A8)", async () => {
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "");
    const { openPortal } = await actions();
    expect(await dest(() => openPortal(form({ locale: "en" })))).toBe("/app/plan/?error=unavailable");
  });
  it("sin cliente de Stripe vinculado vuelve al plan con error; con cobro apagado, a /planes/", async () => {
    h.deps = { stripe: fakeStripe().stripe, db: new FakeDb() };
    const { openPortal } = await actions();
    expect(await dest(() => openPortal())).toBe("/app/plan/?error=portal");
    vi.stubEnv("BILLING_ENABLED", "false");
    expect(await dest(() => openPortal())).toBe("/planes/");
  });
  it("exige sesión", async () => {
    h.session.mockRejectedValueOnce(Object.assign(new Error("NEXT_REDIRECT"), { to: "/acceso/" }));
    const { openPortal } = await actions();
    expect(await dest(() => openPortal())).toBe("/acceso/");
  });
});

describe("startServiceCheckout", () => {
  const payment = { id: SP, payer_id: U, entity_id: null, item_id: "oss-registration", quantity: 1, amount_cents: 15000, currency: "eur", status: "pending", stripe_checkout_session_id: null };
  it("abre el Checkout del cobro propio; el importe es el de la fila, no el del formulario", async () => {
    const f = fakeStripe();
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("service_payments", [payment]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]) };
    const { startServiceCheckout } = await actions();
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP, locale: "en", amount: "1", amount_cents: "1" })))).toBe("https://checkout.stripe.com/c/pay/cs_test_created0001");
    expect(f.mock.checkout.sessions.create.mock.calls[0][0]).toMatchObject({ line_items: [{ price_data: { unit_amount: 15000 } }] });
  });
  it("un identificador que no es uuid, uno ajeno o uno ya pagado no abren Stripe", async () => {
    const f = fakeStripe();
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("service_payments", [{ ...payment, payer_id: "99999999-9999-4999-8999-999999999999" }, { ...payment, id: "44444444-4444-4444-8444-444444444444", status: "paid" }]) };
    const { startServiceCheckout } = await actions();
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: "no-uuid" })))).toBe("/app/servicios/?error=invalid");
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP })))).toBe("/app/servicios/?error=not_found");
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: "44444444-4444-4444-8444-444444444444" })))).toBe("/app/servicios/?error=not_pending");
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });
  it("cobro apagado: error 'unavailable'", async () => {
    vi.stubEnv("BILLING_ENABLED", "");
    const { startServiceCheckout } = await actions();
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP })))).toBe("/app/servicios/?error=unavailable");
  });
});

const CHECKOUT_URL = /^https:\/\/checkout\.stripe\.com\//;

describe("tope por usuario y lecturas que fallan (S4, R6)", () => {
  const fresh = (n: number) => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
  const as = (id: string) => h.session.mockResolvedValue({ supabase: {}, user: { id, email: "a@example.test" }, amr: [], sessionId: null });

  it("startCheckout: pasado el tope por usuario deja de llamar a Stripe y vuelve al plan con error=rate; otro usuario no se ve afectado", async () => {
    const { startCheckout } = await actions();
    const user = fresh(1);
    as(user);
    const f = fakeStripe();
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: user, stripe_customer_id: "cus_1" }]) };
    for (let i = 0; i < BILLING_LIMITS.checkout; i++) expect(await dest(() => startCheckout(form({ interval: "month" })))).toMatch(CHECKOUT_URL);
    const calls = f.mock.checkout.sessions.create.mock.calls.length;
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=rate");
    expect(f.mock.checkout.sessions.create.mock.calls.length).toBe(calls);
    const other = fresh(2);
    as(other);
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: other, stripe_customer_id: "cus_2" }]) };
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toMatch(CHECKOUT_URL);
  });

  it("openPortal y startServiceCheckout tienen su propio tope por usuario", async () => {
    const { openPortal, startServiceCheckout } = await actions();
    const user = fresh(3);
    as(user);
    const f = fakeStripe();
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: user, stripe_customer_id: "cus_1" }]) };
    for (let i = 0; i < BILLING_LIMITS.portal; i++) expect(await dest(() => openPortal())).toBe("https://billing.stripe.com/p/session/test_1");
    expect(await dest(() => openPortal())).toBe("/app/plan/?error=rate");
    expect(f.mock.billingPortal.sessions.create).toHaveBeenCalledTimes(BILLING_LIMITS.portal);
    // El del portal agotado no gasta el de los servicios.
    for (let i = 0; i < BILLING_LIMITS.service; i++) expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP })))).toBe("/app/servicios/?error=not_found");
    expect(await dest(() => startServiceCheckout(form({ servicePaymentId: SP })))).toBe("/app/servicios/?error=rate");
  });

  it("si no se puede leer la suscripción no abre Checkout (error=1), en lugar de suponer que no hay", async () => {
    const user = fresh(4);
    as(user);
    const f = fakeStripe();
    const db = new FakeDb();
    db.failing.add("subscriptions");
    h.deps = { stripe: f.stripe, db };
    const { startCheckout } = await actions();
    expect(await dest(() => startCheckout(form({ interval: "month" })))).toBe("/app/plan/?error=1");
    expect(f.mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("un idioma manipulado cae al inglés sin dar un 500 (portal, Checkout y servicios)", async () => {
    const user = fresh(5);
    as(user);
    const f = fakeStripe();
    h.deps = { stripe: f.stripe, db: new FakeDb().seed("subscriptions", [{ user_id: user, stripe_customer_id: "cus_1" }]) };
    const { openPortal, startCheckout } = await actions();
    expect(await dest(() => openPortal(form({ locale: "xx\u0000" })))).toBe("https://billing.stripe.com/p/session/test_1");
    expect(f.mock.billingPortal.sessions.create.mock.calls[0][0]).toMatchObject({ locale: "en" });
    await dest(() => startCheckout(form({ interval: "month", locale: "<script>" })));
    expect(f.mock.checkout.sessions.create.mock.calls[0][0]).toMatchObject({ locale: "en" });
  });
});

describe("derechos (entitlements.ts)", () => {
  const client = (rpc: (n: string, a: unknown) => Promise<unknown>) => ({ rpc }) as unknown as SupabaseClient;
  it("con el cobro apagado todo está abierto y no se consulta nada", async () => {
    vi.stubEnv("BILLING_ENABLED", "");
    const rpc = vi.fn();
    const { loadMyEntitlements } = await import("@/server/billing/entitlements");
    expect(await loadMyEntitlements(client(rpc))).toEqual(OPEN_ENTITLEMENTS);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("con el cobro encendido lee la RPC; ante un error aplica Gratis (falla cerrado respecto a lo de pago)", async () => {
    const { loadMyEntitlements, loadEntityEntitlements } = await import("@/server/billing/entitlements");
    const ok = client(async () => ({ data: { plan: "control", source: "engagement", limits: { importsPerMonth: 30 }, enforced: true, scopes: ["oss-returns"] }, error: null }));
    expect(await loadMyEntitlements(ok)).toMatchObject({ plan: "control", source: "engagement", enforced: true, scopes: ["oss-returns"], limits: { ...PLAN_LIMITS.control, importsPerMonth: 30 } });
    const bad = client(async () => ({ data: null, error: { message: "permission denied", code: "42501" } }));
    expect(await loadEntityEntitlements(bad, "e1")).toEqual(FREE_ENTITLEMENTS);
  });
  it("parseEntitlements descarta lo inesperado: plan desconocido, límites con tipos erróneos, alcances con formato raro", () => {
    expect(parseEntitlements(null)).toEqual(FREE_ENTITLEMENTS);
    expect(parseEntitlements({ plan: "gestion" })).toEqual(FREE_ENTITLEMENTS);
    const e = parseEntitlements({ plan: "control", limits: { entities: "9", storageMb: -1, apiPrivate: "yes", seats: 9, bogus: 1 }, scopes: ["ok-scope", "BAD SCOPE", 3] });
    expect(e.limits).toEqual({ ...PLAN_LIMITS.control, seats: 9 });
    expect(e.scopes).toEqual(["ok-scope"]);
    expect(e.enforced).toBe(false);
  });
});

describe("límites y funciones por plan (plan-limits.ts)", () => {
  it("los límites de Gratis, Control y Empresa son los de las tarjetas del producto", () => {
    expect(PLAN_LIMITS.free).toEqual({ entities: 1, seats: 1, storageMb: 100, importsPerMonth: 0, apiPrivate: false });
    expect(PLAN_LIMITS.control).toEqual({ entities: 2, seats: 3, storageMb: 2048, importsPerMonth: 20, apiPrivate: false });
    expect(PLAN_LIMITS.empresa).toEqual({ entities: null, seats: null, storageMb: 10240, importsPerMonth: 200, apiPrivate: true });
    expect(Object.keys(PLAN_LIMITS.free).sort()).toEqual([...LIMIT_KEYS].sort());
  });
  it("planAllows: cada función desde su plan mínimo; con el cobro apagado, todo", () => {
    for (const [feature, min] of Object.entries(FEATURE_MIN_PLAN) as [keyof typeof FEATURE_MIN_PLAN, "free" | "control" | "empresa"][]) {
      expect(planAllows(min, feature)).toBe(true);
      expect(planAllows("free", feature, false)).toBe(true);
    }
    expect(planAllows("free", "ficha_exportable")).toBe(false);
    expect(planAllows("control", "ficha_exportable")).toBe(true);
  });
  it("limitReached: null no tiene tope; en el límite ya está alcanzado", () => {
    expect(limitReached(null, 1_000_000)).toBe(false);
    expect(limitReached(2, 1)).toBe(false);
    expect(limitReached(2, 2)).toBe(true);
    expect(limitReached(0, 0)).toBe(true);
  });
  it("parseLimits y mergeLimits: lo válido pasa, lo demás se descarta", () => {
    expect(parseLimits([])).toEqual({});
    expect(parseLimits({ entities: null, seats: 2.5, storageMb: null, importsPerMonth: 10_000_001, apiPrivate: true })).toEqual({ entities: null, apiPrivate: true });
    expect(mergeLimits(PLAN_LIMITS.control, { seats: null })).toEqual({ ...PLAN_LIMITS.control, seats: null });
    expect(mergeLimits(PLAN_LIMITS.control, null)).toEqual(PLAN_LIMITS.control);
  });
  it("resolveEntitlements: suscripción al corriente, excepción vigente y encargo con app; caducidad con reloj inyectado", () => {
    const base = { subscription: null, override: null, engagementActive: false };
    expect(resolveEntitlements(base)).toMatchObject({ plan: "free", source: "free" });
    expect(resolveEntitlements({ ...base, engagementActive: true })).toMatchObject({ plan: "control", source: "engagement" });
    const override = { plan_override: "empresa", expires_at: "2026-12-10T00:00:00Z" };
    expect(resolveEntitlements({ ...base, override, now: new Date("2026-12-04T00:00:00Z") })).toMatchObject({ plan: "empresa", source: "override" });
    expect(resolveEntitlements({ ...base, override, now: new Date("2026-12-10T00:00:00Z") })).toMatchObject({ plan: "free" });
    expect(resolveEntitlements({ ...base, subscription: { plan: "control", status: "past_due" } })).toMatchObject({ plan: "free" });
  });
  it("planLimitMessage: reconoce los cuatro límites y las funciones vigiladas por la base (D3) en español e inglés, y nada más", () => {
    for (const k of ["entities", "seats", "storageMb", "importsPerMonth", "epr", "productos", "avisos_correo", "csv_generico", "csv_marketplaces"]) {
      expect(planLimitMessage({ message: `plan_limit:${k}` }, "es")).toMatch(/plan/);
      expect(planLimitMessage({ message: `plan_limit:${k}` }, "en")).toMatch(/plan/);
    }
    expect(planLimitMessage({ message: "otra cosa" })).toBeNull();
    expect(planLimitMessage(null)).toBeNull();
  });
});
