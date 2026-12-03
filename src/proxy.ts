import { NextResponse, type NextRequest } from "next/server";
import { isProduction } from "@/content/site";
import { buildCsp, createNonce, isAnalyticsExcludedPath, isNoindexPath, isStrictCspPath } from "@/lib/security/csp";
import { isInternalPath } from "@/lib/security/private-paths";
import { decideProxy, proxyEnv } from "@/lib/security/proxy-decision";
import { ADMIN_FIXED_404, privateAreaProxy } from "@/lib/supabase/proxy";

/** Cabeceras de petición con las que un cliente podría colar su propia CSP o su propio nonce. */
const SPOOFABLE_REQUEST_HEADERS = ["content-security-policy", "content-security-policy-report-only", "x-nonce"];

const challenge = (realm: string) =>
  new NextResponse("Autenticación requerida", {
    status: 401,
    headers: { "WWW-Authenticate": `Basic realm="${realm}"`, "X-Robots-Tag": "noindex, nofollow" },
  });

/**
 * Proxy único del sitio (ECC-U3, D-054). La decisión de ruta está en src/lib/security/proxy-decision.ts (función pura,
 * probada en tests/unit/proxy.test.ts); aquí solo se ejecuta:
 *  - CSP: las rutas estrictas reciben una política con nonce por petición que SUSTITUYE a la laxa de next.config.ts;
 *    nunca se confía en una CSP o un nonce que traiga el cliente.
 *  - Áreas privadas: /app y /admin pasan por privateAreaProxy (refresco de sesión, segundo factor, 404 fija en /admin).
 *  - Rutas de la plataforma (isNoindexPath): siempre noindex y Cache-Control private, no-store.
 * El webhook de Stripe no pasa por aquí (ver `config.matcher`).
 */
export async function proxy(req: NextRequest) {
  for (const h of SPOOFABLE_REQUEST_HEADERS) req.headers.delete(h);
  const path = req.nextUrl.pathname;

  let csp: string | null = null;
  if (isStrictCspPath(path)) {
    // Next lee el nonce de la CSP de la PETICIÓN para marcar sus scripts; la misma CSP viaja en la respuesta.
    csp = buildCsp({ nonce: createNonce(), dev: process.env.NODE_ENV === "development", production: isProduction, analytics: !isAnalyticsExcludedPath(path) });
    req.headers.set("content-security-policy", csp);
  }

  const decision = decideProxy(
    { pathname: path, method: req.method, accept: req.headers.get("accept"), authorization: req.headers.get("authorization") },
    proxyEnv(),
  );

  let res: NextResponse;
  switch (decision.action) {
    case "challenge":
      return challenge(decision.realm);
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
      res = await privateAreaProxy(req, { redirectAnonymous: decision.area === "app" });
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
  return res;
}

export const config = {
  // El webhook de Stripe no pasa por el proxy: así Next no copia su cuerpo con el tope de proxyClientMaxBodySize (128 KB),
  // que truncaría en silencio un evento grande (Stripe envía hasta ~512 KB), y staging no le pide contraseña. La ruta
  // valida la firma de Stripe por sí misma. Con trailingSlash, la URL registrada en Stripe debe acabar en barra.
  matcher: ["/((?!_next/static|_next/image|brand/|og.png|api/stripe/webhook(?:/|$)).*)"],
};
