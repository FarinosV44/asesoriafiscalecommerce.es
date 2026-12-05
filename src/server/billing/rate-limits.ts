import { allow } from "@/lib/leads/rate-limit";

/**
 * Tope por usuario de las acciones de cobro (S4): cada llamada de Checkout o portal crea objetos en Stripe y gasta cuota de la API.
 * Memoria de la instancia (src/lib/leads/rate-limit.ts), suficiente contra un bucle o un doble clic repetido; el tope duro lo pone
 * Stripe. Va aparte de actions.ts porque un fichero "use server" solo puede exportar funciones asíncronas.
 */
export const BILLING_WINDOW_MS = 10 * 60_000;
export const BILLING_LIMITS = { checkout: 8, portal: 12, service: 8, cancel: 6, change: 8, preview: 20 } as const;

/** true = este usuario ha agotado su cupo de esta acción en la ventana (la llamada cuenta como uso). */
export const billingLimited = (kind: keyof typeof BILLING_LIMITS, userId: string): boolean =>
  !allow(`billing:${kind}:${userId}`, BILLING_LIMITS[kind], BILLING_WINDOW_MS);
