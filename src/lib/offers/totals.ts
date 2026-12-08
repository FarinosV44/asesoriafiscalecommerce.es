/**
 * Cuentas de una oferta (docs/OFFERS.md, D-089). Módulo PURO (sin Next ni E/S): lo usan el formulario del backoffice, la ficha, el correo,
 * el Checkout y las pruebas, de modo que haya UNA sola aritmética. Todo en céntimos enteros, sin coma flotante.
 *
 * Tipos de partida (`kind`; sin tipo = honorario):
 *  - `fee`      honorario de ECC. Suma al importe de la oferta y lleva IVA.
 *  - `suplido`  gasto de terceros (notaría, registro, certificado de la FNMT...). INFORMATIVO: no suma al importe, no se cobra en la
 *               oferta (se factura aparte, al coste, con justificante) y no lleva el IVA de ECC.
 *  - `discount` descuento sobre los HONORARIOS, nunca sobre los suplidos. Sin `periods`: descuento de paquete de un pago único. Con
 *               `periods`: precio reducido de entrada de una cuota (lo que se resta de cada cuota durante esos periodos).
 *
 * El IVA que se enseña es ORIENTATIVO: el del tipo general español sobre los honorarios. El IVA de verdad lo calcula Stripe Tax al
 * pagar con el país y el NIF-IVA del cliente (D-065: inversión del sujeto pasivo en B2B de la UE, sin IVA fuera de la UE).
 */
export type OfferItemKind = "fee" | "suplido" | "discount";
export const OFFER_ITEM_KINDS: readonly OfferItemKind[] = ["fee", "suplido", "discount"];

/** Tipo general del IVA español en puntos básicos (21,00 %). Solo para la cifra orientativa; el cobro real lo fija Stripe Tax. */
export const OFFER_INDICATIVE_VAT_BP = 2100;

/** Máximo de periodos de precio reducido por periodicidad (como mucho 12 meses de descuento). */
export const OFFER_MAX_INTRO_PERIODS: Record<"month" | "quarter", number> = { month: 12, quarter: 4 };

export interface TotalsItem {
  kind?: OfferItemKind | undefined;
  quantity: number;
  unit_amount_cents: number;
  periods?: number | undefined;
}

export interface IntroPricing {
  /** Periodos con precio reducido (meses o trimestres según la periodicidad). */
  periods: number;
  /** Cuota normal (después del precio de entrada), sin IVA. */
  regularCents: number;
  /** Cuota reducida durante los periodos de entrada, sin IVA. */
  reducedCents: number;
  /** Lo que se resta de cada cuota durante la entrada. */
  reductionCents: number;
}

export interface OfferTotals {
  /** Honorarios brutos (antes del descuento). */
  feesCents: number;
  /** Descuento de paquete (pago único); 0 si no hay. */
  discountCents: number;
  /** Honorarios menos el descuento: lo que cobra la oferta sin IVA (= `amount_cents`). */
  netFeesCents: number;
  vatRateBp: number;
  /** Honorarios del primer cobro sin IVA: `netFeesCents`, o la cuota reducida si hay precio de entrada. */
  firstFeesCents: number;
  /** IVA orientativo sobre `firstFeesCents` (nunca sobre los suplidos). */
  vatCents: number;
  /** Primer cobro con IVA orientativo: lo que se paga al aceptar (con precio de entrada, la cuota REDUCIDA). */
  dueNowCents: number;
  /** Suma de los suplidos (estimación, se facturan aparte). */
  suplidosCents: number;
  /**
   * Primer cobro con IVA más suplidos: el coste estimado del primer pago. Solo tiene sentido en un pago único (en una cuota mezclaría un
   * importe periódico con gastos que se pagan una vez): las pantallas no lo enseñan en cuotas.
   */
  grandTotalCents: number;
  /** Precio reducido de entrada de una cuota; null si no hay. */
  intro: IntroPricing | null;
}

export const itemKind = (i: Pick<TotalsItem, "kind">): OfferItemKind => i.kind ?? "fee";
export const lineCents = (i: Pick<TotalsItem, "quantity" | "unit_amount_cents">): number => i.quantity * i.unit_amount_cents;

/** Porcentaje de `cents` en puntos básicos (10 % = 1000), redondeado a la media hacia arriba, solo con enteros. */
export function percentOfCents(cents: number, basisPoints: number): number {
  return Math.floor((cents * basisPoints + 5000) / 10_000);
}

/** IVA orientativo (media hacia arriba) de una base en céntimos. */
export const indicativeVatCents = (netCents: number): number => percentOfCents(netCents, OFFER_INDICATIVE_VAT_BP);

export function computeOfferTotals(items: readonly TotalsItem[]): OfferTotals {
  let fees = 0;
  let suplidos = 0;
  let discount = 0;
  let introReduction = 0;
  let introPeriods = 0;
  for (const i of items) {
    const k = itemKind(i);
    if (k === "fee") fees += lineCents(i);
    else if (k === "suplido") suplidos += lineCents(i);
    else if (i.periods === undefined) discount += lineCents(i);
    else {
      introReduction += lineCents(i);
      introPeriods = i.periods;
    }
  }
  const net = fees - discount;
  const first = introPeriods > 0 ? net - introReduction : net;
  const vat = indicativeVatCents(first);
  return {
    feesCents: fees,
    discountCents: discount,
    netFeesCents: net,
    firstFeesCents: first,
    vatRateBp: OFFER_INDICATIVE_VAT_BP,
    vatCents: vat,
    dueNowCents: first + vat,
    suplidosCents: suplidos,
    grandTotalCents: first + vat + suplidos,
    intro: introPeriods > 0 ? { periods: introPeriods, regularCents: net, reducedCents: net - introReduction, reductionCents: introReduction } : null,
  };
}

/** Importe que cobra la oferta sin IVA (lo que guarda `offers.amount_cents`): honorarios menos el descuento de paquete. */
export const offerChargedCents = (items: readonly TotalsItem[]): number => computeOfferTotals(items).netFeesCents;

/**
 * Meses que dura el cupón repetido de Stripe para N periodos de precio reducido: Stripe cuenta meses, así que un trimestre son tres.
 * Una periodicidad sin precio de entrada (pago único, anual) devuelve null.
 */
export function introDurationMonths(interval: string, periods: number): number | null {
  if (!Number.isInteger(periods) || periods < 1) return null;
  if (interval === "month" && periods <= OFFER_MAX_INTRO_PERIODS.month) return periods;
  if (interval === "quarter" && periods <= OFFER_MAX_INTRO_PERIODS.quarter) return periods * 3;
  return null;
}

/**
 * Importe sin IVA que el webhook debe pasar a `offer_mark_paid(p_amount_subtotal)` para una sesión de Checkout de esta oferta. Stripe da
 * `amount_subtotal` ANTES de descuentos: en un pago único con descuento de paquete hay que restar `total_details.amount_discount` (el cupón
 * del descuento) para llegar a `amount_cents`; en una cuota el cupón es solo el precio de entrada, de modo que el subtotal ya es la cuota normal.
 */
export function expectedPaidSubtotalCents(interval: string, session: { amount_subtotal: number | null; total_details?: { amount_discount?: number | null } | null }): number | null {
  if (session.amount_subtotal === null || !Number.isSafeInteger(session.amount_subtotal)) return null;
  if (interval !== "one_off") return session.amount_subtotal;
  const discount = session.total_details?.amount_discount ?? 0;
  return Number.isSafeInteger(discount) && discount >= 0 ? session.amount_subtotal - discount : null;
}
