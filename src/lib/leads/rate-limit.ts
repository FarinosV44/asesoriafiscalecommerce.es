/**
 * Límite de uso en memoria, por instancia: suficiente para frenar envíos masivos desde una IP. Ventana fija por clave
 * (contador y fin de ventana): cada llamada cuesta O(1). El mapa tiene un tope duro de claves y desaloja las más antiguas,
 * y las caducadas se barren como mucho una vez por minuto, para que muchas IP distintas no puedan agotar la memoria
 * ni alargar cada llamada. Las claves llevan prefijo de uso (`lead:`, `mcp:`, `mcp-day:`, `mcp-link:`).
 */
type Entry = { count: number; resetAt: number };
const hits = new Map<string, Entry>();

export const MAX_KEYS = 50_000;
const SWEEP_EVERY_MS = 60_000;
let lastSweep = 0;

/** `false` = límite excedido en la ventana actual. */
export function allow(key: string, max = 5, windowMs = 10 * 60_000, now = Date.now()): boolean {
  if (now - lastSweep >= SWEEP_EVERY_MS) sweep(now);
  const e = hits.get(key);
  if (!e || now >= e.resetAt) {
    if (!e && hits.size >= MAX_KEYS) evictOldest();
    // Se reinserta para que el orden del mapa sea el de la última ventana abierta (la más antigua, primero).
    hits.delete(key);
    hits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (e.count >= max) return false;
  e.count++;
  return true;
}

/**
 * ¿Ya se ha agotado el cupo de esta clave en la ventana actual? No cuenta como uso: sirve para bloquear antes de
 * comprobar algo (p. ej. una contraseña) y anotar con `allow` solo los fallos.
 */
export function exhausted(key: string, max: number, now = Date.now()): boolean {
  const e = hits.get(key);
  return !!e && now < e.resetAt && e.count >= max;
}

function sweep(now: number) {
  lastSweep = now;
  for (const [key, e] of hits) if (now >= e.resetAt) hits.delete(key);
}

function evictOldest() {
  const oldest = hits.keys().next();
  if (!oldest.done) hits.delete(oldest.value);
}

/** Solo para pruebas: número de claves guardadas. */
export const rateLimitSize = () => hits.size;
