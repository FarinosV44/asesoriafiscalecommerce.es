import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Enlaces secretos de un solo propósito (ofertas personalizadas; las invitaciones de usuarios de TEAM reutilizan este módulo).
 *
 * - El token son 32 bytes aleatorios del sistema (256 bits) en base64url, sin relleno: 43 caracteres. Es una credencial: quien
 *   lo tiene entra. Se entrega UNA vez (en el enlace del correo) y nunca se guarda ni se registra.
 * - En la base solo se guarda su sha256 en hexadecimal (64 caracteres). Con 256 bits de entropía basta un hash rápido (no hace
 *   falta sal ni un KDF lento), y una fuga de la tabla no permite reconstruir ningún enlace.
 * - Para comparar dos huellas se usa una comparación de tiempo constante. La búsqueda en la base va por igualdad de la huella
 *   (índice único), lo que tampoco filtra el token: lo que se compara es un hash.
 * - El token NO viaja en `?next=` ni en logs: quien lo reciba en una ruta lo cambia por una cookie httpOnly corta (docs/OFFERS.md).
 */
export const LINK_TOKEN_BYTES = 32;
/** Longitud del token en base64url sin relleno: ceil(32 * 4 / 3). */
export const LINK_TOKEN_LENGTH = 43;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const HASH_RE = /^[0-9a-f]{64}$/;

export interface LinkToken {
  /** El secreto que va en el enlace. No se guarda. */
  token: string;
  /** sha256 en hexadecimal: lo único que se guarda. */
  hash: string;
}

/** ¿Tiene la forma de un token generado por nosotros? Descarta basura antes de tocar la base de datos. */
export const isWellFormedLinkToken = (value: unknown): value is string => typeof value === "string" && TOKEN_RE.test(value);

/** ¿Tiene la forma de una huella sha256 en hexadecimal minúscula? */
export const isLinkTokenHash = (value: unknown): value is string => typeof value === "string" && HASH_RE.test(value);

/** Huella (sha256 hex) de un token. Lanza si no tiene la forma esperada: nunca se hashea una entrada arbitraria. */
export function hashLinkToken(token: string): string {
  if (!isWellFormedLinkToken(token)) throw new Error("link_token_malformed");
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Token nuevo. `random` es inyectable solo para las pruebas (por defecto, el generador del sistema). */
export function generateLinkToken(random: (size: number) => Buffer = randomBytes): LinkToken {
  const bytes = random(LINK_TOKEN_BYTES);
  if (bytes.length !== LINK_TOKEN_BYTES) throw new Error("link_token_entropy");
  const token = bytes.toString("base64url");
  return { token, hash: hashLinkToken(token) };
}

/** Compara dos huellas en tiempo constante. Falso si alguna no es una huella válida o no coinciden. */
export function linkTokenHashesEqual(a: unknown, b: unknown): boolean {
  if (!isLinkTokenHash(a) || !isLinkTokenHash(b)) return false;
  return timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));
}

/** ¿El token presentado corresponde a esta huella guardada? Tiempo constante; falso ante un token mal formado. */
export function verifyLinkToken(token: unknown, storedHash: unknown): boolean {
  if (!isWellFormedLinkToken(token)) return false;
  return linkTokenHashesEqual(hashLinkToken(token), storedHash);
}
