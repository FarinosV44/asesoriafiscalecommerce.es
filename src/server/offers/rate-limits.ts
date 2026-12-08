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

/**
 * Página pública de la oferta (O3). Leer con el enlace va con service_role antes de iniciar sesión, así que el limitador va ANTES de la
 * base: 30 por minuto y por IP (`limitIp`: null si la IP no es fiable, y entonces solo manda el tope global) y 600 por minuto en total. Con
 * sesión, el cupo es de la persona (30 por minuto) y no gasta el del anónimo. Mismo criterio que las invitaciones.
 */
export function allowOfferLookup(ip: string | null, now = Date.now()): boolean {
  if (ip && !allow(`offer-lookup:ip:${ip}`, 30, 60_000, now)) return false;
  return allow("offer-lookup:global", 600, 60_000, now);
}
export function allowOfferLookupUser(userId: string, now = Date.now()): boolean {
  return allow(`offer-lookup:user:${userId}`, 30, 60_000, now);
}
/** Aceptar o pagar (POST explícito, con sesión): 10 por minuto y persona. Va antes de leer la cookie y de llamar a la base o a Stripe. */
export function allowOfferAction(userId: string, now = Date.now()): boolean {
  return allow(`offer-action:${userId}`, 10, 60_000, now);
}
/** Marca de «vista» (POST del navegador, sin sesión): 10 por minuto y por IP y 600 en total. */
export function allowOfferViewMark(ip: string | null, now = Date.now()): boolean {
  if (ip && !allow(`offer-view:ip:${ip}`, 10, 60_000, now)) return false;
  return allow("offer-view:global", 600, 60_000, now);
}
