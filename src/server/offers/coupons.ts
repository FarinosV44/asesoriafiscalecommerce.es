import type Stripe from "stripe";
import { OfferCheckoutError, type OfferCouponSpec } from "./checkout-params";

/**
 * Cupones de Stripe de una oferta (descuento de paquete o precio de entrada, D-089). `buildOfferCheckout` devuelve los `coupons` que la sesión
 * necesita y quien abre la sesión los asegura AQUÍ antes de llamar a `checkout.sessions.create`: el id es determinista
 * (`ecc-offer-<id>-pkg|intro`), así que repetir la llamada es seguro (idempotente) y dos clics a la vez acaban con el mismo cupón.
 *
 * Interfaz mínima de Stripe (`CouponsApi`) para poder probarlo con un doble sin red y sin claves: en las pruebas NUNCA se llama a Stripe.
 * El cupón existente se COMPRUEBA y solo se acepta si su importe, su moneda y su duración coinciden (y sigue siendo válido): si alguien lo cambió o es de otra oferta, no se usa (`OfferCheckoutError("coupon")`). Los cupones no llevan `max_redemptions` (ver `offerCouponSpecs`).
 */
export interface CouponsApi {
  retrieve(id: string): Promise<Pick<Stripe.Coupon, "id" | "amount_off" | "currency" | "duration" | "duration_in_months" | "valid">>;
  create(params: Stripe.CouponCreateParams, options?: { idempotencyKey?: string }): Promise<unknown>;
}

const isMissing = (e: unknown): boolean => typeof e === "object" && e !== null && (e as { code?: unknown }).code === "resource_missing";
const isExists = (e: unknown): boolean => typeof e === "object" && e !== null && (e as { code?: unknown }).code === "resource_already_exists";

function matches(have: Awaited<ReturnType<CouponsApi["retrieve"]>>, want: Stripe.CouponCreateParams): boolean {
  return (
    have.valid !== false &&
    have.amount_off === (want.amount_off ?? null) &&
    (have.currency ?? "").toLowerCase() === (want.currency ?? "").toLowerCase() &&
    have.duration === (want.duration ?? "once") &&
    (have.duration_in_months ?? null) === (want.duration_in_months ?? null)
  );
}

/** Crea los cupones que falten y comprueba los que ya existen. Lanza `OfferCheckoutError("coupon")` si alguno no coincide o no se puede asegurar. */
export async function ensureOfferCoupons(api: CouponsApi, specs: readonly OfferCouponSpec[]): Promise<void> {
  for (const spec of specs) {
    let existing: Awaited<ReturnType<CouponsApi["retrieve"]>> | null = null;
    try {
      existing = await api.retrieve(spec.id);
    } catch (e) {
      if (!isMissing(e)) throw new OfferCheckoutError("coupon");
    }
    if (existing === null) {
      try {
        await api.create(spec.params, { idempotencyKey: `ecc-offer-coupon-${spec.id}` });
        continue;
      } catch (e) {
        // Otra petición lo creó entre medias: se comprueba abajo.
        if (!isExists(e)) throw new OfferCheckoutError("coupon");
        try {
          existing = await api.retrieve(spec.id);
        } catch {
          throw new OfferCheckoutError("coupon");
        }
      }
    }
    if (!matches(existing, spec.params)) throw new OfferCheckoutError("coupon");
  }
}
