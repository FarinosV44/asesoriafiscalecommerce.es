import "server-only";
import Stripe from "stripe";

/**
 * Cliente de Stripe (instancia, nunca clave global). Cuenta Stripe PROPIA de ECC (PRAETORIA SL, D-045, D-054): nunca la de
 * Asesoría Fiscal Digital. En producción la clave debe ser una restringida (rk_live_...) con permisos mínimos (docs/BILLING.md).
 */
let client: Stripe | null = null;

export function stripe(): Stripe | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  client ??= new Stripe(key, {
    appInfo: { name: "european-commerce-compliance", url: "https://asesoriafiscalecommerce.es" },
    maxNetworkRetries: 2,
    timeout: 20_000,
  });
  return client;
}

/** El cobro solo se abre cuando el titular lo activa: BILLING_ENABLED=true y clave configurada. Apagado por defecto. */
export function billingEnabled(): boolean {
  return process.env.BILLING_ENABLED === "true" && Boolean(process.env.STRIPE_SECRET_KEY);
}
