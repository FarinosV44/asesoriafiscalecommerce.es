import { legalWatch } from "@/content/legal-watch";
import { formatDate, pageByPath } from "@/content/registry";
import { categoryLabel, type ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { getToolEn, quotePathEn, TOOLS_EN_HUB, type ToolEn } from "@/content/intl/tools-en";
import { getTool, type Tool } from "@/content/tools";
import { sisterLive, sisterUrl } from "@/lib/sister";
import { agentCatalog, hubChildren, toolsIndexable } from "./catalog";

/**
 * Versión Markdown de cada página para agentes de IA (portado de Mobility, #186). Se genera desde
 * los mismos datos que la página, no desde el HTML, y solo para lo que está en el catálogo.
 */
const footer = [
  "---",
  `Fuente: ${site.name} (${site.url}). Información general, no es asesoramiento: cada caso requiere estudio.`,
  `Presupuesto: ${site.url}/presupuesto/ · Teléfono: ${site.phone} · Correo: ${site.email}`,
];

function contentMd(p: ContentPage, path: string): string[] {
  const out = [`# ${p.h1}`, "", `> ${p.intro}`, ""];
  if (p.article) out.push(`Publicado el ${formatDate(p.article.publishedAt)} · ${categoryLabel[p.article.category]}`, "");
  if (p.highlights.length) out.push(...p.highlights.map((h) => `- ${h}`), "");
  for (const s of p.sections) {
    out.push(`## ${s.h2}`, "", ...s.body.flatMap((b) => [b, ""]));
    if (s.bullets) out.push(...s.bullets.map((b) => `- ${b}`), "");
  }
  if (p.referral && sisterLive) out.push(`## ${p.referral.title}`, "", p.referral.text, "", `[${p.referral.linkLabel}](${sisterUrl(p.referral.place)})`, "");
  out.push("## Preguntas frecuentes", "");
  for (const f of p.faqs) out.push(`### ${f.q}`, "", f.a, "");
  out.push("## Fuentes", "", ...p.sources.map((s) => `- [${s.label}](${s.url})`), "");
  out.push(`Última revisión: ${formatDate(p.review.updatedAt)} · Estado: ${p.review.status === "approved" ? "revisado por profesional" : "pendiente de revisión"}`, "", `URL: ${site.url}${path}`, "");
  return out;
}

function toolMd(t: Tool, path: string): string[] {
  return [
    `# ${t.name}`,
    "",
    `> ${t.intro}`,
    "",
    `Herramienta interactiva gratuita, sin registro: ${site.url}${path}`,
    `Para insertarla en otra web: ${site.url}/herramientas/integrar/`,
    "",
    "## Preguntas frecuentes",
    "",
    ...t.faqs.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
    "## Fuentes",
    "",
    ...t.sources.map((s) => `- [${s.label}](${s.url})`),
    "",
  ];
}

const footerEn = (quotePath: string) => [
  "---",
  `Source: ${site.name} (${site.url}). General information, not advice: every case needs its own review.`,
  `Quote: ${site.url}${quotePath}#quote · Phone: ${site.phone} · Email: ${site.email}`,
];

function toolEnMd(t: ToolEn, path: string): string[] {
  return [
    `# ${t.name}`,
    "",
    `> ${t.intro}`,
    "",
    `Free interactive tool, no sign-up: ${site.url}${path}`,
    `Spanish version: ${site.url}/herramientas/${t.esSlug}/`,
    "",
    t.scope,
    "",
    "## Frequently asked questions",
    "",
    ...t.faqs.flatMap((f) => [`### ${f.q}`, "", f.a, ""]),
    "## Sources",
    "",
    ...t.sources.map((s) => `- [${s.label}](${s.url})`),
    "",
  ];
}

/** Markdown de una ruta del catálogo, o null si no está publicada para agentes. */
export function pageMarkdown(rawPath: string): string | null {
  const path = rawPath.endsWith("/") ? rawPath : `${rawPath}/`;
  const entry = agentCatalog().find((p) => p.path === path);
  if (!entry) return null;

  let body: string[];
  const content = pageByPath(path);
  const tool = path.startsWith("/herramientas/") ? getTool(path.split("/")[2] ?? "") : undefined;
  const toolEn = path.startsWith(`${TOOLS_EN_HUB}`) ? getToolEn(path.split("/")[3] ?? "") : undefined;
  if (content) body = contentMd(content, path);
  else if (tool) body = toolMd(tool, path);
  else if (toolEn) body = toolEnMd(toolEn, path);
  else if (entry.kind === "novedades")
    body = [
      "# Novedades normativas para vender online en la UE",
      "",
      ...[...legalWatch]
        .sort((a, b) => a.date.localeCompare(b.date))
        .flatMap((i) => [`## ${formatDate(i.date)} · ${i.title}`, "", i.summary, "", `A quién afecta: ${i.affects}`, `Fuente: [${i.source.label}](${i.source.url})${i.verified ? "" : " (fecha pendiente de verificación)"}`, ""]),
    ];
  else {
    const children = hubChildren(path);
    body = [`# ${entry.title}`, "", entry.description, ""];
    if (children.length) body.push(...children.map((c) => `- [${c.title}](${c.url}): ${c.description}`), "");
    body.push(`URL: ${entry.url}`, "");
  }
  // Las páginas inglesas de herramientas llevan el pie en inglés y el formulario inglés, no /presupuesto/.
  const foot = path.startsWith(TOOLS_EN_HUB) || path.startsWith("/en/plans/") || path.startsWith("/en/quote/") ? footerEn(toolEn ? quotePathEn(toolEn) : path.startsWith("/en/quote/") ? "/en/quote/" : "/en/") : footer;
  return [...body, ...foot, ""].join("\n");
}

/** llms.txt (propuesta llmstxt.org): índice de lo publicado, con enlace a la versión Markdown. */
export function llmsTxt(): string {
  const cat = agentCatalog();
  const md = (p: { path: string; title: string; description: string }) => `- [${p.title}](${site.url}/api/md${p.path}): ${p.description}`;
  const group = (title: string, kinds: string[]) => {
    const items = cat.filter((p) => kinds.includes(p.kind));
    return items.length ? [`## ${title}`, "", ...items.map(md), ""] : [];
  };
  return [
    `# ${site.name}`,
    "",
    `> Servicios fiscales, de EPR, cumplimiento de productos y jurídicos para empresas de comercio electrónico en España y Europa. Respaldo jurídico de ${site.legalBacking}. Contacto: ${site.phone}, ${site.email}.`,
    "",
    "Cada enlace apunta a la versión Markdown de la página. También responde en Markdown cualquier URL del sitio pedida con `Accept: text/markdown`.",
    `Servidor MCP de solo lectura: ${site.url}/api/mcp/ (ficha en ${site.url}/.well-known/mcp/server-card.json).` +
      // Las comprobaciones de cumplimiento solo se anuncian cuando están publicadas (D-021).
      (toolsIndexable() ? " Además de las páginas, ofrece comprobaciones de cumplimiento para vendedores internacionales (EPR, GPSR, IVA español, representación fiscal, envases, Amazon FBA, OSS/IOSS, entrada en mercados, calendario) y enlaces de presupuesto prellenados; ninguna herramienta envía solicitudes." : ""),
    "",
    ...group("Secciones", ["inicio", "seccion"]),
    ...group("Páginas", ["pagina", "novedades"]),
    ...group("Blog", ["articulo"]),
    ...group("Herramientas", ["herramienta"]),
    ...group("Contacto", ["contacto"]),
    "## Optional",
    "",
    `- [Todo el contenido en un archivo](${site.url}/llms-full.txt)`,
    "",
  ].join("\n");
}

/** llms-full.txt: todo el contenido publicado, en un único Markdown. */
export function llmsFullTxt(): string {
  return agentCatalog()
    .map((p) => pageMarkdown(p.path))
    .filter(Boolean)
    .join("\n\n");
}
