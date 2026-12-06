import { createHmac, randomBytes } from "node:crypto";
import { generateLinkToken, isWellFormedLinkToken, type LinkToken } from "@/lib/security/link-token";

/**
 * Huella de los enlaces de invitación: HMAC-SHA256 con un secreto del SERVIDOR (`TEAM_INVITE_TOKEN_SECRET`), no un sha256 sin clave.
 *
 * Por qué: `team_invite` la puede llamar una persona autenticada directamente (con su JWT) y la base acepta la huella que le llegue.
 * Con un sha256 sin clave, quien llama podría mandar sha256(un token que ya conoce) y dejar una invitación cuyo enlace funciona sin que
 * pase por el correo ni por nuestro registro de envíos. Con HMAC la huella que guarda la base solo corresponde a un enlace utilizable
 * si la calculó este servidor: lo que mande un cliente nunca coincide con la huella de ningún token (no puede calcularla sin el
 * secreto). La base sigue siendo la puerta (topes, plazas, roles); esto solo cierra el enlace plantado.
 *
 * Operación: el secreto es obligatorio en producción (32 caracteres o más; falla cerrado: sin él no se invita, ni se acepta, ni se
 * consulta). Cambiarlo invalida las invitaciones pendientes (hay que reenviarlas): es el comportamiento buscado si se filtrara.
 * Fuera de producción hay un secreto de desarrollo para que las pruebas y el entorno local funcionen sin configurar nada.
 */
export const TEAM_INVITE_SECRET_ENV = "TEAM_INVITE_TOKEN_SECRET";
const DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000";
const MIN_SECRET_LENGTH = 32;

function secretFrom(env: NodeJS.ProcessEnv): string {
  const configured = env[TEAM_INVITE_SECRET_ENV];
  if (env.NODE_ENV === "production") {
    if (!configured || configured.length < MIN_SECRET_LENGTH) throw new Error("team_invite_secret_missing");
    return configured;
  }
  return configured && configured.length >= MIN_SECRET_LENGTH ? configured : DEV_SECRET;
}

/** HMAC-SHA256 en hexadecimal (64 caracteres, la forma que exige la base) del token. Lanza si el token no tiene la forma de los nuestros. */
export function teamTokenHash(token: string, env: NodeJS.ProcessEnv = process.env): string {
  if (!isWellFormedLinkToken(token)) throw new Error("link_token_malformed");
  return createHmac("sha256", secretFrom(env)).update(`team-invite:v1:${token}`, "utf8").digest("hex");
}

/** Token nuevo con su huella HMAC. `random` es inyectable solo para las pruebas. */
export function newTeamToken(random: (size: number) => Buffer = randomBytes): LinkToken {
  const { token } = generateLinkToken(random);
  return { token, hash: teamTokenHash(token) };
}
