import type { NextConfig } from "next";
import { buildCsp } from "./src/lib/security/csp";
import { FEATURE_BUILT } from "./src/content/feature-build";
import { LEGAL_DOCS_REVIEW_STATUS } from "./src/content/legal/types";
import { assertReleaseGate, legalBlockers } from "./src/lib/release-gate";

// D-069/D-070: con NEXT_PUBLIC_PLATFORM_OPEN o BILLING_ENABLED encendidos y funciones anunciadas sin construir, el build falla.
assertReleaseGate(process.env, FEATURE_BUILT, legalBlockers(LEGAL_DOCS_REVIEW_STATUS));

// Misma regla que src/content/site.ts (D-027): SITE_ENV manda; sin definir, el build es producción.
const isStaging = (process.env.SITE_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "staging")) !== "production";
const dev = process.env.NODE_ENV === "development";

/**
 * CSP laxa para el sitio público (src/lib/security/csp.ts). Las rutas de la plataforma (isStrictCspPath) reciben desde
 * src/proxy.ts una política estricta con nonce que SUSTITUYE a esta cabecera. `analytics: true` abre los orígenes de
 * Google Analytics, que el cargador solo usa tras el consentimiento. upgrade-insecure-requests solo en producción.
 */
const csp = buildCsp({ dev, production: !isStaging, analytics: true, avatars: true });
// Los widgets de /embed/ se pueden insertar en cualquier web y no cargan analítica (SiteChrome la quita).
const embedCsp = buildCsp({ dev, production: !isStaging, frameAncestors: "*" });

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Las APIs que reciben POST se llaman con barra final (/api/leads/, /api/stripe/webhook/): un 308 sobre POST rompe a
  // algunos clientes y Stripe no sigue redirecciones.
  trailingSlash: true,
  // Hostinger: el builder anuncia ~60 CPUs pero limita hilos por proceso; con 60 workers el build aborta (Mobility L-014).
  // globalNotFound: el sitio tiene varios layouts raíz: (es), (intl)/[locale], admin y (nf) (#40).
  // proxyClientMaxBodySize: con proxy.ts Next lee y copia en memoria el cuerpo de cada petición antes de llegar a la ruta (10 MB por
  // defecto), de modo que el corte de 64 KB de /api/mcp no evita esa lectura. 128 KB limita lo que un cliente puede obligar a retener
  // y deja margen sobre el mayor envío válido (el formulario de presupuesto con diagnóstico mide unos 54 KB) y sobre una llamada MCP (64 KB).
  // Por encima del tope Next no corta: trunca el cuerpo en silencio. Por eso el webhook de Stripe (eventos de hasta ~512 KB) queda
  // fuera del matcher de src/proxy.ts y no se le aplica este límite.
  experimental: { cpus: Number(process.env.NEXT_BUILD_CPUS) || 4, globalNotFound: true, proxyClientMaxBodySize: "128kb" },
  // Direcciones cortas de la política de privacidad (verificación de marca de Google OAuth y enlaces habituales).
  async redirects() {
    return [
      { source: "/en/privacy/", destination: "/en/privacy-notice/", permanent: true },
      { source: "/privacy/", destination: "/en/privacy-notice/", permanent: true },
      { source: "/privacy-policy/", destination: "/en/privacy-notice/", permanent: true },
      { source: "/en/privacy-policy/", destination: "/en/privacy-notice/", permanent: true },
    ];
  },
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      // Como en Mobility: Hostinger sirve siempre por HTTPS con el certificado gratuito.
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ];
    if (isStaging) base.push({ key: "X-Robots-Tag", value: "noindex, nofollow" });
    return [
      // Los widgets de /embed/ se pueden insertar en cualquier web; el resto del sitio, en ninguna.
      { source: "/embed/:path*", headers: [...base, { key: "Content-Security-Policy", value: embedCsp }] },
      { source: "/:path((?!embed/).*)", headers: [...base, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: csp }] },
      // No se añade aquí Vary: Accept para las páginas HTML: Next 16 lo pisa al servirlas (app-page-runtime.js hace
      // res.setHeader('Vary', ...)). La variante Markdown sí lo lleva (src/proxy.ts). Ver docs/PLATFORM-PORT.md, U3.
    ];
  },
};

export default nextConfig;
