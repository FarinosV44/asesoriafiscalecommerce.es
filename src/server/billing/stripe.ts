import "server-only";
import Stripe from "stripe";
import { FEATURE_BUILT } from "@/content/feature-build";
import { unbuiltControl } from "@/lib/release-gate";

/**
 * Cliente de Stripe (instancia, nunca clave global). Cuenta Stripe PROPIA de ECC (PRAETORIA SL, D-045, D-062): nunca la de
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

/** El titular ha pedido el cobro: BILLING_ENABLED=true y clave configurada. Por sí solo no basta (ver `billingEnabled`). */
export function billingRequested(): boolean {
  return process.env.BILLING_ENABLED === "true" && Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * El cobro solo se abre cuando el titular lo activa Y todas las funciones de Control están construidas (D-070: es imposible
 * vender Control con funciones anunciadas sin construir). Aplica a todo cobro de la plataforma, también los de servicios.
 */
export function billingEnabled(built: Readonly<Record<string, boolean>> = FEATURE_BUILT): boolean {
  return billingRequested() && unbuiltControl(built).length === 0;
}
