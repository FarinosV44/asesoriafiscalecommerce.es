/**
 * Suplidos, descuento de paquete y precio de entrada (D-089): lectura del formulario, parámetros de Stripe Checkout, cupones (con un
 * doble de Stripe: NUNCA se llama a Stripe en las pruebas) y correo. Sin base de datos ni red.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { emptyOfferForm, type OfferFormValues } from "@/lib/offers/form-values";
import { parseOfferForm } from "@/server/admin/offers-form";
import { buildOfferCheckout, buildOfferCheckoutWithPortal, offerCouponSpecs, OfferCheckoutError, type OfferForCheckout } from "@/server/offers/checkout-params";
import { ensureOfferCoupons, type CouponsApi } from "@/server/offers/coupons";
import { OFFER_FORM_ERRORS } from "@/server/offers/labels";
import { renderOfferEmail } from "@/server/offers/offer-email";
import type { OfferItem } from "@/server/offers/schema";

const ID = "e0000000-0000-4000-8000-000000000001";
const NOW = new Date("2026-12-08T10:00:00Z");

const form = (extra: Partial<OfferFormValues> = {}): OfferFormValues => ({
  ...emptyOfferForm(),
  recipient_email: "ana@acme.test",
  title: "Paquete de alta",
  items: [
    { description: "NIF y alta en IVA", quantity: "1", price: "900", kind: "fee" },
    { description: "Alta en el ROI", quantity: "1", price: "600", kind: "fee" },
    { description: "Certificado de la FNMT", quantity: "1", price: "30", kind: "suplido" },
  ],
  ...extra,
});
const parse = (extra: Partial<OfferFormValues> = {}, recurringOpen = false) => parseOfferForm(form(extra), { recurringOpen });
const err = (extra: Partial<OfferFormValues> = {}, recurringOpen = false) => {
  const r = parse(extra, recurringOpen);
  return r.ok ? "ok" : r.error;
};

describe("parseOfferForm: suplidos", () => {
  it("un suplido lleva kind y un honorario no (las ofertas anteriores no cambian), y el total cobrado no lo incluye", () => {
    const r = parse();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.input.items).toEqual([
      { description: "NIF y alta en IVA", quantity: 1, unit_amount_cents: 90_000 },
      { description: "Alta en el ROI", quantity: 1, unit_amount_cents: 60_000 },
      { description: "Certificado de la FNMT", quantity: 1, unit_amount_cents: 3_000, kind: "suplido" },
    ]);
  });
  it("una oferta solo de suplidos no se puede crear: no hay nada que cobrar", () => {
    expect(err({ items: [{ description: "Notaría", quantity: "1", price: "50", kind: "suplido" }] })).toBe("sin-honorarios");
  });
  it("la clave de tipo desconocida cuenta como honorario (no se cuela otro tipo desde el navegador)", () => {
    const r = parse({ items: [{ description: "x", quantity: "1", price: "10", kind: "discount" as unknown as "fee" }] });
    expect(r.ok && r.input.items).toEqual([{ description: "x", quantity: 1, unit_amount_cents: 1_000 }]);
  });
});

describe("parseOfferForm: descuento de paquete", () => {
  it("un porcentaje se calcula SOLO sobre los honorarios (nunca sobre los suplidos), con el texto por defecto del idioma", () => {
    const es = parse({ discount_mode: "percent", discount_value: "10" });
    expect(es.ok && es.input.items!.at(-1)).toEqual({ description: "Descuento del paquete (10 %)", quantity: 1, unit_amount_cents: 15_000, kind: "discount" });
    const en = parse({ discount_mode: "percent", discount_value: "12,5", lang: "en" });
    expect(en.ok && en.input.items!.at(-1)).toEqual({ description: "Package discount (12.5%)", quantity: 1, unit_amount_cents: 18_750, kind: "discount" });
  });
  it("un importe fijo y un texto propio", () => {
    const r = parse({ discount_mode: "fixed", discount_value: "200,50", discount_label: "  Cliente recurrente " });
    expect(r.ok && r.input.items!.at(-1)).toEqual({ description: "Cliente recurrente", quantity: 1, unit_amount_cents: 20_050, kind: "discount" });
  });
  it("un descuento igual o mayor que los honorarios (los suplidos no cuentan para eso) se rechaza", () => {
    expect(err({ discount_mode: "fixed", discount_value: "1.500" })).toBe("descuento");
    expect(err({ discount_mode: "fixed", discount_value: "1.530" })).toBe("descuento"); // honorarios + suplidos no es la base
    expect(err({ discount_mode: "percent", discount_value: "100" })).toBe("descuento");
    expect(err({ discount_mode: "percent", discount_value: "0" })).toBe("descuento");
    expect(err({ discount_mode: "fixed", discount_value: "" })).toBe("descuento");
    expect(err({ discount_mode: "otro", discount_value: "10" })).toBe("descuento");
    expect(err({ discount_mode: "", discount_value: "10" })).toBe("descuento");
  });
  it("solo en pago único", () => {
    expect(err({ billing_interval: "month", discount_mode: "percent", discount_value: "10" }, true)).toBe("descuento-recurrente");
  });
});

describe("parseOfferForm: precio reducido de entrada", () => {
  const rec = (extra: Partial<OfferFormValues>, interval = "month") => parse({ billing_interval: interval, items: [{ description: "Gestión recurrente", quantity: "1", price: "120", kind: "fee" }], ...extra }, true);
  it("guarda lo que se resta de cada cuota y los periodos", () => {
    const r = rec({ intro_price: "60", intro_periods: "3" });
    expect(r.ok && r.input.items!.at(-1)).toEqual({ description: "Precio reducido de entrada", quantity: 1, unit_amount_cents: 6_000, kind: "discount", periods: 3 });
    const q = rec({ intro_price: "100", intro_periods: "2", lang: "en" }, "quarter");
    expect(q.ok && q.input.items!.at(-1)).toMatchObject({ description: "Introductory reduced price", periods: 2 });
  });
  it("rechaza periodicidad, periodos y precios incoherentes", () => {
    expect(err({ intro_price: "60", intro_periods: "3" })).toBe("entrada-periodicidad"); // pago único
    expect(err({ billing_interval: "year", intro_price: "60", intro_periods: "3" }, true)).toBe("entrada-periodicidad");
    expect(rec({ intro_price: "60", intro_periods: "13" }).ok).toBe(false);
    expect((rec({ intro_price: "60", intro_periods: "13" }) as { error: string }).error).toBe("entrada-periodos");
    expect((rec({ intro_price: "60", intro_periods: "5" }, "quarter") as { error: string }).error).toBe("entrada-periodos");
    expect((rec({ intro_price: "60", intro_periods: "0" }) as { error: string }).error).toBe("entrada-periodos");
    expect((rec({ intro_price: "120", intro_periods: "3" }) as { error: string }).error).toBe("entrada-precio"); // no es menor
    expect((rec({ intro_price: "", intro_periods: "3" }) as { error: string }).error).toBe("entrada-precio");
    expect((rec({ intro_price: "60", intro_periods: "" }) as { error: string }).error).toBe("entrada-periodos");
  });
  it("las cuotas siguen cerradas con la puerta de PLANUI cerrada", () => {
    expect(err({ billing_interval: "month", intro_price: "60", intro_periods: "3" }, false)).toBe("recurrente-bloqueado");
  });
  it("todos los errores nuevos tienen texto", () => {
    for (const k of ["sin-honorarios", "descuento", "descuento-texto", "descuento-recurrente", "entrada-periodicidad", "entrada-periodos", "entrada-precio"]) expect(OFFER_FORM_ERRORS[k], k).toBeTruthy();
  });
});

const items = (extra: OfferItem[] = []): OfferItem[] => [
  { description: "NIF y alta en IVA", quantity: 1, unit_amount_cents: 90_000 },
  { description: "Alta en el ROI", quantity: 1, unit_amount_cents: 60_000 },
  { description: "Certificado de la FNMT", quantity: 1, unit_amount_cents: 3_000, kind: "suplido" },
  ...extra,
];
const offer = (extra: Partial<OfferForCheckout> = {}): OfferForCheckout => ({
  id: ID,
  reference: "ECC-O-2026-0050",
  title: "Paquete",
  items: items(),
  amount_cents: 150_000,
  currency: "eur",
  billing_interval: "one_off",
  terms_version: "2026-12-08",
  ...extra,
});
const input = (o: OfferForCheckout) => ({ offer: o, userId: "e0000000-0000-4000-8000-0000000000aa", customer: "cus_1", locale: "es" as const, now: NOW, previousSessionId: null });

describe("Checkout con suplidos y descuento", () => {
  it("los suplidos NO son líneas de cobro: solo los honorarios van a Stripe", () => {
    const { params, coupons } = buildOfferCheckout(input(offer()));
    expect(params.line_items?.map((l) => l.price_data?.product_data?.name)).toEqual(["NIF y alta en IVA", "Alta en el ROI"]);
    expect(params).not.toHaveProperty("discounts");
    expect(coupons).toEqual([]);
  });

  it("un descuento de paquete es un cupón once de importe fijo, con id determinista, y la sesión lo aplica", () => {
    const o = offer({ items: items([{ description: "Descuento del paquete (10 %)", quantity: 1, unit_amount_cents: 15_000, kind: "discount" }]), amount_cents: 135_000 });
    const { params, coupons } = buildOfferCheckout(input(o));
    expect(params.line_items).toHaveLength(2);
    expect(params.discounts).toEqual([{ coupon: `ecc-offer-${ID}-pkg` }]);
    expect(coupons).toEqual([
      { id: `ecc-offer-${ID}-pkg`, params: { id: `ecc-offer-${ID}-pkg`, name: "Descuento del paquete (10 %)", amount_off: 15_000, currency: "eur", duration: "once", metadata: { ecc_offer_id: ID } } },
    ]);
    // Los honorarios de las líneas menos el cupón son el importe congelado de la oferta; los suplidos no están en ninguna parte.
    const gross = (params.line_items ?? []).reduce((n, l) => n + (l.quantity ?? 0) * (l.price_data?.unit_amount ?? 0), 0);
    expect(gross - coupons[0]!.params.amount_off!).toBe(o.amount_cents);
  });

  it("rechaza un importe congelado que no cuadra con honorarios menos descuento (los suplidos no cuentan)", () => {
    const d = { description: "d", quantity: 1, unit_amount_cents: 15_000, kind: "discount" as const };
    expect(() => buildOfferCheckout(input(offer({ items: items([d]), amount_cents: 150_000 })))).toThrow(OfferCheckoutError);
    expect(() => buildOfferCheckout(input(offer({ amount_cents: 153_000 })))).toThrow(OfferCheckoutError); // contó el suplido
  });

  it("rechaza descuento de paquete en una cuota, precio de entrada en un pago único y una oferta sin honorarios", () => {
    const pkg = { description: "d", quantity: 1, unit_amount_cents: 15_000, kind: "discount" as const };
    const intro = { ...pkg, periods: 3 };
    expect(() => buildOfferCheckoutWithPortal(input(offer({ items: items([pkg]), amount_cents: 135_000, billing_interval: "month" })), true)).toThrow(/offer_checkout_items/);
    expect(() => buildOfferCheckout(input(offer({ items: items([intro]), amount_cents: 150_000 })))).toThrow(/offer_checkout_items/);
    expect(() => buildOfferCheckout(input(offer({ items: [{ description: "n", quantity: 1, unit_amount_cents: 100, kind: "suplido" }], amount_cents: 100 })))).toThrow(/offer_checkout_items/);
  });
});

describe("Checkout de una cuota con precio de entrada", () => {
  const intro = (periods: number, reduction = 5_000) => ({ description: "Precio reducido de entrada", quantity: 1, unit_amount_cents: reduction, kind: "discount" as const, periods });
  const rec = (interval: "month" | "quarter", periods: number) => offer({ items: [{ description: "Gestión recurrente", quantity: 1, unit_amount_cents: 12_000 }, intro(periods)], amount_cents: 12_000, billing_interval: interval });

  it("mensual: cupón repeating de N meses con lo que se resta de cada cuota; la cuota normal sigue siendo la de la línea", () => {
    const { params, coupons } = buildOfferCheckoutWithPortal(input(rec("month", 3)), true);
    expect(params.mode).toBe("subscription");
    expect(params.line_items?.[0]?.price_data).toMatchObject({ unit_amount: 12_000, recurring: { interval: "month", interval_count: 1 } });
    expect(params.discounts).toEqual([{ coupon: `ecc-offer-${ID}-intro` }]);
    expect(coupons[0]!.params).toMatchObject({ amount_off: 5_000, currency: "eur", duration: "repeating", duration_in_months: 3 });
  });
  it("trimestral: cada periodo son tres meses", () => {
    const { coupons } = buildOfferCheckoutWithPortal(input(rec("quarter", 2)), true);
    expect(coupons[0]!.params).toMatchObject({ duration: "repeating", duration_in_months: 6 });
  });
  it("con la puerta de PLANUI cerrada no se abre ninguna cuota (tampoco con precio de entrada)", () => {
    expect(() => buildOfferCheckout(input(rec("month", 3)))).toThrow(/offer_checkout_portal/);
  });
  it("offerCouponSpecs sin descuento no devuelve nada y no llama a Stripe", () => {
    expect(offerCouponSpecs(offer())).toEqual([]);
  });
});

describe("ensureOfferCoupons (con un doble de Stripe)", () => {
  const spec = offerCouponSpecs(offer({ items: items([{ description: "Descuento", quantity: 1, unit_amount_cents: 15_000, kind: "discount" }]), amount_cents: 135_000 }))[0]!;
  const fake = (store: Map<string, Record<string, unknown>>): CouponsApi & { creates: number } => {
    const api = {
      creates: 0,
      async retrieve(id: string) {
        const c = store.get(id);
        if (!c) throw Object.assign(new Error("missing"), { code: "resource_missing" });
        return c as never;
      },
      async create(params: { id?: string; amount_off?: number; currency?: string; duration?: string; duration_in_months?: number }) {
        api.creates++;
        if (store.has(params.id!)) throw Object.assign(new Error("exists"), { code: "resource_already_exists" });
        store.set(params.id!, { id: params.id, amount_off: params.amount_off ?? null, currency: params.currency, duration: params.duration, duration_in_months: params.duration_in_months ?? null, valid: true });
        return {};
      },
    };
    return api;
  };

  it("crea el cupón que falta una sola vez y repetirlo es seguro", async () => {
    const store = new Map();
    const api = fake(store);
    await ensureOfferCoupons(api, [spec]);
    await ensureOfferCoupons(api, [spec]);
    expect(api.creates).toBe(1);
    expect(store.get(spec.id)).toMatchObject({ amount_off: 15_000, duration: "once" });
  });
  it("si otra petición lo crea entre medias, lo comprueba y sigue", async () => {
    const store = new Map();
    const api = fake(store);
    const orig = api.retrieve.bind(api);
    let first = true;
    api.retrieve = async (id: string) => {
      if (first) {
        first = false;
        store.set(spec.id, { id: spec.id, amount_off: 15_000, currency: "eur", duration: "once", duration_in_months: null, valid: true });
        throw Object.assign(new Error("missing"), { code: "resource_missing" });
      }
      return orig(id);
    };
    await expect(ensureOfferCoupons(api, [spec])).resolves.toBeUndefined();
  });
  it("los cupones se crean SIN max_redemptions (un Checkout que falla de forma asíncrona gastaría el cupón y la oferta no podría cobrarse)", () => {
    expect(spec.params).not.toHaveProperty("max_redemptions");
    const intro = offerCouponSpecs(offer({ billing_interval: "month", items: items([{ description: "Precio reducido de entrada", quantity: 1, unit_amount_cents: 5_000, kind: "discount", periods: 3 }]), amount_cents: 10_000 }))[0]!;
    expect(intro.params).not.toHaveProperty("max_redemptions");
  });
  it("un cupón existente con otra moneda no se usa; con el mismo importe, moneda y duración sí (aunque lleve max_redemptions)", async () => {
    const other = new Map([[spec.id, { id: spec.id, amount_off: 15_000, currency: "usd", duration: "once", duration_in_months: null, valid: true }]]);
    await expect(ensureOfferCoupons(fake(other), [spec])).rejects.toMatchObject({ code: "coupon" });
    const same = new Map([[spec.id, { id: spec.id, amount_off: 15_000, currency: "eur", duration: "once", duration_in_months: null, valid: true }]]);
    const api = fake(same);
    await ensureOfferCoupons(api, [spec]);
    expect(api.creates).toBe(0);
  });
  it("un cupón existente con otro importe o duración no se usa", async () => {
    const store = new Map([[spec.id, { id: spec.id, amount_off: 1, currency: "eur", duration: "once", duration_in_months: null, valid: true }]]);
    await expect(ensureOfferCoupons(fake(store), [spec])).rejects.toMatchObject({ code: "coupon" });
    const store2 = new Map([[spec.id, { id: spec.id, amount_off: 15_000, currency: "eur", duration: "forever", duration_in_months: null, valid: true }]]);
    await expect(ensureOfferCoupons(fake(store2), [spec])).rejects.toMatchObject({ code: "coupon" });
  });
  it("un error de Stripe distinto de «no existe» no se traga", async () => {
    const api: CouponsApi = { retrieve: async () => { throw Object.assign(new Error("boom"), { code: "api_error" }); }, create: async () => ({}) };
    await expect(ensureOfferCoupons(api, [spec])).rejects.toMatchObject({ code: "coupon" });
  });
});

describe("correo con suplidos, descuento y precio de entrada", () => {
  const base = { reference: "ECC-O-2026-0050", title: "Paquete", amountCents: 135_000, billingInterval: "one_off" as const, expiresAt: new Date("2026-12-30T10:00:00Z"), url: "https://example.test/oferta/abc/" };
  const withItems = items([{ description: "Descuento", quantity: 1, unit_amount_cents: 15_000, kind: "discount" }]);

  it("español: el importe es honorarios con descuento, y los suplidos salen aparte, sin IVA y con su explicación", () => {
    const m = renderOfferEmail({ ...base, items: withItems }, { lang: "es" });
    expect(m.text).toContain("1.350,00 €");
    expect(m.text).toMatch(/Descuento incluido/);
    expect(m.text).toContain("−150,00 €");
    expect(m.text).toMatch(/Suplidos \(no incluidos\)/);
    expect(m.text).toContain("30,00 €");
    expect(m.text).toMatch(/Se facturan aparte, al coste/);
    expect(m.html).toMatch(/Suplidos/);
  });
  it("la tarjeta de suplidos dice que no llevan IVA de ECC", () => {
    expect(renderOfferEmail({ ...base, items: withItems }, { lang: "es" }).text).toMatch(/sin IVA de ECC/);
    expect(renderOfferEmail({ ...base, items: withItems }, { lang: "en" }).text).toMatch(/no ECC VAT/);
  });
  it("inglés natural", () => {
    const m = renderOfferEmail({ ...base, items: withItems }, { lang: "en" });
    expect(m.text).toMatch(/Discount included/);
    expect(m.text).toMatch(/Third-party expenses \(not included\)/);
    expect(m.text).toMatch(/billed separately, at cost/);
  });
  it("la cuota con precio de entrada enseña las dos cifras", () => {
    const rec = [
      { description: "Gestión recurrente", quantity: 1, unit_amount_cents: 12_000 },
      { description: "Precio reducido de entrada", quantity: 1, unit_amount_cents: 5_000, kind: "discount" as const, periods: 3 },
    ];
    const es = renderOfferEmail({ ...base, amountCents: 12_000, billingInterval: "month", items: rec }, { lang: "es" });
    expect(es.text).toContain("70,00 € al mes durante los 3 primeros meses, después 120,00 € al mes");
    const en = renderOfferEmail({ ...base, amountCents: 12_000, billingInterval: "month", items: rec }, { lang: "en" });
    expect(en.text).toContain("€70.00 per month for the first 3 months, then €120.00 per month");
  });
  it("sin partidas (o sin nada de eso) el correo es el de siempre", () => {
    const plain = renderOfferEmail({ ...base, items: [{ description: "Alta", quantity: 1, unit_amount_cents: 135_000 }] }, { lang: "es" });
    expect(plain.text).not.toMatch(/Suplidos|Descuento incluido|Precio de entrada/);
    expect(renderOfferEmail(base, { lang: "es" }).text).not.toMatch(/Suplidos/);
  });
});

describe("parseOfferForm: huecos sin rellenar y tope de líneas", () => {
  it("rechaza condiciones, título o descripciones con un hueco {{nombre}} sin rellenar", () => {
    expect(err({ conditions: "Hola {{client_name}}, gracias." })).toBe("huecos");
    expect(err({ conditions: "Hola {{ocr_x}}" })).toBe("huecos");
    expect(err({ title: "Paquete {{pais}}" })).toBe("huecos");
    expect(err({ items: [{ description: "Alta en {{pais}}", quantity: "1", price: "900", kind: "fee" }] })).toBe("huecos");
    expect(OFFER_FORM_ERRORS.huecos).toMatch(/Completa los huecos \{\{…\}\} antes de guardar/);
  });
  it("las llaves normales o con mayúsculas no son un hueco; los huecos rellenados dejan guardar", () => {
    expect(err({ conditions: "Pago {a la firma} y {{Mayus}} y {{}}" })).toBe("ok");
    expect(err({ conditions: "Hola Ana, gracias." })).toBe("ok");
  });
  it("con 20 partidas y un descuento (21 líneas) devuelve su clave propia, con texto", () => {
    const rows = Array.from({ length: 20 }, (_, i) => ({ description: `Honorario ${i}`, quantity: "1", price: "100", kind: "fee" as const }));
    expect(err({ items: rows, discount_mode: "percent", discount_value: "10" })).toBe("demasiadas-partidas");
    expect(err({ items: rows })).toBe("ok");
    expect(err({ items: rows.slice(0, 19), discount_mode: "percent", discount_value: "10" })).toBe("ok");
    expect(OFFER_FORM_ERRORS["demasiadas-partidas"]).toMatch(/20 líneas/);
  });
});

describe("aviso de un envío rechazado por huecos sin rellenar", () => {
  it("offer_invalid_data con hint placeholders es «huecos-sin-completar» y tiene texto; otro invalid sigue siendo «error»", async () => {
    const { noticeForOfferError } = await import("@/server/offers/staff-ops");
    const { OfferError } = await import("@/server/offers/errors");
    const { OFFER_NOTICES } = await import("@/server/offers/labels");
    expect(noticeForOfferError(new OfferError("invalid", "placeholders"))).toBe("huecos-sin-completar");
    expect(noticeForOfferError(new OfferError("invalid"))).toBe("error");
    expect(OFFER_NOTICES["huecos-sin-completar"]?.text).toMatch(/\{\{…\}\}/);
  });
});
