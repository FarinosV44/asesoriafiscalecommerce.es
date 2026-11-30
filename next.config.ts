import type { NextConfig } from "next";

// Misma regla que src/content/site.ts (D-027): SITE_ENV manda; sin definir, el build es producción.
const isStaging = (process.env.SITE_ENV ?? (process.env.NODE_ENV === "production" ? "production" : "staging")) !== "production";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  trailingSlash: true,
  // Hostinger: el builder anuncia ~60 CPUs pero limita hilos por proceso; con 60 workers el build aborta (Mobility L-014).
  // globalNotFound: el sitio tiene dos layouts raíz, (es) e (intl)/[locale] (#40).
  // proxyClientMaxBodySize: con proxy.ts Next lee y copia en memoria el cuerpo de cada petición antes de llegar a la ruta (10 MB por
  // defecto), de modo que el corte de 64 KB de /api/mcp no evita esa lectura. 128 KB limita lo que un cliente puede obligar a retener
  // y deja margen sobre el mayor envío válido (el formulario de presupuesto con diagnóstico mide unos 54 KB) y sobre una llamada MCP (64 KB).
  experimental: { cpus: Number(process.env.NEXT_BUILD_CPUS) || 4, globalNotFound: true, proxyClientMaxBodySize: "128kb" },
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
      { source: "/embed/:path*", headers: [...base, { key: "Content-Security-Policy", value: "frame-ancestors *" }] },
      { source: "/:path((?!embed/).*)", headers: [...base, { key: "X-Frame-Options", value: "DENY" }, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
    ];
  },
};

export default nextConfig;
