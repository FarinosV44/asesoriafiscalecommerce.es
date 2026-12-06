import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { isProduction, site } from "@/content/site";

/**
 * Enlace de invitación a una empresa: `/invitacion/<token>/` (con barra final, como el resto de rutas). El token va en el camino,
 * NUNCA en `?next=` ni en un parámetro de consulta (acaban en registros y en `Referer`): quien reciba la petición lo cambia por una
 * cookie httpOnly corta y sigue con una ruta sin secreto, igual que las ofertas (docs/OFFERS.md). Módulo puro, sin E/S.
 */
export const INVITATION_ROUTE_PREFIX = "/invitacion/";

/** Cookie corta que guarda el token mientras la persona inicia sesión o crea la cuenta (la ruta de la página la fija; httpOnly). */
export const INVITATION_COOKIE = "ecc_invite";
/** Vida de la cookie: 2 h, lo que tarda en crear la cuenta y confirmar el correo; la invitación misma caduca a los 7 días. */
export const INVITATION_COOKIE_MAX_AGE_S = 2 * 60 * 60;
/**
 * Ruta a la que se vuelve tras iniciar sesión: sin secreto (lee la cookie). CONTRATO (M2): esta página NO acepta nada al cargarse
 * (un GET no cambia el estado: lo precargan los previsualizadores de enlaces y se puede disparar desde otra web). Muestra la empresa, el
 * rol y quién invita, y solo acepta con un POST explícito (Server Action) de la persona, que además exige la sesión y el correo
 * verificado que pide team_accept. Ver docs/TEAM.md.
 */
export const INVITATION_CONTINUE_PATH = "/invitacion/continuar/";

/** Ruta a la que se limita la cookie: la de la invitación y la de continuar, nada más (la cookie no viaja a /app/ ni al resto del sitio). */
export const INVITATION_COOKIE_PATH = INVITATION_ROUTE_PREFIX;

/**
 * Opciones de la cookie `ecc_invite`: httpOnly (el JavaScript de la página no la lee), SameSite=Lax, de vida corta (2 h), limitada a
 * `/invitacion/` y `Secure` en producción o cuando el sitio va por https (en local con http no se puede).
 */
export function invitationCookieOptions(siteUrl: string = site.url, production: boolean = isProduction) {
  return { httpOnly: true, secure: production || siteUrl.startsWith("https://"), sameSite: "lax" as const, path: INVITATION_COOKIE_PATH, maxAge: INVITATION_COOKIE_MAX_AGE_S };
}

/**
 * El token de la cookie `ecc_invite` SOLO si la cabecera Cookie trae exactamente una con ese nombre. Con dos (otra planteada desde un
 * subdominio o desde otra ruta: «cookie tossing») no se sabe cuál es la nuestra: se trata como «no encontrada» (y la acción de aceptar
 * borra la suya). `value` es lo que devolvió `cookies().get` (el valor que Next eligió).
 */
export function singleInvitationCookie(cookieHeader: string | null | undefined, value: string | undefined): string | null {
  if (!value || !cookieHeader) return null;
  const count = cookieHeader.split(";").filter((part) => part.trim().split("=")[0] === INVITATION_COOKIE).length;
  return count === 1 ? value : null;
}

export const invitationPath = (token: string): string => `${INVITATION_ROUTE_PREFIX}${token}/`;

/**
 * Enlace completo de la invitación. SIEMPRE con el dominio de ECC (`site.url`): no hay parámetro de origen, porque lo que llegue de la
 * petición (cabeceras Origin/Host/Forwarded) lo controla quien la hace y acabaría en el enlace de un correo con nuestra marca.
 */
export const invitationUrl = (token: string): string => `${site.url.replace(/\/$/, "")}${invitationPath(token)}`;

/** Saca el token de una ruta `/invitacion/<token>/` (con o sin barra final). Null si no tiene exactamente esa forma. */
export function tokenFromInvitationPath(pathname: unknown): string | null {
  if (typeof pathname !== "string") return null;
  const m = /^\/invitacion\/([^/]+)\/?$/.exec(pathname);
  return m && isWellFormedLinkToken(m[1]) ? m[1]! : null;
}
