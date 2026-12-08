/**
 * Cuentas de una oferta (D-089): honorarios, descuento de paquete, IVA orientativo, suplidos y precio de entrada. Todo en céntimos enteros;
 * el descuento NUNCA toca los suplidos y el IVA orientativo solo cuenta sobre los honorarios.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { introLine, minusCents } from "@/lib/offers/copy";
import { resolveDiscountCents } from "@/lib/offers/discount";
import { parsePercentBp } from "@/lib/offers/money";
import { emptyOfferForm, type OfferFormValues } from "@/lib/offers/form-values";
import { itemsToFormValues, previewOffer } from "@/lib/offers/preview";
import { computeOfferTotals, expectedPaidSubtotalCents, indicativeVatCents, introDurationMonths, percentOfCents } from "@/lib/offers/totals";
import { parseOfferForm } from "@/server/admin/offers-form";
import { offerItemsRules, offerTotalCents } from "@/server/offers/schema";

const fee = (cents: number, quantity = 1) => ({ kind: "fee" as const, quantity, unit_amount_cents: cents });
const suplido = (cents: number, quantity = 1) => ({ kind: "suplido" as const, quantity, unit_amount_cents: cents });

describe("computeOfferTotals", () => {
  it("sin tipos (ofertas anteriores) todo son honorarios y el importe es la suma", () => {
    const t = computeOfferTotals([{ quantity: 1, unit_amount_cents: 90_000 }, { quantity: 4, unit_amount_cents: 15_000 }]);
    expect(t).toMatchObject({ feesCents: 150_000, discountCents: 0, netFeesCents: 150_000, suplidosCents: 0, intro: null });
  });

  it("los suplidos no suman al importe cobrado y no llevan IVA; el IVA orientativo es el 21 % de los honorarios", () => {
    const t = computeOfferTotals([fee(100_000), suplido(15_000), suplido(2_500, 2)]);
    expect(t.netFeesCents).toBe(100_000);
    expect(t.suplidosCents).toBe(20_000);
    expect(t.vatCents).toBe(21_000);
    expect(t.dueNowCents).toBe(121_000);
    expect(t.grandTotalCents).toBe(141_000);
    expect(offerTotalCents([fee(100_000), suplido(15_000)])).toBe(100_000);
  });

  it("el descuento resta de los honorarios y NUNCA de los suplidos (los suplidos quedan intactos con cualquier descuento)", () => {
    const base = [fee(100_000), fee(50_000), suplido(30_000)];
    for (const discount of [1, 15_000, 149_999]) {
      const t = computeOfferTotals([...base, { kind: "discount", quantity: 1, unit_amount_cents: discount }]);
      expect(t.suplidosCents).toBe(30_000);
      expect(t.feesCents).toBe(150_000);
      expect(t.discountCents).toBe(discount);
      expect(t.netFeesCents).toBe(150_000 - discount);
      expect(t.vatCents).toBe(indicativeVatCents(150_000 - discount));
      expect(t.grandTotalCents).toBe(t.netFeesCents + t.vatCents + 30_000);
    }
  });

  it("el IVA se redondea a la media hacia arriba con enteros", () => {
    expect(indicativeVatCents(1)).toBe(0); // 0,21 céntimos
    expect(indicativeVatCents(3)).toBe(1); // 0,63
    expect(indicativeVatCents(100_000)).toBe(21_000);
    expect(indicativeVatCents(12_345)).toBe(2_592); // 2.592,45 → 2.592
    expect(percentOfCents(10_000, 1_000)).toBe(1_000);
    expect(percentOfCents(333, 1_000)).toBe(33); // 33,3
    expect(percentOfCents(335, 1_000)).toBe(34); // 33,5
  });

  it("el precio de entrada no cambia el importe de la cuota normal: es lo que se resta durante N periodos", () => {
    const t = computeOfferTotals([fee(10_000), { kind: "discount", quantity: 1, unit_amount_cents: 5_000, periods: 3 }]);
    expect(t.netFeesCents).toBe(10_000);
    expect(t.discountCents).toBe(0);
    expect(t.intro).toEqual({ periods: 3, regularCents: 10_000, reducedCents: 5_000, reductionCents: 5_000 });
    expect(introLine(t.intro!, "month", "es")).toBe("50,00 € al mes durante los 3 primeros meses, después 100,00 € al mes");
    expect(introLine(t.intro!, "month", "en")).toBe("€50.00 per month for the first 3 months, then €100.00 per month");
    expect(introLine({ ...t.intro!, periods: 1 }, "quarter", "es")).toBe("50,00 € al trimestre durante el primer trimestre, después 100,00 € al trimestre");
  });

  it("minusCents formatea un descuento como importe negativo", () => {
    expect(minusCents(10_000, "es")).toBe("−100,00 €");
    expect(minusCents(10_000, "en")).toBe("−€100.00");
  });
});

describe("introDurationMonths (cupón repetido de Stripe)", () => {
  it("el mes cuenta meses y el trimestre, tres por periodo; fuera de límite o sin entrada, null", () => {
    expect(introDurationMonths("month", 3)).toBe(3);
    expect(introDurationMonths("month", 12)).toBe(12);
    expect(introDurationMonths("quarter", 2)).toBe(6);
    expect(introDurationMonths("quarter", 4)).toBe(12);
    expect(introDurationMonths("month", 13)).toBeNull();
    expect(introDurationMonths("quarter", 5)).toBeNull();
    expect(introDurationMonths("year", 1)).toBeNull();
    expect(introDurationMonths("one_off", 1)).toBeNull();
    expect(introDurationMonths("month", 0)).toBeNull();
    expect(introDurationMonths("month", 1.5)).toBeNull();
  });
});

describe("expectedPaidSubtotalCents (lo que el webhook pasa a offer_mark_paid)", () => {
  it("pago único: amount_subtotal de Stripe es antes del descuento, así que se resta el cupón para llegar a amount_cents", () => {
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: 150_000, total_details: { amount_discount: 15_000 } })).toBe(135_000);
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: 150_000, total_details: { amount_discount: 0 } })).toBe(150_000);
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: 150_000 })).toBe(150_000);
  });
  it("cuota: el cupón es solo el precio de entrada, el subtotal ya es la cuota normal", () => {
    expect(expectedPaidSubtotalCents("month", { amount_subtotal: 10_000, total_details: { amount_discount: 5_000 } })).toBe(10_000);
  });
  it("datos raros de Stripe dan null (no se marca pagada con una cifra dudosa)", () => {
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: null })).toBeNull();
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: 100, total_details: { amount_discount: -5 } })).toBeNull();
    expect(expectedPaidSubtotalCents("one_off", { amount_subtotal: 100.5 })).toBeNull();
  });
});

describe("parsePercentBp y resolveDiscountCents", () => {
  it("lee porcentajes con coma o punto en puntos básicos y rechaza lo dudoso", () => {
    expect(parsePercentBp("10")).toBe(1000);
    expect(parsePercentBp("12,5")).toBe(1250);
    expect(parsePercentBp("7.25")).toBe(725);
    expect(parsePercentBp("99,99")).toBe(9999);
    for (const bad of ["", "0", "0,00", "100", "-5", "10%", "1e1", "10,555", "abc", "5 ,5"]) expect(parsePercentBp(bad)).toBeNull();
  });
  it("el descuento es siempre mayor que cero y menor que los honorarios", () => {
    expect(resolveDiscountCents("percent", "10", 150_000)).toBe(15_000);
    expect(resolveDiscountCents("fixed", "150", 150_000)).toBe(15_000);
    expect(resolveDiscountCents("fixed", "1.500", 150_000)).toBeNull(); // igual a los honorarios
    expect(resolveDiscountCents("fixed", "2.000", 150_000)).toBeNull();
    expect(resolveDiscountCents("percent", "0,01", 100)).toBeNull(); // 0,01 % de 1 € = 0 céntimos
    expect(resolveDiscountCents("", "10", 150_000)).toBeNull();
  });
});

describe("offerItemsRules (las mismas reglas que la base)", () => {
  const d = (cents: number, periods?: number) => ({ kind: "discount" as const, description: "d", quantity: 1, unit_amount_cents: cents, ...(periods === undefined ? {} : { periods }) });
  const f = (cents: number) => ({ kind: "fee" as const, description: "f", quantity: 1, unit_amount_cents: cents });
  const s = (cents: number) => ({ kind: "suplido" as const, description: "s", quantity: 1, unit_amount_cents: cents });
  it("acepta honorarios con suplidos y un descuento menor que los honorarios", () => {
    expect(offerItemsRules([f(100_000), s(5_000), d(10_000)], "one_off")).toBeNull();
  });
  it("rechaza una oferta sin honorarios, dos descuentos o un descuento que iguala los honorarios", () => {
    expect(offerItemsRules([s(5_000)], "one_off")).toBe("no_fee");
    expect(offerItemsRules([f(100_000), d(1), d(2)], "one_off")).toBe("one_discount");
    expect(offerItemsRules([f(100_000), d(100_000)], "one_off")).toBe("discount_too_large");
  });
  it("el descuento de paquete solo en pago único y el precio de entrada solo en cuotas mensuales o trimestrales, con su tope", () => {
    expect(offerItemsRules([f(100_000), d(10_000)], "month")).toBe("discount_needs_one_off");
    expect(offerItemsRules([f(100_000), d(10_000, 3)], "one_off")).toBe("intro_needs_recurring");
    expect(offerItemsRules([f(100_000), d(10_000, 3)], "year")).toBe("intro_needs_recurring");
    expect(offerItemsRules([f(100_000), d(10_000, 12)], "month")).toBeNull();
    expect(offerItemsRules([f(100_000), d(10_000, 13)], "month")).toBe("intro_periods");
    expect(offerItemsRules([f(100_000), d(10_000, 4)], "quarter")).toBeNull();
    expect(offerItemsRules([f(100_000), d(10_000, 5)], "quarter")).toBe("intro_periods");
  });
  it("periods solo en un descuento y el descuento de cantidad 1", () => {
    expect(offerItemsRules([{ ...f(100_000), periods: 2 }], "month")).toBe("periods_only_discount");
    expect(offerItemsRules([f(100_000), { ...d(10), quantity: 2 }], "one_off")).toBe("discount_quantity");
  });
});

describe("vista previa del formulario y formulario guardado", () => {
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

  it("la vista previa de un descuento porcentual coincide con lo que guarda la acción (misma cifra, sin tocar suplidos)", () => {
    const v = form({ discount_mode: "percent", discount_value: "10" });
    const p = previewOffer(v);
    const r = parseOfferForm(v, { recurringOpen: false });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(offerTotalCents(r.input.items!)).toBe(p.totals.netFeesCents);
    expect(p.totals).toMatchObject({ feesCents: 150_000, discountCents: 15_000, netFeesCents: 135_000, suplidosCents: 3_000 });
  });

  it("guardar y volver a abrir un borrador deja el mismo formulario (suplido, descuento y precio de entrada)", () => {
    const v = form({ discount_mode: "percent", discount_value: "10" });
    const r = parseOfferForm(v, { recurringOpen: false });
    if (!r.ok) throw new Error("no ok");
    const back = itemsToFormValues(r.input.items!);
    expect(back.items.map((i) => [i.description, i.price, i.kind])).toEqual([["NIF y alta en IVA", "900,00", "fee"], ["Alta en el ROI", "600,00", "fee"], ["Certificado de la FNMT", "30,00", "suplido"]]);
    // Un porcentaje vuelve como porcentaje (no como importe fijo con un «(10 %)» que se quedaría desfasado al cambiar los honorarios).
    expect(back).toMatchObject({ lang: "es", discount_mode: "percent", discount_value: "10", discount_label: "", intro_price: "", intro_periods: "" });
    const again = parseOfferForm({ ...v, ...back, billing_interval: "one_off" }, { recurringOpen: false });
    expect(again.ok && again.input.items).toEqual(r.input.items);
    // Cambiar un honorario tras reabrir recalcula el descuento y su texto sigue diciendo el porcentaje real.
    const edited = parseOfferForm({ ...v, ...back, billing_interval: "one_off", items: back.items.map((i, n) => (n === 0 ? { ...i, price: "1.000" } : i)) }, { recurringOpen: false });
    expect(edited.ok && edited.input.items!.at(-1)).toMatchObject({ description: "Descuento del paquete (10 %)", unit_amount_cents: 16_000 });

    const month = parseOfferForm({ ...form(), billing_interval: "month", intro_price: "50", intro_periods: "3", items: [{ description: "Cuota", quantity: "1", price: "100", kind: "fee" }] }, { recurringOpen: true });
    if (!month.ok) throw new Error("no ok");
    expect(month.input.items![1]).toMatchObject({ kind: "discount", unit_amount_cents: 5_000, periods: 3 });
    expect(itemsToFormValues(month.input.items!)).toMatchObject({ intro_price: "50,00", intro_periods: "3", discount_mode: "" });
  });
});

describe("editar una oferta guardada: porcentaje e idioma", () => {
  const stored = (description: string, cents: number) => [
    { description: "Alta", quantity: 1, unit_amount_cents: 100_000 },
    { description, quantity: 1, unit_amount_cents: cents, kind: "discount" as const },
  ];
  it("un descuento con texto por defecto y el importe exacto de ese porcentaje vuelve como porcentaje (y en inglés, en inglés)", () => {
    expect(itemsToFormValues(stored("Descuento del paquete (12,5 %)", 12_500))).toMatchObject({ lang: "es", discount_mode: "percent", discount_value: "12,5", discount_label: "" });
    expect(itemsToFormValues(stored("Package discount (10%)", 10_000))).toMatchObject({ lang: "en", discount_mode: "percent", discount_value: "10", discount_label: "" });
  });
  it("si el importe no es ese porcentaje, o el texto es propio, vuelve como importe fijo con su texto", () => {
    expect(itemsToFormValues(stored("Descuento del paquete (10 %)", 9_000))).toMatchObject({ discount_mode: "fixed", discount_value: "90,00", discount_label: "Descuento del paquete (10 %)" });
    expect(itemsToFormValues(stored("Cliente recurrente", 10_000))).toMatchObject({ lang: "es", discount_mode: "fixed", discount_label: "Cliente recurrente" });
  });
  it("el idioma se infiere del precio de entrada y no se reescribe en español al editar y guardar", () => {
    const month = parseOfferForm({ ...emptyOfferForm(), recipient_email: "ana@acme.test", title: "Plan", lang: "en", billing_interval: "month", intro_price: "50", intro_periods: "3", items: [{ description: "Fee", quantity: "1", price: "100", kind: "fee" }] }, { recurringOpen: true });
    if (!month.ok) throw new Error("no ok");
    const back = itemsToFormValues(month.input.items!);
    expect(back.lang).toBe("en");
    const again = parseOfferForm({ ...emptyOfferForm(), recipient_email: "ana@acme.test", title: "Plan", billing_interval: "month", ...back }, { recurringOpen: true });
    expect(again.ok && again.input.items).toEqual(month.input.items);
  });
  it("sin descuento ni precio de entrada el idioma por defecto es español", () => {
    expect(itemsToFormValues([{ description: "Alta", quantity: 1, unit_amount_cents: 100 }]).lang).toBe("es");
  });
});

describe("primer cobro con precio de entrada", () => {
  it("lo que se paga al aceptar es la cuota REDUCIDA con su IVA; el total con suplidos no mezcla cuota periódica y suplidos pagados una vez", () => {
    const t = computeOfferTotals([fee(10_000), { kind: "discount" as const, quantity: 1, unit_amount_cents: 5_000, periods: 3 }, suplido(2_000)]);
    expect(t).toMatchObject({ netFeesCents: 10_000, firstFeesCents: 5_000, vatCents: 1_050, dueNowCents: 6_050, suplidosCents: 2_000 });
  });
  it("sin precio de entrada el primer cobro es la cuota normal", () => {
    expect(computeOfferTotals([fee(10_000)])).toMatchObject({ firstFeesCents: 10_000, dueNowCents: 12_100 });
  });
});

describe("tope de los honorarios BRUTOS (antes del descuento)", () => {
  it("offerItemsRules rechaza honorarios brutos por encima del tope aunque el descuento deje el cobrado dentro", () => {
    const items = [
      { description: "A", quantity: 1, unit_amount_cents: 99_999_999 },
      { description: "B", quantity: 1, unit_amount_cents: 99_999_999 },
      { description: "Descuento", quantity: 1, unit_amount_cents: 99_999_999, kind: "discount" as const },
    ];
    expect(offerTotalCents(items)).toBe(99_999_999);
    expect(offerItemsRules(items, "one_off")).toBe("fees_too_large");
    expect(offerItemsRules([items[0]!, { ...items[2]!, unit_amount_cents: 1_000 }], "one_off")).toBeNull();
  });
});
