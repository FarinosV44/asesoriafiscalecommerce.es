import { allow } from "@/lib/leads/rate-limit";

/**
 * Tope por administrador de las acciones de /admin/ofertas/ (memoria de la instancia, src/lib/leads/rate-limit.ts): suficiente contra
 * un bucle, un doble clic repetido o una sesión robada que intentara usar el panel como lanzador de correo o de devoluciones; el tope
 * duro de los correos lo pone email_log_claim (OFFER_EMAIL_DAILY_MAX) y el de Stripe, su propia cuota. Va aparte de las acciones
 * porque un fichero "use server" solo puede exportar funciones asíncronas.
 */
export const OFFER_WINDOW_MS = 10 * 60_000;
/** `send`: enviar o reenviar (cada uno manda un correo); `write`: crear y editar; `stripe`: cancelar, rechazar y cancelar cuotas (llaman a Stripe); `erase`: anonimizar. */
export const OFFER_LIMITS = { send: 20, write: 60, stripe: 30, erase: 30 } as const;

/** true = este administrador ha agotado su cupo de esta acción en la ventana (la llamada cuenta como uso). */
export const offerLimited = (kind: keyof typeof OFFER_LIMITS, adminId: string, now = Date.now()): boolean =>
  !allow(`offers:${kind}:${adminId}`, OFFER_LIMITS[kind], OFFER_WINDOW_MS, now);
