/**
 * Protección del propio servidor frente al VIES (D-097): tope de consultas simultáneas y «cortacircuitos». Estado en memoria del proceso
 * (el mismo patrón que los límites de `src/lib/leads/rate-limit.ts`: con varias instancias, cada una lleva el suyo, y el tope real de la
 * Comisión se respeta de sobra con 3 por instancia).
 *
 *  - Tope de 3 consultas simultáneas del comprobador público: por encima, la petición responde «ocupado» SIN llamar al VIES. El VIES limita
 *    las consultas simultáneas por origen (`GLOBAL_MAX_CONCURRENT_REQ`); un pico de visitantes no debe agotarlas.
 *  - Cortacircuitos: si el VIES contesta que nos bloquea (`IP_BLOCKED`) o que se saturó globalmente (`GLOBAL_MAX_CONCURRENT_REQ*`), el
 *    comprobador público se pausa 10 minutos. Así la IP de salida del servidor no sigue pidiendo mientras está bloqueada, y la tarea
 *    diaria de la Vigilancia VIES (que sale por la misma IP) no encuentra el bloqueo prolongado por los visitantes.
 */
export const MAX_CONCURRENT = 3;
export const BREAKER_MS = 10 * 60_000;

let inFlight = 0;
let openUntil = 0;

/** ¿Está pausado el comprobador? */
export const breakerOpen = (now: number): boolean => now < openUntil;

/** Pausa 10 minutos desde `now` (si ya estaba pausado, no acorta la pausa). */
export function tripBreaker(now: number): void {
  openUntil = Math.max(openUntil, now + BREAKER_MS);
}

/** Segundos que faltan para reabrir (para `retry-after`). */
export const breakerSecondsLeft = (now: number): number => Math.max(1, Math.ceil((openUntil - now) / 1000));

/** Reserva un hueco de consulta; false si ya hay `MAX_CONCURRENT` en curso. Quien recibe true debe llamar a `leave()` siempre. */
export function enter(): boolean {
  if (inFlight >= MAX_CONCURRENT) return false;
  inFlight++;
  return true;
}
export function leave(): void {
  inFlight = Math.max(0, inFlight - 1);
}

/** Solo para pruebas. */
export function resetViesGuards(): void {
  inFlight = 0;
  openUntil = 0;
}
