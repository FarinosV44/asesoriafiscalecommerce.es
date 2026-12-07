import { createHmac, timingSafeEqual } from "node:crypto";
import { SECOND_STEP_COOKIE } from "@/lib/auth/second-step-cookie";

/**
 * Contraseña de emergencia del backoffice (D-085; portada de Asesoría Fiscal Digital): una vía fuera de banda para el paso
 * del segundo factor de /admin cuando no se puede usar el TOTP. Sustituye SOLO ese paso, nunca el inicio de sesión: quien la
 * usa ya tiene sesión válida de un administrador activo, con correo confirmado y, si hay lista, autorizado por ADMIN_EMAILS.
 *
 * - El secreto vive solo en ADMIN_BACKUP_PASSWORD (servidor; no va al cliente, a los registros ni al bundle).
 *   Con menos de 16 caracteres, o sin clave HMAC, la opción NO existe.
 * - Clave HMAC: ADMIN_BACKUP_HMAC_KEY (≥ 32 caracteres) o, si falta, derivada de SUPABASE_SERVICE_ROLE_KEY. Con ella se
 *   comparan las contraseñas (HMAC de ambos lados + timingSafeEqual: tiempo constante y sin revelar la longitud) y se
 *   firma la cookie.
 * - Cookie propia: httpOnly, Secure, SameSite=Strict, path=/admin, ligada al user_id, a la sesión de Supabase (session_id verificado) y a la contraseña vigente
 *   (cambiar la variable invalida las cookies emitidas) y con caducidad corta (4 h, tope 12 h).
 * Puro (sin Next ni Supabase): lo prueban tests/unit/admin-backup.test.ts y admin-access.test.ts. Las funciones reciben
 * `env` para poder probarlas. La comprobación de origen es la de src/lib/security/same-origin.ts (no se duplica aquí).
 */
/** Variables de entorno (process.env o un objeto de prueba). Solo se leen ADMIN_BACKUP_PASSWORD, ADMIN_BACKUP_HMAC_KEY y SUPABASE_SERVICE_ROLE_KEY. */
export type BackupEnv = Record<string, string | undefined>;

export const BACKUP_COOKIE = SECOND_STEP_COOKIE;
export const BACKUP_MIN_LENGTH = 16;
export const BACKUP_COOKIE_TTL_S = 4 * 60 * 60;
/** Tope absoluto de la caducidad aceptada al verificar (≤ 12 h), aunque la cookie diga otra cosa. */
export const BACKUP_COOKIE_MAX_S = 12 * 60 * 60;

/** Identificador de sesión de Supabase (UUID en la práctica): sin puntos, para no romper el formato de la cookie. */
const SESSION_ID = /^[A-Za-z0-9-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const mac = (key: Buffer | string, data: string) => createHmac("sha256", key).update(data).digest();

/** Clave de trabajo, o null si no hay material para derivarla. */
function workingKey(env: BackupEnv): Buffer | null {
  // La clave de servicio se nombra aquí SOLO como material para derivar la clave HMAC (un HMAC con etiqueta propia no la revela): este módulo
  // nunca crea un cliente de Supabase ni la envía a ninguna parte (tests/unit/admin-surface.test.ts, SERVICE_KEY_MENTIONS).
  const { ADMIN_BACKUP_HMAC_KEY: explicit, SUPABASE_SERVICE_ROLE_KEY: service } = env;
  if (explicit && explicit.length >= 32) return mac(explicit, "ecc-admin-backup/key/v1");
  if (service && service.length >= 20) return mac(service, "ecc-admin-backup/derived-key/v1");
  return null;
}

export function backupPasswordConfigured(env: BackupEnv): boolean {
  return typeof env.ADMIN_BACKUP_PASSWORD === "string" && env.ADMIN_BACKUP_PASSWORD.length >= BACKUP_MIN_LENGTH && workingKey(env) !== null;
}

/** Comparación en tiempo constante y sin revelar la longitud (se comparan los HMAC de ambas). */
export function checkBackupPassword(given: unknown, env: BackupEnv): boolean {
  const key = workingKey(env);
  if (!backupPasswordConfigured(env) || !key || typeof given !== "string" || given.length === 0 || given.length > 512) return false;
  return timingSafeEqual(mac(key, `cmp|${given}`), mac(key, `cmp|${env.ADMIN_BACKUP_PASSWORD}`));
}

/** Huella de la contraseña vigente: cambiarla invalida las cookies ya emitidas. */
const fingerprint = (key: Buffer, env: BackupEnv) => mac(key, `fp|${env.ADMIN_BACKUP_PASSWORD}`).toString("hex").slice(0, 16);

function signature(key: Buffer, userId: string, sessionId: string, exp: number, fp: string): string {
  return mac(key, `cookie|v2|${userId}|${sessionId}|${exp}|${fp}`).toString("base64url");
}

/**
 * Valor de la cookie: `v2.<user_id>.<session_id>.<caducidad>.<firma>`. Null si la opción no está configurada o falta el id de sesión.
 * `sessionId` es el `session_id` de las claims VERIFICADAS de Supabase: cada inicio de sesión tiene uno nuevo (los refrescos lo conservan),
 * así que la cookie no sobrevive a cerrar sesión ni se puede reutilizar desde otra sesión de la misma persona.
 */
export function signBackupCookie(userId: string, sessionId: string | null | undefined, env: BackupEnv, nowSec: number, ttlS = BACKUP_COOKIE_TTL_S): string | null {
  const key = workingKey(env);
  if (!key || !backupPasswordConfigured(env) || !UUID.test(userId) || !SESSION_ID.test(sessionId ?? "")) return null;
  const exp = nowSec + Math.min(ttlS, BACKUP_COOKIE_MAX_S);
  return `v2.${userId.toLowerCase()}.${sessionId}.${exp}.${signature(key, userId.toLowerCase(), sessionId!, exp, fingerprint(key, env))}`;
}

/** ¿Cookie válida PARA ESTE usuario Y ESTA sesión? Rechaza manipulada, de otro usuario o sesión, caducada o con caducidad excesiva. */
export function verifyBackupCookie(value: string | undefined | null, userId: string, sessionId: string | null | undefined, env: BackupEnv, nowSec: number): boolean {
  const key = workingKey(env);
  if (!value || !key || !backupPasswordConfigured(env) || !UUID.test(userId) || !SESSION_ID.test(sessionId ?? "")) return false;
  const parts = value.split(".");
  if (parts.length !== 5 || parts[0] !== "v2") return false;
  const [, uid, sid, expRaw, sig] = parts;
  if (!UUID.test(uid) || uid.toLowerCase() !== userId.toLowerCase() || sid !== sessionId || !/^\d{1,12}$/.test(expRaw)) return false;
  const exp = Number(expRaw);
  if (exp <= nowSec || exp > nowSec + BACKUP_COOKIE_MAX_S) return false;
  const expected = Buffer.from(signature(key, uid.toLowerCase(), sid, exp, fingerprint(key, env)));
  const given = Buffer.from(sig);
  return given.length === expected.length && timingSafeEqual(given, expected);
}
