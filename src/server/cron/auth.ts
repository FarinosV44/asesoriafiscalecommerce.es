import { createHash, timingSafeEqual } from "node:crypto";

/** Longitud mínima del secreto de las tareas programadas: por debajo, la ruta responde 401 a todos. */
export const CRON_SECRET_MIN_LENGTH = 24;

const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();

/**
 * ¿La cabecera `Authorization: Bearer <secreto>` trae exactamente el secreto de las tareas programadas (CRON_SECRET)?
 * Sin secreto configurado o de menos de 24 caracteres devuelve siempre false (falla cerrado: una variable vacía o de prueba
 * nunca abre la ruta). Compara resúmenes SHA-256 de longitud fija con timingSafeEqual, así que el tiempo no revela ni el
 * largo ni cuánto coincide.
 */
export function cronAuthorised(authorization: string | null | undefined, secret: string | undefined): boolean {
  if (!secret || secret.length < CRON_SECRET_MIN_LENGTH) return false;
  const m = /^Bearer +(\S+)$/i.exec((authorization ?? "").trim());
  if (!m) return false;
  return timingSafeEqual(digest(m[1]), digest(secret));
}
