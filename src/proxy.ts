import { NextResponse, type NextRequest } from "next/server";
import { isProduction } from "@/content/site";
import { limitIp } from "@/lib/client-ip";
import { allow, exhausted } from "@/lib/leads/rate-limit";
import { groupIpKey } from "@/server/auth/ip-group";
import { buildCsp, createNonce, isAnalyticsExcludedPath, isNoindexPath, isStrictCspPath } from "@/lib/security/csp";
import { isInternalPath, isInvitationPath, isOfferPath } from "@/lib/security/private-paths";
import { BASIC_AUTH_MAX_FAILURES, BASIC_AUTH_WINDOW_MS, decideProxy, negotiatesMarkdown, proxyEnv } from "@/lib/security/proxy-decision";
import { supabaseConfig } from "@/lib/supabase/config";
import { ADMIN_FIXED_404, privateAreaProxy } from "@/lib/supabase/proxy";

/** Cabeceras de petición con las que un cliente podría colar su propia CSP o su propio nonce. */
const SPOOFABLE_REQUEST_HEADERS = ["content-security-policy", "content-security-policy-report-only", "x-nonce"];

const challenge = (realm: string) =>
  new NextResponse("Autenticación requerida", {
    status: 401,
    headers: { "WWW-Authenticate": `Basic realm="${realm}"`, "X-Robots-Tag": "noindex, nofollow" },
  });

/**
 * Proxy único del sitio (ECC-U3, D-062). La decisión de ruta está en src/lib/security/proxy-decision.ts (función pura,
 * probada en tests/unit/proxy.test.ts); aquí solo se ejecuta:
 *  - CSP: las rutas estrictas reciben una política con nonce por petición que SUSTITUYE a la laxa de next.config.ts;
 *    nunca se confía en una CSP o un nonce que traiga el cliente.
 *  - Áreas privadas: /app y /admin pasan por privateAreaProxy (refresco de sesión, segundo factor, 404 fija en /admin).
 *  - Rutas de la plataforma (isNoindexPath): siempre noindex y Cache-Control private, no-store.
 *  - Basic Auth (/interno, /admin, staging): 10 fallos por IP en 10 minutos y esa IP recibe 429 hasta que acabe la ventana.
 *  - Páginas públicas con Markdown por Accept: Vary: Accept en las dos variantes.
 * El webhook de Stripe no pasa por aquí (ver `config.matcher`).
 */
export async function proxy(req: NextRequest) {
  for (const h of SPOOFABLE_REQUEST_HEADERS) req.headers.delete(h);
  const path = req.nextUrl.pathname;

  let csp: string | null = null;
  if (isStrictCspPath(path)) {
    // Next lee el nonce de la CSP de la PETICIÓN para marcar sus scripts; la misma CSP viaja en la respuesta.
    // Origen de Supabase leído en tiempo de ejecución (supabaseConfig no lo incrusta el build), el mismo que usa privateAreaProxy.
    csp = buildCsp({
      nonce: createNonce(),
      dev: process.env.NODE_ENV === "development",
      production: isProduction,
      analytics: !isAnalyticsExcludedPath(path),
      avatars: !path.startsWith("/interno"), // foto de Google del usuario en /app y en la cabecera de /planes (solo img-src)
      supabaseUrl: supabaseConfig()?.url ?? "",
    });
    req.headers.set("content-security-policy", csp);
  }

  // Intentos fallidos de Basic Auth por IP (D-050: sin una IP identificable no se limita, como en /api/leads).
  const authorization = req.headers.get("authorization");
  const ip = limitIp(req.headers);
  const failKey = ip ? `basic-auth:${groupIpKey(ip, 56)}` : null;
  const decision = decideProxy(
    { pathname: path, method: req.method, accept: req.headers.get("accept"), authorization, authBlocked: !!failKey && exhausted(failKey, BASIC_AUTH_MAX_FAILURES) },
    proxyEnv(),
  );

  let res: NextResponse;
  switch (decision.action) {
    case "challenge":
      // Solo cuenta como fallo una contraseña enviada (la primera petición del navegador no la lleva).
      if (failKey && authorization) allow(failKey, BASIC_AUTH_MAX_FAILURES, BASIC_AUTH_WINDOW_MS);
      return challenge(decision.realm);
    case "too-many-attempts":
      return new NextResponse("Demasiados intentos. Vuelve a probar más tarde.", {
        status: 429,
        headers: { "Retry-After": String(BASIC_AUTH_WINDOW_MS / 1000), "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" },
      });
    case "internal-disabled":
      return new NextResponse("Listado desactivado: falta ADMIN_USER / ADMIN_PASSWORD.", { status: 404, headers: { "X-Robots-Tag": "noindex, nofollow" } });
    case "admin-not-found": {
      const url = new URL(req.url);
      url.pathname = ADMIN_FIXED_404;
      url.search = "";
      res = NextResponse.rewrite(url, { request: { headers: req.headers } });
      break;
    }
    case "private":
      res = await privateAreaProxy(req, { redirectAnonymous: decision.area === "app", refreshOnly: decision.area === "invitation" || decision.area === "offer" });
      break;
    case "markdown": {
      const url = req.nextUrl.clone();
      url.pathname = decision.target;
      res = NextResponse.rewrite(url, { request: { headers: req.headers } });
      break;
    }
    default:
      res = NextResponse.next({ request: { headers: req.headers } });
  }

  if (csp) res.headers.set("content-security-policy", csp);
  if (isNoindexPath(path) || decision.action === "private" || decision.action === "admin-not-found") {
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "private, no-store");
  } else if (isInternalPath(path)) {
    // /interno autorizado: las mismas cabeceras de siempre (D-028).
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    res.headers.set("Cache-Control", "no-store");
  }
  // Invitaciones a una empresa: el token va en el camino; nada de la URL sale en el Referer (docs/TEAM.md, I5).
  if (isInvitationPath(path)) res.headers.set("Referrer-Policy", "no-referrer");
  // Ofertas personalizadas: lo mismo (el token va en el camino de /oferta/<token>/; docs/OFFERS.md, O3).
  if (isOfferPath(path)) res.headers.set("Referrer-Policy", "no-referrer");
  // La misma URL da HTML o Markdown según Accept: ninguna caché debe servir una variante por la otra.
  if (negotiatesMarkdown(path, req.method)) res.headers.append("Vary", "Accept");
  return res;
}

export const config = {
  // El webhook de Stripe (solo esa ruta exacta, con o sin barra) no pasa por el proxy: así Next no copia su cuerpo con el
  // tope de proxyClientMaxBodySize (128 KB), que truncaría en silencio un evento grande (Stripe envía hasta ~512 KB), y
  // staging no le pide contraseña. La ruta valida la firma de Stripe por sí misma. Con trailingSlash, la URL registrada en
  // Stripe debe acabar en barra. Lo mismo vale para las subidas de archivos del área privada (`/api/app/upload/…`, D7 y D8): un archivo
  // de hasta 10 MB se truncaría en silencio con ese tope. Esas rutas no cuentan con el proxy: cada una comprueba por sí misma el mismo
  // origen, la sesión con segundo factor, la pertenencia y el rol (ver src/server/documents/upload.ts). Se enumeran las rutas EXACTAS
  // (con o sin barra final), no el prefijo: una ruta nueva bajo `api/app/upload/` pasa por el proxy hasta que se añada aquí a propósito
  // (la prueba de proxy.test.ts recorre los `route.ts` de esa carpeta y los compara con la lista revisada).
  matcher: ["/((?!_next/static|_next/image|brand/|og.png|api/stripe/webhook/?$|api/app/upload/(?:ventas|documentos)/?$).*)"],
};
