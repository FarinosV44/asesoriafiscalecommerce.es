import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { decideAdminAccess } from "@/server/admin/access";
import { BACKUP_COOKIE } from "@/server/admin/backup";
import { loadAdminFacts } from "@/server/admin/facts";
import { supabaseConfig } from "./config";
import { supabaseCookieOptions } from "./cookie-options";
import { dropDuplicateInvitationCookies } from "@/server/team/links";
import { dropDuplicateOfferCookies } from "@/server/offers/links";
import { sessionMfaState } from "./mfa-session";

/**
 * Ruta fija (siempre 404 y fuera de /admin) a la que se reescribe toda petición de /admin SIN sesión (cualquier método):
 * la respuesta es idéntica para cualquier ruta /admin/... de un anónimo. La página la crea la unidad U3 junto con el
 * cableado de src/proxy.ts; esta función es solo la librería (portada de AFD, D-062).
 */
export const ADMIN_FIXED_404 = "/nf-404/";

/** Destino fijo tras el desafío MFA de un administrador verificado (el mismo que usa la guarda, requireAdmin). */
const ADMIN_MFA_NEXT = "/admin/";

/**
 * Primera barrera de las áreas privadas: refresca las cookies de sesión, redirige a /acceso/ si no hay usuario y, si el
 * usuario tiene un factor TOTP verificado y su sesión no es aal2 (aal del JWT verificado con getClaims), a /acceso/mfa/.
 * Los permisos, la guarda de /admin y el aislamiento se comprueban SIEMPRE también en servidor y en RLS, no solo aquí.
 *
 * /admin (`redirectAnonymous: false`) no redirige nunca (delataría la ruta): sin sesión reescribe a una 404 fija; con
 * sesión lee la fila de staff PROPIA con la sesión del usuario (RLS) y aplica la misma decisión pura que la guarda
 * (decideAdminAccess, con los mismos hechos: loadAdminFacts). Quien no es un administrador verificado recibe la MISMA 404
 * fija que el anónimo: si la 404 saliera del servidor de páginas llevaría lo propio del panel (CSS, tipografías, árbol RSC
 * con el segmento admin/(panel)) y delataría qué rutas existen. Solo a un administrador verificado al que le falta el
 * segundo factor (mfa-required) se le redirige, desde el propio proxy y con destino fijo, a /acceso/mfa/?next=%2Fadmin%2F (así
 * tampoco se revela qué rutas /admin/... existen); la guarda (requireAdmin) hace lo mismo como segunda capa. La guarda sigue
 * llamándose en cada página, acción y handler (esto es solo la primera barrera y la igualdad de las respuestas).
 */
export async function privateAreaProxy(request: NextRequest, opts: { redirectAnonymous?: boolean; refreshOnly?: boolean } = {}): Promise<NextResponse> {
  const redirectAnonymous = opts.redirectAnonymous ?? true;
  // L1 (TEAM-UI): ANTES de cualquier refresco (que reescribe la cabecera Cookie desde un Map y colapsa duplicados), se quitan las cookies de
  // invitación repetidas de la petición: la página y la acción las verán como «no encontrada» y no la última, que puede ser una plantada.
  dropDuplicateInvitationCookies(request);
  // Lo mismo con la cookie de una oferta personalizada (ecc_offer; docs/OFFERS.md, O3).
  dropDuplicateOfferCookies(request);
  // refreshOnly (/invitacion/continuar/): solo refresca las cookies de la sesión si la hay; ni redirige, ni 404, ni lee staff, ni exige el
  // segundo factor (la página lo trata ella: con un TOTP pendiente va al desafío). Un anónimo pasa tal cual.
  if (opts.refreshOnly) return refreshSessionOnly(request);
  const config = supabaseConfig();
  const redirectTo = (path: string, search: string) => {
    const url = new URL(request.url);
    url.pathname = path;
    url.search = search;
    return privateHeaders(NextResponse.redirect(url.toString(), 307));
  };
  const fixed404 = () => {
    const url = new URL(request.url);
    url.pathname = ADMIN_FIXED_404;
    url.search = "";
    return privateHeaders(NextResponse.rewrite(url, { request: { headers: request.headers } }));
  };
  if (!config) return redirectAnonymous ? redirectTo("/acceso/", `?next=${encodeURIComponent(request.nextUrl.pathname)}`) : fixed404();

  let response = NextResponse.next({ request });
  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  const state = await sessionMfaState(supabase);
  if (!state) {
    if (!redirectAnonymous) return fixed404();
    const redirect = redirectTo("/acceso/", `?next=${encodeURIComponent(request.nextUrl.pathname)}`);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  // Segundo factor: con un TOTP verificado solo pasa una sesión aal2 (no basta lo que compruebe el navegador).
  if (redirectAnonymous && state.blocked) {
    const redirect = redirectTo("/acceso/mfa/", `?next=${encodeURIComponent(request.nextUrl.pathname + request.nextUrl.search)}`);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  if (!redirectAnonymous) {
    // La cookie de la contraseña de emergencia (D-085) viaja solo a /admin; se decide con la MISMA función y los mismos hechos que la guarda.
    const backupCookie = request.cookies.get(BACKUP_COOKIE)?.value ?? null;
    const decision = decideAdminAccess(await loadAdminFacts(supabase, state, process.env, undefined, backupCookie));
    if (!decision.ok) {
      // Las cookies refrescadas por getUser se conservan (un refresh token rotado que no llegara al navegador cerraría la sesión).
      // Solo un administrador verificado al que le falta el segundo factor (mfa-required) sabe que /admin existe: se le lleva al
      // desafío aquí mismo, con un destino FIJO (/admin/, nunca la ruta pedida), para no revelar qué rutas /admin/... existen.
      // La guarda (requireAdmin) hace la misma redirección como segunda capa. Cualquier otro caso: la 404 fija del anónimo.
      // mfa-bootstrap (admin verificado sin TOTP vinculado) también: en /acceso/mfa/ tiene la contraseña de emergencia (D-085).
      const out = decision.reason === "mfa-required" || decision.reason === "mfa-bootstrap" ? redirectTo("/acceso/mfa/", `?next=${encodeURIComponent(ADMIN_MFA_NEXT)}`) : fixed404();
      response.cookies.getAll().forEach((c) => out.cookies.set(c));
      return out;
    }
  }
  return privateHeaders(response);
}

async function refreshSessionOnly(request: NextRequest): Promise<NextResponse> {
  const config = supabaseConfig();
  let response = NextResponse.next({ request });
  if (!config) return privateHeaders(response);
  const supabase = createServerClient(config.url, config.anonKey, {
    cookieOptions: supabaseCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });
  // Un fallo de red del refresco no puede romper la página: queda como anónimo y la página decide.
  await sessionMfaState(supabase).catch(() => null);
  return privateHeaders(response);
}

function privateHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
