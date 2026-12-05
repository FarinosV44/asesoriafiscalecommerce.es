import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { site } from "@/content/site";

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
