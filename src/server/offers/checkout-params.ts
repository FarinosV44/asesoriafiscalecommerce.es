import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { site } from "@/content/site";
import { checkoutWindow, type CheckoutLocale } from "@/server/billing/checkout";
import { OFFER_MAX_AMOUNT_CENTS, OFFER_MAX_UNIT_CENTS, offerTotalCents, type OfferInterval, type OfferItem } from "./schema";

/**
 * Parámetros de Stripe Checkout de una oferta aceptada (D-045, D-062, docs/OFFERS.md). FUNCIÓN PURA: no llama a Stripe, no lee la
 * base ni el reloj (la hora llega como argumento). El importe sale del servidor (la oferta congelada y aceptada), nunca del cliente,
 * y se enseña SIN IVA (`tax_behavior: exclusive`): el IVA lo calcula Stripe Tax con el país y el NIF-IVA del cliente.
 *
 *  - Pago único (`one_off`): modo `payment`, una línea por partida, con factura.
 *  - Recurrente (`month`, `quarter`, `year`): modo `subscription`, una línea recurrente por partida con `price_data` (sin Prices
 *    creados de antemano; trimestre = cada 3 meses). No lleva `ecc_plan`: no es una suscripción del plan Control.
 *  - `metadata.ecc_offer_id` en la sesión, en el PaymentIntent y en la suscripción: el webhook enruta por ella. Pagar NO activa el
 *    encargo ni el plan; el personal lo hace al aceptar el encargo, y si no lo acepta se devuelve íntegro (D-045). Las cuotas
 *    recurrentes de una oferta solo se cancelan a través de ECC (el portal de Stripe no lo permite).
 *  - Clave de idempotencia con el mismo esquema que `createServiceCheckout` (U7): oferta, sesión previa, ventana de 30 minutos e
 *    idioma = la misma petición, de modo que dos clics simultáneos obtienen la misma sesión.
 */
export const OFFER_METADATA_KEY = "ecc_offer_id";

/**
 * Puerta de las cuotas recurrentes: una oferta mensual, trimestral o anual solo se cobra con el portal de clientes de Stripe SIN la
 * baja de suscripción (la cuota se cierra a través de ECC, D-045). Esa configuración es de la unidad PLANUI (`scripts/stripe-setup.mjs`
 * con `subscription_cancel` desactivado y comprobación en ejecución); hasta que esté integrada y aplicada en la cuenta de Stripe, esta
 * constante es `false` y `buildOfferCheckout` rechaza cualquier periodicidad que no sea `one_off`. Pasarla a `true` exige además que
 * el script de Stripe desactive `subscription_cancel` (lo comprueba tests/unit/offers-checkout-params.test.ts).
 */
export const OFFER_RECURRING_PORTAL_READY = false;

export interface OfferForCheckout {
  id: string;
  reference: string;
  title: string;
  items: readonly OfferItem[];
  amount_cents: number;
  currency: string;
  billing_interval: OfferInterval;
  terms_version: string;
}

export interface OfferCheckoutInput {
  offer: OfferForCheckout;
  /** Quien paga (la cuenta que aceptó). */
  userId: string;
  /** Cliente de Stripe de esa cuenta (ensureCustomer). */
  customer: string;
  locale: CheckoutLocale;
  /** Reloj inyectado: fija la ventana de la clave y la caducidad de la sesión. */
  now: Date;
  /** Sesión que la oferta ya tenía guardada (o null): forma parte de la clave. */
  previousSessionId: string | null;
}

export class OfferCheckoutError extends Error {
  constructor(readonly code: "amount" | "currency" | "items" | "interval" | "portal") {
    super(`offer_checkout_${code}`);
  }
}

const TEXT = {
  es: {
    pay: "Pagar no inicia el encargo: queda sujeto a que lo aceptemos. Si no lo aceptamos, te devolvemos el importe íntegro. Importe sin IVA; el IVA se calcula con tus datos de facturación.",
    subscribe:
      "Pagar no inicia el encargo: queda sujeto a que lo aceptemos. Si no lo aceptamos, te devolvemos el importe íntegro. La cuota se renueva hasta que se cierre el encargo y solo se cancela a través de ECC. Importe sin IVA; el IVA se calcula con tus datos de facturación.",
  },
  en: {
    pay: "Paying does not start the engagement: it is subject to us accepting it. If we do not accept it, we refund the full amount. Price excludes VAT; VAT is calculated from your billing details.",
    subscribe:
      "Paying does not start the engagement: it is subject to us accepting it. If we do not accept it, we refund the full amount. The fee renews until the engagement ends and can only be cancelled through ECC. Price excludes VAT; VAT is calculated from your billing details.",
  },
} as const;

/** Periodicidad de Stripe de cada intervalo de la oferta (el trimestre es un mes por tres). */
const RECURRING: Record<Exclude<OfferInterval, "one_off">, { interval: "month" | "year"; interval_count: number }> = {
  month: { interval: "month", interval_count: 1 },
  quarter: { interval: "month", interval_count: 3 },
  year: { interval: "year", interval_count: 1 },
};

/**
 * La sesión previa va en la clave tal cual si es corta (como en U7: `ecc-svc-…-<sesión previa>-…`) y con su sha256 si es larga:
 * Stripe admite 255 caracteres como máximo y un id de sesión puede tener hasta 215.
 */
function previousPart(previous: string | null): string {
  if (previous === null) return "first";
  return previous.length <= 80 ? previous : `h${createHash("sha256").update(previous).digest("hex").slice(0, 40)}`;
}

export function buildOfferCheckout(input: OfferCheckoutInput): { params: Stripe.Checkout.SessionCreateParams; idempotencyKey: string } {
  return buildOfferCheckoutWithPortal(input, OFFER_RECURRING_PORTAL_READY);
}

/**
 * SOLO PARA PRUEBAS: la misma función con la puerta de las cuotas recurrentes como argumento, para comprobar el camino recurrente sin
 * tocar la constante. Nada de src/ la llama (lo vigila tests/unit/offers-checkout-params.test.ts): el tipo de entrada de producción
 * no admite saltarse la puerta.
 */
export function buildOfferCheckoutWithPortal(
  input: OfferCheckoutInput,
  portalWithoutCancel: boolean,
): { params: Stripe.Checkout.SessionCreateParams; idempotencyKey: string } {
  const { offer, userId, customer, locale } = input;
  if (offer.items.some((i) => i.unit_amount_cents > OFFER_MAX_UNIT_CENTS) || offer.amount_cents > OFFER_MAX_AMOUNT_CENTS) throw new OfferCheckoutError("amount");
  if (offer.currency !== "eur") throw new OfferCheckoutError("currency");
  if (offer.items.length < 1 || offer.items.some((i) => !Number.isInteger(i.quantity) || !Number.isInteger(i.unit_amount_cents) || i.quantity < 1 || i.unit_amount_cents < 1)) {
    throw new OfferCheckoutError("items");
  }
  // El total que se cobra es la suma de las partidas y tiene que coincidir con el importe congelado de la oferta.
  if (offerTotalCents(offer.items) !== offer.amount_cents || offer.amount_cents < 1) throw new OfferCheckoutError("amount");
  const recurring = offer.billing_interval === "one_off" ? null : RECURRING[offer.billing_interval];
  if (offer.billing_interval !== "one_off" && !recurring) throw new OfferCheckoutError("interval");
  // Sin el portal de Stripe sin baja de suscripción (PLANUI) una cuota de oferta podría cancelarla el cliente por su cuenta.
  if (recurring && !portalWithoutCancel) throw new OfferCheckoutError("portal");

  // Siempre el origen del sitio (en staging, NEXT_PUBLIC_SITE_URL): las URL de vuelta no se pueden elegir desde fuera.
  const origin = site.url;
  const { bucket, expiresAt } = checkoutWindow(input.now);
  const meta = {
    [OFFER_METADATA_KEY]: offer.id,
    ecc_offer_ref: offer.reference,
    ecc_user_id: userId,
    ecc_terms_version: offer.terms_version,
  };
  const name = `${site.name} · ${offer.reference}`.slice(0, 120);
  const lineItems = offer.items.map((i): Stripe.Checkout.SessionCreateParams.LineItem => ({
    quantity: i.quantity,
    price_data: {
      currency: "eur",
      unit_amount: i.unit_amount_cents,
      tax_behavior: "exclusive",
      product_data: { name: i.description, metadata: { [OFFER_METADATA_KEY]: offer.id } },
      ...(recurring ? { recurring } : {}),
    },
  }));
  const common: Stripe.Checkout.SessionCreateParams = {
    customer,
    client_reference_id: userId,
    line_items: lineItems,
    automatic_tax: { enabled: true },
    tax_id_collection: { enabled: true },
    billing_address_collection: "required",
    customer_update: { name: "auto", address: "auto" },
    locale,
    metadata: meta,
    success_url: `${origin}/oferta/continuar/?pago=ok`,
    cancel_url: `${origin}/oferta/continuar/?pago=cancelado`,
    expires_at: expiresAt,
  };
  const params: Stripe.Checkout.SessionCreateParams = recurring
    ? { ...common, mode: "subscription", subscription_data: { metadata: meta, description: name }, custom_text: { submit: { message: TEXT[locale].subscribe } } }
    : {
        ...common,
        mode: "payment",
        payment_intent_data: { metadata: meta, description: name },
        invoice_creation: { enabled: true, invoice_data: { description: name, metadata: meta } },
        custom_text: { submit: { message: TEXT[locale].pay } },
      };
  return { params, idempotencyKey: `ecc-offer-${offer.id}-${previousPart(input.previousSessionId)}-${bucket}-${locale}` };
}
