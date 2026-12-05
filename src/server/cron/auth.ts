import { createHash, timingSafeEqual } from "node:crypto";

/** Longitud mínima del secreto de las tareas programadas: por debajo, la ruta responde 401 a todos. */
export const CRON_SECRET_MIN_LENGTH = 24;

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * Secreto utilizable o null. Se recortan los espacios de los extremos (un salto de línea al pegar en el panel del servidor es
 * el fallo más habitual); un secreto con espacios o saltos DENTRO se rechaza (nunca podría llegar intacto en la cabecera
 * `Authorization: Bearer`), y también el de menos de 24 caracteres tras recortar. Falla cerrado: sin secreto válido, la ruta
 * no autoriza a nadie. Genera uno con `openssl rand -hex 32`.
 */
export function normalizeCronSecret(secret: string | undefined): string | null {
  const s = (secret ?? "").trim();
  if (s.length < CRON_SECRET_MIN_LENGTH || /\s/.test(s)) return null;
  return s;
}

/** ¿Hay un CRON_SECRET válido configurado? Para el estado de /api/health (booleano, nunca el valor). */
export const cronSecretConfigured = (secret: string | undefined): boolean => normalizeCronSecret(secret) !== null;

/**
 * ¿La cabecera `Authorization: Bearer <secreto>` trae exactamente el secreto de las tareas programadas (CRON_SECRET)?
 * Sin secreto válido (ausente, de menos de 24 caracteres o con espacios internos) devuelve siempre false (falla cerrado: una
 * variable vacía o de prueba nunca abre la ruta). Compara resúmenes SHA-256 de longitud fija con timingSafeEqual, así que el
 * tiempo no revela ni el largo ni cuánto coincide.
 */
export function cronAuthorised(authorization: string | null | undefined, secret: string | undefined): boolean {
  const valid = normalizeCronSecret(secret);
  if (!valid) return false;
  const m = /^Bearer +(\S+)$/i.exec((authorization ?? "").trim());
  if (!m) return false;
  return timingSafeEqual(digest(m[1]), digest(valid));
}
