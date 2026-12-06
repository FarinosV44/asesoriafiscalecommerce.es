import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildOfferCheckout, buildOfferCheckoutWithPortal, OFFER_METADATA_KEY, OFFER_RECURRING_PORTAL_READY, OfferCheckoutError, type OfferForCheckout } from "@/server/offers/checkout-params";
import { checkoutWindow } from "@/server/billing/checkout";

const ID = "d0000000-0000-4000-8000-000000000001";
const USER = "d0000000-0000-4000-8000-0000000000aa";
const NOW = new Date("2026-12-06T10:00:00Z");

const offer = (extra: Partial<OfferForCheckout> = {}): OfferForCheckout => ({
  id: ID,
  reference: "ECC-O-2026-0042",
  title: "Representación fiscal",
  items: [
    { description: "Alta en el registro de IVA", quantity: 1, unit_amount_cents: 90_000 },
    { description: "Declaración trimestral", quantity: 4, unit_amount_cents: 15_000 },
  ],
  amount_cents: 150_000,
  currency: "eur",
  billing_interval: "one_off",
  terms_version: "2026-12-06",
  ...extra,
});
const submitMessage = (p: { custom_text?: { submit?: unknown } }) => (p.custom_text?.submit as { message?: string } | undefined)?.message ?? "";
const portalOpen = (i: Parameters<typeof buildOfferCheckout>[0]) => buildOfferCheckoutWithPortal(i, true);
const input = (o: OfferForCheckout = offer(), extra: object = {}) => ({ offer: o, userId: USER, customer: "cus_123", locale: "es" as const, now: NOW, previousSessionId: null, ...extra });

describe("buildOfferCheckout: pago único", () => {
  const { params, idempotencyKey } = buildOfferCheckout(input());
  it("modo payment con una línea por partida, importes del servidor sin IVA (price_data exclusive, euros)", () => {
    expect(params.mode).toBe("payment");
    expect(params.line_items).toEqual([
      { quantity: 1, price_data: { currency: "eur", unit_amount: 90_000, tax_behavior: "exclusive", product_data: { name: "Alta en el registro de IVA", metadata: { [OFFER_METADATA_KEY]: ID } } } },
      { quantity: 4, price_data: { currency: "eur", unit_amount: 15_000, tax_behavior: "exclusive", product_data: { name: "Declaración trimestral", metadata: { [OFFER_METADATA_KEY]: ID } } } },
    ]);
    const total = (params.line_items ?? []).reduce((s, l) => s + (l.quantity ?? 0) * (l.price_data?.unit_amount ?? 0), 0);
    expect(total).toBe(150_000);
  });
  it("Stripe Tax, NIF-IVA, dirección obligatoria, factura y cliente de Stripe de la cuenta", () => {
    expect(params).toMatchObject({
      customer: "cus_123",
      client_reference_id: USER,
      automatic_tax: { enabled: true },
      tax_id_collection: { enabled: true },
      billing_address_collection: "required",
      locale: "es",
      invoice_creation: { enabled: true },
    });
    expect(params).not.toHaveProperty("subscription_data");
    expect(params.line_items?.every((l) => l.price_data && !("recurring" in l.price_data))).toBe(true);
  });
  it("metadata con ecc_offer_id en la sesión, el PaymentIntent y la factura; el aviso de D-045 en el botón", () => {
    const meta = { [OFFER_METADATA_KEY]: ID, ecc_offer_ref: "ECC-O-2026-0042", ecc_user_id: USER, ecc_terms_version: "2026-12-06" };
    expect(params.metadata).toEqual(meta);
    expect(params.payment_intent_data?.metadata).toEqual(meta);
    expect(params.invoice_creation?.invoice_data?.metadata).toEqual(meta);
    expect(submitMessage(params)).toMatch(/no inicia el encargo.*devolvemos el importe íntegro/);
  });
  it("URL de vuelta bajo /oferta/continuar/ y caducidad de la ventana de U7", () => {
    expect(params.success_url).toMatch(/\/oferta\/continuar\/\?pago=ok$/);
    expect(params.cancel_url).toMatch(/\/oferta\/continuar\/\?pago=cancelado$/);
    expect(params.expires_at).toBe(checkoutWindow(NOW).expiresAt);
  });
  it("clave de idempotencia con el esquema de U7: oferta, sesión previa, ventana e idioma", () => {
    expect(idempotencyKey).toBe(`ecc-offer-${ID}-first-${checkoutWindow(NOW).bucket}-es`);
    expect(buildOfferCheckout(input(offer(), { previousSessionId: "cs_test_1", locale: "en" })).idempotencyKey).toBe(`ecc-offer-${ID}-cs_test_1-${checkoutWindow(NOW).bucket}-en`);
    expect(idempotencyKey.length).toBeLessThan(255);
  });
});

describe("buildOfferCheckout: recurrente", () => {
  const cases: [OfferForCheckout["billing_interval"], { interval: string; interval_count: number }][] = [
    ["month", { interval: "month", interval_count: 1 }],
    ["quarter", { interval: "month", interval_count: 3 }],
    ["year", { interval: "year", interval_count: 1 }],
  ];
  for (const [interval, recurring] of cases) {
    it(`${interval}: modo subscription con price_data recurrente ${recurring.interval_count} ${recurring.interval}`, () => {
      const { params } = portalOpen(input(offer({ billing_interval: interval })));
      expect(params.mode).toBe("subscription");
      for (const l of params.line_items ?? []) expect(l.price_data).toMatchObject({ currency: "eur", tax_behavior: "exclusive", recurring });
      expect(params).not.toHaveProperty("payment_intent_data");
      expect(params).not.toHaveProperty("invoice_creation");
      expect(params).toMatchObject({ automatic_tax: { enabled: true }, tax_id_collection: { enabled: true }, billing_address_collection: "required" });
    });
  }
  it("la suscripción lleva ecc_offer_id (el webhook enruta por ella), sin ecc_plan, y avisa de que solo se cancela a través de ECC", () => {
    const { params } = portalOpen(input(offer({ billing_interval: "year" }), { locale: "en" }));
    expect(params.subscription_data?.metadata?.[OFFER_METADATA_KEY]).toBe(ID);
    expect(params.metadata?.[OFFER_METADATA_KEY]).toBe(ID);
    expect(JSON.stringify(params)).not.toContain("ecc_plan");
    expect(submitMessage(params)).toMatch(/only be cancelled through ECC/);
    expect(params.locale).toBe("en");
  });
  it("misma clave de idempotencia para pago único y recurrente de la misma oferta (la oferta fija el modo)", () => {
    expect(portalOpen(input(offer({ billing_interval: "month" }))).idempotencyKey).toBe(buildOfferCheckout(input()).idempotencyKey);
  });
});

describe("buildOfferCheckout: validaciones (nunca se cobra un importe que no cuadre)", () => {
  const code = (o: OfferForCheckout) => {
    try {
      buildOfferCheckout(input(o));
    } catch (e) {
      return e instanceof OfferCheckoutError ? e.code : "otro";
    }
    return "ok";
  };
  it("rechaza un total que no coincide con las partidas, o no positivo", () => {
    expect(code(offer({ amount_cents: 149_999 }))).toBe("amount");
    expect(code(offer({ amount_cents: 150_001 }))).toBe("amount");
    expect(code(offer({ amount_cents: 0, items: [{ description: "x", quantity: 1, unit_amount_cents: 1 }] }))).toBe("amount");
  });
  it("rechaza moneda distinta del euro, sin partidas y cantidades o importes no enteros", () => {
    expect(code(offer({ currency: "usd" }))).toBe("currency");
    expect(code(offer({ items: [], amount_cents: 0 }))).toBe("items");
    expect(code(offer({ items: [{ description: "x", quantity: 1.5, unit_amount_cents: 100 }], amount_cents: 150 }))).toBe("items");
    expect(code(offer({ items: [{ description: "x", quantity: 1, unit_amount_cents: 99.5 }], amount_cents: 100 }))).toBe("items");
    expect(code(offer({ items: [{ description: "x", quantity: 0, unit_amount_cents: 100 }], amount_cents: 0 }))).toBe("items");
  });
  it("rechaza un intervalo desconocido", () => {
    expect(code(offer({ billing_interval: "week" as never }))).toBe("interval");
  });
  it("rechaza un importe unitario o un total por encima de los topes (99.999.999 por partida, 100.000.000 en total)", () => {
    expect(code(offer({ items: [{ description: "x", quantity: 1, unit_amount_cents: 100_000_000 }], amount_cents: 100_000_000 }))).toBe("amount");
    expect(code(offer({ items: [{ description: "x", quantity: 2, unit_amount_cents: 99_999_999 }], amount_cents: 199_999_998 }))).toBe("amount");
    expect(code(offer({ items: [{ description: "x", quantity: 1, unit_amount_cents: 99_999_999 }], amount_cents: 99_999_999 }))).toBe("ok");
  });
  it("las URL de vuelta salen siempre del origen del sitio: no existe parámetro de origen (ni se acepta uno colado)", () => {
    const { params } = buildOfferCheckout(input(offer(), { origin: "https://evil.example" }));
    expect(String(params.success_url)).not.toContain("evil.example");
    expect(String(params.cancel_url)).not.toContain("evil.example");
  });
  it("la clave de idempotencia no pasa de 255 caracteres aunque la sesión previa sea larga (se resume con sha256)", () => {
    const long = `cs_live_${"a".repeat(200)}`;
    const a = buildOfferCheckout(input(offer(), { previousSessionId: long })).idempotencyKey;
    const b = buildOfferCheckout(input(offer(), { previousSessionId: `cs_live_${"a".repeat(199)}b` })).idempotencyKey;
    expect(a.length).toBeLessThanOrEqual(255);
    expect(a).not.toContain(long);
    expect(a).not.toBe(b); // dos sesiones largas distintas no colisionan
    expect(buildOfferCheckout(input(offer(), { previousSessionId: long })).idempotencyKey).toBe(a);
  });
  it("es pura: la misma entrada da exactamente la misma salida y no toca el reloj", () => {
    expect(buildOfferCheckout(input())).toEqual(buildOfferCheckout(input()));
    const later = buildOfferCheckout(input(offer(), { now: new Date(NOW.getTime() + 3 * 3600_000) }));
    expect(later.idempotencyKey).not.toBe(buildOfferCheckout(input()).idempotencyKey);
  });
});

describe("cuotas recurrentes: solo con el portal de Stripe sin baja de suscripción (R3-4)", () => {
  it("la entrada de producción no tiene forma de saltarse la puerta: sigue la constante OFFER_RECURRING_PORTAL_READY (mensual, trimestral y anual se rechazan sin ella; el pago único no)", () => {
    for (const interval of ["month", "quarter", "year"] as const) {
      const run = () => buildOfferCheckout(input(offer({ billing_interval: interval })));
      if (OFFER_RECURRING_PORTAL_READY) expect(run).not.toThrow();
      else expect(run).toThrow(expect.objectContaining({ code: "portal" }));
    }
    expect(() => buildOfferCheckout(input(offer()))).not.toThrow();
  });

  it("un campo suelto en la entrada (el antiguo portalWithoutCancel) no abre la puerta", () => {
    const run = () => buildOfferCheckout(input(offer({ billing_interval: "month" }), { portalWithoutCancel: true }));
    if (OFFER_RECURRING_PORTAL_READY) expect(run).not.toThrow();
    else expect(run).toThrow(expect.objectContaining({ code: "portal" }));
  });

  it("el seam de pruebas manda sobre la constante (falso rechaza, verdadero deja pasar)", () => {
    expect(() => buildOfferCheckoutWithPortal(input(offer({ billing_interval: "month" })), false)).toThrow(OfferCheckoutError);
    expect(buildOfferCheckoutWithPortal(input(offer({ billing_interval: "month" })), true).params.mode).toBe("subscription");
  });

  it("el seam solo lo usan las pruebas: ningún fichero de src/ lo llama ni lo importa", () => {
    const srcDir = path.resolve(import.meta.dirname, "../../src");
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !p.endsWith(path.join("offers", "checkout-params.ts")) && readFileSync(p, "utf8").includes("buildOfferCheckoutWithPortal")) hits.push(p);
      }
    };
    walk(srcDir);
    expect(hits).toEqual([]);
  });

  it("la constante solo puede ser verdadera si scripts/stripe-setup.mjs desactiva subscription_cancel en el portal", () => {
    const setup = readFileSync(path.resolve(import.meta.dirname, "../../scripts/stripe-setup.mjs"), "utf8");
    const cancelDisabled = /subscription_cancel:\s*\{\s*enabled:\s*false/.test(setup);
    if (OFFER_RECURRING_PORTAL_READY) expect(cancelDisabled, "OFFER_RECURRING_PORTAL_READY = true exige el portal sin subscription_cancel (PLANUI)").toBe(true);
    // Mientras PLANUI no esté integrada, el script lo deja activo y la constante debe seguir en falso.
    if (!cancelDisabled) expect(OFFER_RECURRING_PORTAL_READY).toBe(false);
  });
});
