import { PRIVATE_ROBOTS_PREFIXES } from "@/lib/security/private-paths";

/**
 * robots.txt como texto, porque los metadatos de Next no admiten Content-Signal (como en Mobility).
 * Fuera de producción, cerrado a todos. En producción, buscadores y asistentes de IA pueden leer y citar (search,
 * ai-input), pero no entrenar modelos (ai-train=no). Las rutas de la plataforma (PRIVATE_ROBOTS_PREFIXES) se excluyen
 * siempre, además de llevar X-Robots-Tag noindex desde src/proxy.ts.
 */
export function robotsTxt(isProduction: boolean, siteUrl: string): string {
  if (!isProduction) return "User-Agent: *\nDisallow: /\n";
  const platform = PRIVATE_ROBOTS_PREFIXES.filter((p) => p !== "/admin").map((p) => `Disallow: ${p}/`);
  return [
    "User-Agent: *",
    "Content-Signal: search=yes, ai-input=yes, ai-train=no",
    "Allow: /",
    "Allow: /api/mcp/",
    "Allow: /api/md/",
    "Disallow: /api/",
    "Disallow: /interno/",
    "Disallow: /admin/",
    "Disallow: /embed/",
    ...platform,
    "",
    `Sitemap: ${siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
}
