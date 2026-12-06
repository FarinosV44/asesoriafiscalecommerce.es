import { createHmac, randomBytes } from "node:crypto";
import { isProduction } from "@/content/site";
import { isLocalSupabaseUrl } from "@/lib/security/local-supabase";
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
 * Operación: el secreto es obligatorio fuera de development y test (producción y staging incluidos; 32 caracteres o más; falla cerrado: sin él no se invita, ni se acepta, ni se
 * consulta). Cambiarlo invalida las invitaciones pendientes (hay que reenviarlas): es el comportamiento buscado si se filtrara.
 * Solo con NODE_ENV development/test, SITE_ENV distinto de production, un sitio que no sea producción y un Supabase local hay un secreto de desarrollo para que las pruebas y el entorno local funcionen sin configurar nada.
 */
export const TEAM_INVITE_SECRET_ENV = "TEAM_INVITE_TOKEN_SECRET";
const DEV_SECRET = "ecc-desarrollo-solo-no-usar-en-produccion-team-invite-0000";
const MIN_SECRET_LENGTH = 32;

let missingLogged = false;
let devWarned = false;

/**
 * Secreto de desarrollo SOLO con NODE_ENV «development» o «test» (de la ejecución), SITE_ENV distinto de «production», `isProduction` falso
 * (`src/content/site.ts`: un servidor compilado sin SITE_ENV cuenta como producción aunque `next start` respete un NODE_ENV=test) Y un
 * Supabase local (`isLocalSupabaseUrl`, src/lib/security/local-supabase.ts). Es el mismo criterio de host que
 * `mfaRequired` (que solo se relaja con una base local) y añade la condición `!isProduction` y el modo «test». Con un Supabase remoto no hay secreto de desarrollo ni en development: sin un secreto real
 * FALLA CERRADO, porque el de desarrollo está en el repositorio y quien lo lea podría calcular la huella de un token elegido por él.
 * Por eso tampoco se acepta, en ningún entorno, un secreto configurado que tras `trim()` sea el de desarrollo, un fragmento o prefijo suyo o lo contenga, sin
 * distinguir mayúsculas (copiarlo a la variable, con o sin salto de línea, espacios o CRLF, no debe «funcionar»), ni uno con menos de 32 caracteres tras `trim()`. Se registra UNA vez que falta o no vale (sin el valor) y,
 * con `console.warn`, UNA vez por proceso que se usa el secreto de desarrollo.
 */
function secretFrom(env: NodeJS.ProcessEnv): string {
  const configured = env[TEAM_INVITE_SECRET_ENV];
  const devOnly = (env.NODE_ENV === "development" || env.NODE_ENV === "test") && env.SITE_ENV !== "production" && !isProduction && isLocalSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  // La longitud mínima se mide sobre el valor recortado (40 espacios o «abc» más 29 espacios no son un secreto de 32 caracteres), pero la clave
  // del HMAC es el valor en bruto, tal cual está configurado. El secreto público (o un fragmento o prefijo suyo, o un valor que lo contenga) se
  // detecta sin distinguir mayúsculas.
  const trimmed = configured === undefined ? "" : configured.trim();
  const folded = trimmed.toLowerCase();
  const isPublicDevSecret = folded.length > 0 && (folded.includes(DEV_SECRET.toLowerCase()) || DEV_SECRET.toLowerCase().includes(folded));
  if (configured && trimmed.length >= MIN_SECRET_LENGTH && !isPublicDevSecret) return configured;
  if (devOnly && !configured) {
    if (!devWarned) {
      devWarned = true;
      console.warn(`[team] ${TEAM_INVITE_SECRET_ENV} no está configurado: se usa el secreto de DESARROLLO del repositorio (solo válido con Supabase local; nunca en un entorno real).`);
    }
    return DEV_SECRET;
  }
  if (!missingLogged) {
    missingLogged = true;
    console.error(`[team] ${TEAM_INVITE_SECRET_ENV} falta, tiene menos de ${MIN_SECRET_LENGTH} caracteres o es o contiene el secreto público de desarrollo: no se pueden crear, consultar ni aceptar invitaciones.`);
  }
  throw new Error("team_invite_secret_missing");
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
