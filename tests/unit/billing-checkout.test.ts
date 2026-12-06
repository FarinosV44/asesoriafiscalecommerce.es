/**
 * Checkout de Control, portal y cobro de servicios de precio cerrado (src/server/billing/{checkout,service-checkout}.ts) con
 * dobles de Stripe y de la base de datos. Lo que se comprueba es lo que se ENVÍA a Stripe: IVA automático y NIF-IVA (D-065), el
 * importe que sale del código y no del cliente, y que las etiquetas llevan el prefijo ecc.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTROL_PRICE } from "@/content/plans";
import { site } from "@/content/site";
import { assertPriceMatches, BillingConfigError, controlSubmitText, createControlCheckout, createPortal, ensureCustomer, hasLiveSubscription, legalLinks, PriceMismatchError, shownCents } from "@/server/billing/checkout";
import { controlPriceId, effectivePlan, normalizeStatus, planOfPrice } from "@/server/billing/plans";
import { createServiceCheckout, ServicePaymentError } from "@/server/billing/service-checkout";
import { FakeDb } from "./helpers/fake-supabase";
import { fakeStripe, lastArg, PRICE_MONTH, PRICE_YEAR, priceObj } from "./helpers/fake-stripe";

const U = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const SP = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", PRICE_MONTH);
  vi.stubEnv("STRIPE_PRICE_CONTROL_YEARLY", PRICE_YEAR);
  vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("LEGAL-2: enlaces a las condiciones en el texto de Checkout", () => {
  it("cada idioma enlaza a su versión de condiciones y encargo, con URL absoluta, y el texto solo depende del idioma", () => {
    expect(legalLinks("es")).toEqual({ terms: `${site.url}/condiciones/`, dpa: `${site.url}/encargo-tratamiento/` });
    expect(legalLinks("en")).toEqual({ terms: `${site.url}/en/terms/`, dpa: `${site.url}/en/dpa/` });
    expect(controlSubmitText("es")).toContain(`[condiciones de uso y contratación](${site.url}/condiciones/)`);
    expect(controlSubmitText("en")).toContain(`[terms of use](${site.url}/en/terms/)`);
    // Determinista por idioma (el idioma ya va en la clave de idempotencia): misma entrada, mismo texto.
    expect(controlSubmitText("en")).toBe(controlSubmitText("en"));
    // Límite de Stripe para custom_text: 1200 caracteres.
    expect(controlSubmitText("es").length).toBeLessThan(1200);
  });

});

const dbOf = (db: FakeDb) => db as unknown as SupabaseClient;

describe("Checkout de Control", () => {
  it("suscripción con IVA automático (Stripe Tax), NIF-IVA y dirección obligatoria; importe y Price de Control", async () => {
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    const url = await createControlCheckout({ stripe, db: dbOf(db) }, { userId: U, email: "a@example.test", interval: "month", locale: "en" });
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const p = lastArg<Record<string, any>>(mock.checkout.sessions.create);
    expect(p.mode).toBe("subscription");
    expect(p.customer).toBe("cus_1");
    expect(p.client_reference_id).toBe(U);
    expect(p.line_items).toEqual([{ price: PRICE_MONTH, quantity: 1 }]);
    expect(p.automatic_tax).toEqual({ enabled: true });
    expect(p.tax_id_collection).toEqual({ enabled: true });
    expect(p.billing_address_collection).toBe("required");
    // Con Stripe Tax y un cliente existente, Stripe exige poder actualizar nombre y dirección.
    expect(p.customer_update).toEqual({ name: "auto", address: "auto" });
    // Sin tipo de IVA fijo: el IVA lo calcula Stripe Tax (D-065).
    expect(JSON.stringify(p)).not.toMatch(/tax_rates|txr_/);
    expect(p.locale).toBe("en");
    // ecc_price (A3): la sesión solo se reutiliza mientras el Price vigente sea este.
    expect(p.metadata).toEqual({ ecc_user_id: U, ecc_plan: "control", ecc_interval: "month", ecc_price: PRICE_MONTH });
    expect(p.subscription_data).toEqual({ metadata: { ecc_user_id: U, ecc_plan: "control", ecc_interval: "month" } });
    // PLANUI: la vuelta del Checkout es /app/suscripcion/ (página que solo lee; el plan lo cambia el webhook).
    expect(p.success_url).toContain("/app/suscripcion/?pago=ok");
    expect(p.cancel_url).toContain("/app/suscripcion/?pago=cancelado");
    expect(p.custom_text.submit.message).toContain("VAT");
    // LEGAL-2: enlaces a las condiciones y al encargo, absolutos y en el idioma del Checkout.
    expect(p.custom_text.submit.message).toContain(`](${site.url}/en/terms/)`);
    expect(p.custom_text.submit.message).toContain(`](${site.url}/en/dpa/)`);
    expect(p.custom_text.submit.message).not.toContain("/condiciones/");
    // El Price se pide por el id del entorno, no por nada que venga del cliente.
    expect(mock.prices.retrieve).toHaveBeenCalledWith(PRICE_MONTH, { expand: ["currency_options"] });
  });

  it("el periodo anual usa su Price y su importe", async () => {
    const { stripe, mock } = fakeStripe({ price: { unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } } });
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    await createControlCheckout({ stripe, db: dbOf(db) }, { userId: U, email: undefined, interval: "year", locale: "es" });
    expect(lastArg<any>(mock.checkout.sessions.create).line_items[0].price).toBe(PRICE_YEAR);
    expect(lastArg<any>(mock.checkout.sessions.create).locale).toBe("es");
    // LEGAL-2: el enlace a las condiciones va en el idioma del Checkout.
    expect(lastArg<any>(mock.checkout.sessions.create).custom_text.submit.message).toContain(`](${site.url}/condiciones/)`);
    expect(lastArg<any>(mock.checkout.sessions.create).custom_text.submit.message).not.toContain("/en/terms/");
  });

  it("los importes salen de src/content/plans.ts, en céntimos y sin IVA", () => {
    expect(shownCents("month")).toBe(CONTROL_PRICE.monthly * 100);
    expect(shownCents("year")).toBe(CONTROL_PRICE.yearly * 100);
    expect([shownCents("month"), shownCents("year")]).toEqual([2900, 29000]);
  });

  it.each([
    ["importe distinto (el anterior de 19 €)", { unit_amount: 1900 }],
    ["moneda distinta", { currency: "usd" }],
    ["Price inactivo", { active: false }],
    ["periodo distinto", { recurring: { interval: "year", interval_count: 1 } }],
    ["cada dos meses", { recurring: { interval: "month", interval_count: 2 } }],
    ["IVA incluido en el importe (tax_behavior inclusive)", { tax_behavior: "inclusive" }],
    ["sin tax_behavior", { tax_behavior: "unspecified" }],
    ["sin periodo (pago único)", { recurring: null }],
  ])("no se cobra si el Price de Stripe no es el mostrado: %s", async (_n, over) => {
    const { stripe, mock } = fakeStripe({ price: over });
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    await expect(createControlCheckout({ stripe, db: dbOf(db) }, { userId: U, email: "a@example.test", interval: "month", locale: "en" })).rejects.toBeInstanceOf(PriceMismatchError);
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
    expect(mock.customers.create).not.toHaveBeenCalled();
  });

  it("sin el id del Price en el entorno (o con uno malformado) no abre Checkout", async () => {
    vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", "");
    const { stripe, mock } = fakeStripe();
    await expect(createControlCheckout({ stripe, db: dbOf(new FakeDb()) }, { userId: U, email: "a@example.test", interval: "month", locale: "en" })).rejects.toBeInstanceOf(BillingConfigError);
    vi.stubEnv("STRIPE_PRICE_CONTROL_MONTHLY", "price_x'; drop");
    expect(controlPriceId("month")).toBeNull();
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("assertPriceMatches acepta exactamente el Price del script de configuración", () => {
    expect(() => assertPriceMatches(priceObj() as never, "month")).not.toThrow();
    expect(() => assertPriceMatches(priceObj({ unit_amount: 29000, recurring: { interval: "year", interval_count: 1 } }) as never, "year")).not.toThrow();
  });
});

describe("cliente de Stripe por cuenta", () => {
  it("crea el cliente una vez, con clave de idempotencia y metadatos ecc, y lo vincula antes de cobrar", async () => {
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb();
    const id = await ensureCustomer({ stripe, db: dbOf(db) }, U, "a@example.test", "en");
    expect(id).toBe("cus_new");
    const [params, opts] = mock.customers.create.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, string>];
    expect(params).toMatchObject({ email: "a@example.test", metadata: { ecc_user_id: U }, preferred_locales: ["en"] });
    expect(opts.idempotencyKey).toBe(`ecc-customer-${U}`);
    expect(db.table("subscriptions")).toEqual([expect.objectContaining({ user_id: U, stripe_customer_id: "cus_new" })]);
    // Segunda vez: el vinculado, sin llamar a Stripe.
    expect(await ensureCustomer({ stripe, db: dbOf(db) }, U, "a@example.test", "en")).toBe("cus_new");
    expect(mock.customers.create).toHaveBeenCalledTimes(1);
  });

  it("si no se puede vincular, no sigue", async () => {
    const { stripe } = fakeStripe();
    const db = new FakeDb();
    db.failing.add("subscriptions");
    await expect(ensureCustomer({ stripe, db: dbOf(db) }, U, "a@example.test", "en")).rejects.toThrow(/subscriptions lookup/);
  });

  it("hasLiveSubscription: solo con suscripción de Stripe en un estado vivo", async () => {
    const check = async (row: Record<string, unknown> | null) => hasLiveSubscription(dbOf(new FakeDb().seed("subscriptions", row ? [{ user_id: U, ...row }] : [])), U);
    expect(await check(null)).toBe(false);
    expect(await check({ stripe_customer_id: "cus_1" })).toBe(false);
    expect(await check({ stripe_subscription_id: "sub_1", status: "active" })).toBe(true);
    expect(await check({ stripe_subscription_id: "sub_1", status: "past_due" })).toBe(true);
    expect(await check({ stripe_subscription_id: "sub_1", status: "canceled" })).toBe(false);
  });
});

describe("portal del cliente", () => {
  it("abre el portal del cliente vinculado, con configuración opcional y vuelta a /app/suscripcion/", async () => {
    vi.stubEnv("STRIPE_PORTAL_CONFIGURATION", "bpc_123");
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    expect(await createPortal({ stripe, db: dbOf(db) }, U, "es")).toMatch(/^https:\/\/billing\.stripe\.com\//);
    expect(lastArg(mock.billingPortal.sessions.create)).toMatchObject({ customer: "cus_1", configuration: "bpc_123", locale: "es", return_url: expect.stringContaining("/app/suscripcion/?portal=1") });
  });

  it("sin cliente vinculado no hay portal, y nunca se abre el de otro usuario", async () => {
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb().seed("subscriptions", [{ user_id: OTHER, stripe_customer_id: "cus_other" }]);
    await expect(createPortal({ stripe, db: dbOf(db) }, U, "en")).rejects.toThrow();
    expect(mock.billingPortal.sessions.create).not.toHaveBeenCalled();
  });
});

describe("planes de Stripe", () => {
  it("el plan sale de metadata.ecc_plan; el id del entorno es el respaldo; lo demás no se reconoce", () => {
    expect(planOfPrice({ id: "price_x", metadata: { ecc_plan: "control" } })).toBe("control");
    expect(planOfPrice({ id: PRICE_YEAR, metadata: {} })).toBe("control");
    expect(planOfPrice({ id: "price_other", metadata: {} })).toBeNull();
    // Un Price de otra cuenta o de AFD (metadatos app_plan) no es un plan de ECC.
    expect(planOfPrice({ id: "price_afd", metadata: { app_plan: "pro" } })).toBeNull();
    expect(planOfPrice({ id: "price_x", metadata: { ecc_plan: "gestion" } })).toBeNull();
    expect(planOfPrice(null)).toBeNull();
  });

  it("los estados de Stripe se reducen a los de la base de datos y solo activo o en prueba dan acceso", () => {
    expect(["incomplete_expired", "paused", "weird", "active"].map(normalizeStatus)).toEqual(["canceled", "unpaid", "incomplete", "active"]);
    expect(effectivePlan("control", "active")).toBe("control");
    expect(effectivePlan("control", "trialing")).toBe("control");
    for (const s of ["past_due", "canceled", "unpaid", "incomplete"]) expect(effectivePlan("control", s)).toBe("free");
    expect(effectivePlan("gestion", "active")).toBe("free");
  });
});

describe("cobro de servicios de precio cerrado (D-045)", () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: SP, payer_id: U, entity_id: null, item_id: "oss-registration", quantity: 1, amount_cents: 15000, currency: "eur", status: "pending", stripe_checkout_session_id: null, ...over,
  });
  const input = { userId: U, email: "a@example.test", servicePaymentId: SP, locale: "en" as const };

  it("el importe sale de la fila del servidor, sin IVA, con IVA automático, NIF-IVA y metadatos para casar el webhook", async () => {
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb().seed("service_payments", [row()]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    const url = await createServiceCheckout({ stripe, db: dbOf(db) }, input);
    expect(url).toBe("https://checkout.stripe.com/c/pay/cs_test_created0001");
    const p = lastArg<Record<string, any>>(mock.checkout.sessions.create);
    expect(p.mode).toBe("payment");
    expect(p.customer).toBe("cus_1");
    expect(p.line_items).toEqual([{ quantity: 1, price_data: { currency: "eur", unit_amount: 15000, tax_behavior: "exclusive", product_data: { name: expect.stringContaining("oss-registration") } } }]);
    expect(p.automatic_tax).toEqual({ enabled: true });
    expect(p.tax_id_collection).toEqual({ enabled: true });
    expect(p.billing_address_collection).toBe("required");
    expect(p.metadata).toEqual({ ecc_user_id: U, ecc_service_payment_id: SP });
    expect(p.payment_intent_data.metadata).toEqual(p.metadata);
    expect(p.invoice_creation.enabled).toBe(true);
    expect(p.allow_promotion_codes).toBeUndefined();
    // D-045: pagar no activa el servicio, y se dice en el propio Checkout.
    expect(p.custom_text.submit.message).toMatch(/subject to us accepting the engagement/);
    expect(p.custom_text.submit.message).toMatch(/refund the full amount/);
    expect(p.custom_text.submit.message).toContain(`[terms of use](${site.url}/en/terms/)`);
    expect(p.success_url).toContain("/app/servicios/?pago=ok");
    expect(p.success_url).not.toContain("session_id");
    // La sesión queda guardada en la fila: solo así el webhook puede casar el cobro.
    expect(db.table("service_payments")[0].stripe_checkout_session_id).toBe("cs_test_created0001");
  });

  it("con cantidad, el importe de la fila es el total y se reparte en unidades", async () => {
    const { stripe, mock } = fakeStripe();
    const db = new FakeDb().seed("service_payments", [row({ quantity: 3, amount_cents: 54000 })]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    await createServiceCheckout({ stripe, db: dbOf(db) }, input);
    expect(lastArg<any>(mock.checkout.sessions.create).line_items[0]).toMatchObject({ quantity: 3, price_data: { unit_amount: 18000 } });
  });

  it.each([
    ["no existe", () => new FakeDb(), "not_found"],
    ["es de otra cuenta", () => new FakeDb().seed("service_payments", [row({ payer_id: OTHER })]), "not_found"],
    ["ya está pagada", () => new FakeDb().seed("service_payments", [row({ status: "paid" })]), "not_pending"],
    ["caducada", () => new FakeDb().seed("service_payments", [row({ status: "expired" })]), "not_pending"],
    ["importe no divisible por la cantidad", () => new FakeDb().seed("service_payments", [row({ quantity: 3, amount_cents: 10000 })]), "amount"],
    ["moneda que no es euro", () => new FakeDb().seed("service_payments", [row({ currency: "usd" })]), "amount"],
    ["importe cero", () => new FakeDb().seed("service_payments", [row({ amount_cents: 0 })]), "amount"],
    ["nace de una oferta personalizada (se paga solo con el Checkout de la oferta)", () => new FakeDb().seed("service_payments", [row({ offer_id: "d0000000-0000-4000-8000-0000000000f1" })]), "offer"],
  ])("no abre Checkout si la fila %s", async (_n, make, code) => {
    const { stripe, mock } = fakeStripe();
    await expect(createServiceCheckout({ stripe, db: dbOf(make()) }, input)).rejects.toMatchObject({ code });
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("un segundo clic reabre la sesión abierta en lugar de crear otra", async () => {
    const { stripe, mock } = fakeStripe({ sessions: { cs_test_open00000001: { status: "open", url: "https://checkout.stripe.com/c/pay/open1" } } });
    const db = new FakeDb().seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_open00000001" })]);
    expect(await createServiceCheckout({ stripe, db: dbOf(db) }, input)).toBe("https://checkout.stripe.com/c/pay/open1");
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("si la sesión anterior ya se completó pero el webhook no ha llegado, no se cobra dos veces", async () => {
    const { stripe, mock } = fakeStripe({ sessions: { cs_test_done00000001: { status: "complete" } } });
    const db = new FakeDb().seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_done00000001" })]);
    await expect(createServiceCheckout({ stripe, db: dbOf(db) }, input)).rejects.toBeInstanceOf(ServicePaymentError);
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("si la sesión anterior caducó o ya no existe, crea una nueva y la guarda", async () => {
    const { stripe, mock } = fakeStripe({ sessions: { cs_test_expired0001: { status: "expired", url: null } } });
    const db = new FakeDb().seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_expired0001" })]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    await createServiceCheckout({ stripe, db: dbOf(db) }, input);
    expect(mock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(db.table("service_payments")[0].stripe_checkout_session_id).toBe("cs_test_created0001");
    const gone = new FakeDb().seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_missing0001" })]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    await createServiceCheckout({ stripe, db: dbOf(gone) }, input);
    expect(mock.checkout.sessions.create).toHaveBeenCalledTimes(2);
  });

  it("ante un fallo de red al consultar la sesión anterior no crea otra (no se sabe si se pagó)", async () => {
    const { stripe, mock } = fakeStripe();
    mock.checkout.sessions.retrieve.mockRejectedValueOnce(Object.assign(new Error("network"), { code: "api_connection_error" }));
    const db = new FakeDb().seed("service_payments", [row({ stripe_checkout_session_id: "cs_test_open00000001" })]);
    await expect(createServiceCheckout({ stripe, db: dbOf(db) }, input)).rejects.toThrow(/network/);
    expect(mock.checkout.sessions.create).not.toHaveBeenCalled();
  });

  it("si no se puede guardar la sesión, se cierra y no se cobra", async () => {
    const { stripe, mock, sessions } = fakeStripe();
    const db = new FakeDb().seed("service_payments", [row()]).seed("subscriptions", [{ user_id: U, stripe_customer_id: "cus_1" }]);
    // La fila pasa a no pendiente justo antes de guardar la sesión (carrera con otro proceso).
    mock.checkout.sessions.create.mockImplementationOnce(async () => {
      db.table("service_payments")[0].status = "expired";
      sessions.cs_test_created0002 = { mode: "payment", status: "open", url: "https://checkout.stripe.com/x" };
      return { id: "cs_test_created0002", url: "https://checkout.stripe.com/x" } as never;
    });
    // Ya no está pendiente: la sesión recién creada se cierra y el error es el de «no pendiente», no uno genérico.
    await expect(createServiceCheckout({ stripe, db: dbOf(db) }, input)).rejects.toMatchObject({ code: "not_pending" });
    expect(mock.checkout.sessions.expire).toHaveBeenCalledWith("cs_test_created0002");
  });
});
