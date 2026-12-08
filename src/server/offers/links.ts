import { isProduction, site } from "@/content/site";

/**
 * Enlace de una oferta y cookie que lo sustituye (docs/OFFERS.md, O3). Módulo puro, sin E/S.
 *
 * El correo lleva `/oferta/<token>/`. Esa ruta NO pinta nada: cambia el token por la cookie httpOnly `ecc_offer` (2 h) y redirige a
 * `/oferta/continuar/`, que no lleva ningún secreto en la URL. Así el token no se queda en la barra de direcciones, en el historial, en el
 * `Referer`, en `?next=` (acceso, alta, segundo factor, condiciones) ni en los registros o la analítica de ninguna otra página. Mismo
 * esquema que las invitaciones a una empresa (`src/server/team/links.ts`).
 *
 * Dos nombres de cookie, como en las invitaciones (L1 de TEAM-UI):
 *  - `__Host-ecc_offer` cuando el sitio va por https (producción y staging): el prefijo obliga a `Secure`, `Path=/` y ningún `Domain`,
 *    así que un subdominio no puede plantar una cookie con ese nombre (cookie tossing).
 *  - `ecc_offer` en local por http, donde `Secure` no es posible. A diferencia de la invitación, también con `Path=/`: el acceso, el alta,
 *    el segundo factor y la aceptación de condiciones vuelven a `/oferta/continuar/` desde acciones de servidor de otras rutas, y con una
 *    ruta limitada la cookie no viajaría en esas peticiones (la página saldría «no encontrada» solo en local).
 * En los dos casos, más de una cookie con el mismo nombre se trata como «no encontrada» (defensa en profundidad).
 */
export const OFFER_ROUTE_PREFIX = "/oferta/";
/** Ruta sin secreto a la que se vuelve tras iniciar sesión o crear la cuenta: lee la cookie. Un GET no acepta ni paga nada. */
export const OFFER_CONTINUE_PATH = "/oferta/continuar/";

export const OFFER_COOKIE = "ecc_offer";
export const OFFER_COOKIE_HOST = "__Host-ecc_offer";
export const OFFER_COOKIE_NAMES = [OFFER_COOKIE_HOST, OFFER_COOKIE] as const;
/** Vida de la cookie: 2 h (lo que tarda en crear la cuenta, confirmar el correo y pagar). La oferta misma tiene su propia vigencia. */
export const OFFER_COOKIE_MAX_AGE_S = 2 * 60 * 60;

/** ¿Va la cookie con `Secure` (y con el nombre `__Host-`)? En producción o cuando el sitio va por https. */
export function offerCookieSecure(siteUrl: string = site.url, production: boolean = isProduction): boolean {
  if (production) return true;
  try {
    return new URL(siteUrl).protocol === "https:";
  } catch {
    return false;
  }
}

export function offerCookieName(siteUrl: string = site.url, production: boolean = isProduction): string {
  return offerCookieSecure(siteUrl, production) ? OFFER_COOKIE_HOST : OFFER_COOKIE;
}

function optionsFor(name: string, secure: boolean) {
  return { httpOnly: true, secure: name === OFFER_COOKIE_HOST ? true : secure, sameSite: "lax" as const, path: "/", maxAge: OFFER_COOKIE_MAX_AGE_S };
}

/** Opciones de la cookie que escribe esta instalación: httpOnly, SameSite=Lax, `Path=/`, 2 h; `Secure` con https. */
export function offerCookieOptions(siteUrl: string = site.url, production: boolean = isProduction) {
  return optionsFor(offerCookieName(siteUrl, production), offerCookieSecure(siteUrl, production));
}

/** Borra las dos variantes de la cookie. `set` es `cookies().set` o `response.cookies.set`. */
export function clearOfferCookies(
  set: (name: string, value: string, options: ReturnType<typeof offerCookieOptions>) => unknown,
  siteUrl: string = site.url,
  production: boolean = isProduction,
): void {
  const secure = offerCookieSecure(siteUrl, production);
  for (const name of OFFER_COOKIE_NAMES) set(name, "", { ...optionsFor(name, secure), maxAge: 0 });
}

function countCookies(cookieHeader: string | null | undefined, name: string): number {
  if (!cookieHeader) return 0;
  return cookieHeader.split(";").filter((part) => part.trim().split("=")[0] === name).length;
}

/** El token de la cookie SOLO si la cabecera Cookie trae exactamente una con ese nombre (con dos no se sabe cuál es la nuestra). */
export function singleOfferCookie(cookieHeader: string | null | undefined, value: string | undefined, name: string = offerCookieName()): string | null {
  if (!value) return null;
  return countCookies(cookieHeader, name) === 1 ? value : null;
}

/**
 * Para el proxy (igual que `dropDuplicateInvitationCookies`): quita de la petición las cookies de oferta repetidas, o cuyo nombre en bruto
 * no coincide con el nombre (espacio, tabulador o NBSP delante), ANTES del refresco de sesión, que reescribe la cabecera Cookie desde un
 * Map y colapsaría los duplicados (ganaría la plantada). Devuelve cuántas variantes ha quitado.
 */
export function dropDuplicateOfferCookies(request: { headers: Pick<Headers, "get">; cookies: { delete(name: string): unknown; getAll(): Array<{ name: string }> } }): number {
  const header = request.headers.get("cookie");
  const dropped = new Set<string>();
  const all = request.cookies.getAll();
  for (const name of OFFER_COOKIE_NAMES) {
    if (countCookies(header, name) > 1) {
      for (const c of all) if (c.name.trim() === name) request.cookies.delete(c.name);
      dropped.add(name);
    }
  }
  for (const c of all) {
    const trimmed = c.name.trim();
    if (c.name !== trimmed && (OFFER_COOKIE_NAMES as readonly string[]).includes(trimmed)) {
      request.cookies.delete(c.name);
      dropped.add(trimmed);
    }
  }
  return dropped.size;
}
