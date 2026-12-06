import { isWellFormedLinkToken } from "@/lib/security/link-token";
import { isProduction, site } from "@/content/site";

/**
 * Enlace de invitación a una empresa: `/invitacion/<token>/` (con barra final, como el resto de rutas). El token va en el camino,
 * NUNCA en `?next=` ni en un parámetro de consulta (acaban en registros y en `Referer`): quien reciba la petición lo cambia por una
 * cookie httpOnly corta y sigue con una ruta sin secreto, igual que las ofertas (docs/OFFERS.md). Módulo puro, sin E/S.
 */
export const INVITATION_ROUTE_PREFIX = "/invitacion/";

/**
 * Cookie corta que guarda el token mientras la persona inicia sesión o crea la cuenta (httpOnly). Tiene DOS nombres (L1, auditoría TEAM-UI):
 *  - `__Host-ecc_invite` cuando el sitio va por https (producción y staging): el prefijo `__Host-` obliga al navegador a exigir `Secure`,
 *    `Path=/` y NINGÚN `Domain`, así que ni un subdominio ni otra ruta pueden plantar una cookie con ese nombre (cookie tossing): el
 *    ataque deja de existir en origen. Coste asumido: con `Path=/` la cookie viaja a todas las rutas del propio sitio durante 2 h (solo al
 *    mismo origen, httpOnly, y se borra al aceptar); el token solo sirve a quien tenga la sesión del correo invitado.
 *  - `ecc_invite` (con `Path=/invitacion/`) en local por http, donde `Secure` no es posible y el prefijo no se puede usar.
 * Además, en los dos casos, más de una cookie con el mismo nombre se trata como «no encontrada» (defensa en profundidad).
 */
export const INVITATION_COOKIE = "ecc_invite";
export const INVITATION_COOKIE_HOST = "__Host-ecc_invite";
/** Los dos nombres: lo que se borra y lo que se cuenta. */
export const INVITATION_COOKIE_NAMES = [INVITATION_COOKIE_HOST, INVITATION_COOKIE] as const;
/** Vida de la cookie: 2 h, lo que tarda en crear la cuenta y confirmar el correo; la invitación misma caduca a los 7 días. */
export const INVITATION_COOKIE_MAX_AGE_S = 2 * 60 * 60;
/**
 * Ruta a la que se vuelve tras iniciar sesión: sin secreto (lee la cookie). CONTRATO (M2): esta página NO acepta nada al cargarse
 * (un GET no cambia el estado: lo precargan los previsualizadores de enlaces y se puede disparar desde otra web). Muestra la empresa, el
 * rol y quién invita, y solo acepta con un POST explícito (Server Action) de la persona, que además exige la sesión y el correo
 * verificado que pide team_accept. Ver docs/TEAM.md.
 */
export const INVITATION_CONTINUE_PATH = "/invitacion/continuar/";

/** Ruta de la variante http de la cookie: la de la invitación y la de continuar, nada más. La variante `__Host-` va con `Path=/` (lo exige el prefijo). */
export const INVITATION_COOKIE_PATH = INVITATION_ROUTE_PREFIX;

/** ¿Va la cookie con `Secure` (y, por tanto, con el nombre `__Host-`)? En producción o cuando el sitio va por https; en local con http no se puede. */
export function invitationCookieSecure(siteUrl: string = site.url, production: boolean = isProduction): boolean {
  if (production) return true;
  try {
    return new URL(siteUrl).protocol === "https:";
  } catch {
    return false;
  }
}

/** Nombre de la cookie que usa esta instalación (ver INVITATION_COOKIE). */
export function invitationCookieName(siteUrl: string = site.url, production: boolean = isProduction): string {
  return invitationCookieSecure(siteUrl, production) ? INVITATION_COOKIE_HOST : INVITATION_COOKIE;
}

/** Opciones de la cookie de un nombre dado: httpOnly, SameSite=Lax, 2 h; `__Host-` con `Secure` y `Path=/`; la variante http limitada a `/invitacion/`. */
function optionsFor(name: string, secure: boolean) {
  return { httpOnly: true, secure: name === INVITATION_COOKIE_HOST ? true : secure, sameSite: "lax" as const, path: name === INVITATION_COOKIE_HOST ? "/" : INVITATION_COOKIE_PATH, maxAge: INVITATION_COOKIE_MAX_AGE_S };
}

/** Opciones de la cookie que escribe esta instalación (ver `invitationCookieName`). */
export function invitationCookieOptions(siteUrl: string = site.url, production: boolean = isProduction) {
  return optionsFor(invitationCookieName(siteUrl, production), invitationCookieSecure(siteUrl, production));
}

/**
 * Borra TODAS las variantes de la cookie (las dos formas del nombre, cada una con su ruta): así un intento de plantar una cookie duplicada
 * no sobrevive a una aceptación ni a un «no encontrada». `set` es `cookies().set` o `response.cookies.set`. No puede borrar una cookie
 * plantada con `Domain=` desde un subdominio (el navegador solo borra la del mismo ámbito): con `__Host-` esa no se lee nunca.
 */
export function clearInvitationCookies(
  set: (name: string, value: string, options: ReturnType<typeof invitationCookieOptions>) => unknown,
  siteUrl: string = site.url,
  production: boolean = isProduction,
): void {
  const secure = invitationCookieSecure(siteUrl, production);
  for (const name of INVITATION_COOKIE_NAMES) set(name, "", { ...optionsFor(name, secure), maxAge: 0 });
}

/** Cuántas cookies con ese nombre trae la cabecera Cookie. */
function countCookies(cookieHeader: string | null | undefined, name: string): number {
  if (!cookieHeader) return 0;
  return cookieHeader.split(";").filter((part) => part.trim().split("=")[0] === name).length;
}

/**
 * El token de la cookie de invitación SOLO si la cabecera Cookie trae exactamente una con ese nombre. Con dos (otra planteada desde un
 * subdominio o desde otra ruta: «cookie tossing») no se sabe cuál es la nuestra: se trata como «no encontrada» (y la acción de aceptar
 * borra todas las variantes). `value` es lo que devolvió `cookies().get` (el valor que Next eligió).
 */
export function singleInvitationCookie(cookieHeader: string | null | undefined, value: string | undefined, name: string = invitationCookieName()): string | null {
  if (!value) return null;
  return countCookies(cookieHeader, name) === 1 ? value : null;
}

/**
 * Para el proxy: si la cabecera Cookie ORIGINAL trae más de una cookie de invitación (de cualquiera de los dos nombres), o una cuyo nombre en bruto
 * no coincide con el nombre (espacio, tabulador o NBSP delante), las quita de la petición antes de reenviarla. Hace falta porque el refresco de sesión escribe `request.cookies.set(...)`, que reconstruye la cabecera desde
 * un Map y colapsa los duplicados (gana el último): sin esto la página y la acción verían UNA cookie, la plantada, en vez de «no encontrada».
 * Devuelve cuántas variantes ha quitado.
 */
export function dropDuplicateInvitationCookies(request: { headers: Pick<Headers, "get">; cookies: { delete(name: string): unknown; getAll(): Array<{ name: string }> } }): number {
  const header = request.headers.get("cookie");
  const dropped = new Set<string>();
  const all = request.cookies.getAll();
  for (const name of INVITATION_COOKIE_NAMES) {
    if (countCookies(header, name) > 1) {
      // Se borran TODAS las claves cuyo nombre RECORTADO coincide (un tabulador o un NBSP delante cuenta aquí como el nombre, y el Map de
      // RequestCookies las guarda con ese carácter): borrar solo `name` dejaba la plantada, que Headers.set acababa recortando al nombre exacto.
      for (const c of all) if (c.name.trim() === name) request.cookies.delete(c.name);
      dropped.add(name);
    }
  }
  // Aunque no haya repetidas: una clave de invitación cuyo nombre en bruto NO coincide con el nombre (espacio, tabulador o NBSP delante) no es
  // nuestra cookie y el refresco de sesión la reescribiría con el nombre recortado, o sea, con el nuestro. Se quita siempre.
  for (const c of all) {
    const trimmed = c.name.trim();
    if (c.name !== trimmed && (INVITATION_COOKIE_NAMES as readonly string[]).includes(trimmed)) {
      request.cookies.delete(c.name);
      dropped.add(trimmed);
    }
  }
  return dropped.size;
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
