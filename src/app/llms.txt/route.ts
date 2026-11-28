import { pages, pathOf } from "@/content/registry";
import { site } from "@/content/site";
import { tools } from "@/content/tools";

/** Resumen legible para asistentes de IA (propuesta llms.txt). No promete resultados de posicionamiento. */
export function GET() {
  const lines = [
    `# ${site.name}`,
    "",
    `> Servicios fiscales, de EPR, cumplimiento de productos y jurídicos para empresas de comercio electrónico en España y Europa. Respaldo jurídico de ${site.legalBacking}. Contacto: ${site.phone}, ${site.email}.`,
    "",
    "## Páginas",
    ...pages.map((p) => `- [${p.h1}](${site.url}${pathOf(p)}): ${p.metaDescription}`),
    "",
    "## Herramientas",
    ...tools.map((t) => `- [${t.name}](${site.url}/herramientas/${t.slug}/): ${t.metaDescription}`),
  ];
  return new Response(lines.join("\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
