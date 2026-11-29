import { connection } from "next/server";
import { isProduction, site } from "@/content/site";

/**
 * robots.txt como texto, porque los metadatos de Next no admiten Content-Signal (como en Mobility).
 * Fuera de producción, cerrado a todos. En producción, buscadores y asistentes de IA pueden leer y
 * citar (search, ai-input), pero no entrenar modelos (ai-train=no). Se cambia aquí si el despacho decide otra cosa.
 */
export async function GET() {
  await connection(); // se lee el entorno del servidor en cada petición, no el del momento de compilar
  const body = isProduction
    ? [
        "User-Agent: *",
        "Content-Signal: search=yes, ai-input=yes, ai-train=no",
        "Allow: /",
        "Allow: /api/mcp/",
        "Allow: /api/md/",
        "Disallow: /api/",
        "Disallow: /interno/",
        "Disallow: /admin/",
        "Disallow: /embed/",
        "",
        `Sitemap: ${site.url}/sitemap.xml`,
        "",
      ].join("\n")
    : "User-Agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
