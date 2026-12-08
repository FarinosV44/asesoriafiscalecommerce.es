import { legalWatch } from "@/content/legal-watch";
import { formatDate, pageByPath } from "@/content/registry";
import { formatBlogDate } from "@/components/blog/copy";
import { EN_BLOG_HUB, getEnPost } from "@/content/intl/en-blog";
import { categoryLabel, categoryLabelEn, type ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { getToolEn, quotePathEn, TOOLS_EN_HUB, type ToolEn } from "@/content/intl/tools-en";
import { getTool, type Tool } from "@/content/tools";
import { sisterLive, sisterUrl } from "@/lib/sister";
import { intlPages, intlPath } from "@/content/intl";
import type { IntlPage } from "@/content/intl/types";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { agentCatalog, hubChildren, toolsIndexable, type AgentPage } from "./catalog";

/**
 * Versión Markdown de cada página para agentes de IA (portado de Mobility, #186). Se genera desde
 * los mismos datos que la página, no desde el HTML, y solo para lo que está en el catálogo.
 */
const footer = [
  "---",
  `Fuente: ${site.name} (${site.url}). Información general, no es asesoramiento: cada caso requiere estudio.`,
  `Presupuesto: ${site.url}/presupuesto/ · Teléfono: ${site.phone} · Correo: ${site.email}`,
];

/** Textos fijos del Markdown de un artículo, por idioma (los artículos ingleses del blog, D-098, salen en inglés). */
const mdText = {
  es: { published: "Publicado el", faq: "Preguntas frecuentes", sources: "Fuentes", reviewed: "Última revisión", status: "Estado", approved: "revisado por profesional", pending: "pendiente de revisión" },
  en: { published: "Published on", faq: "Frequently asked questions", sources: "Sources", reviewed: "Last updated", status: "Status", approved: "reviewed by a lawyer", pending: "pending legal review" },
};

function contentMd(p: ContentPage, path: string, lang: "es" | "en" = "es"): string[] {
  const x = mdText[lang];
  const date = (iso: string) => formatBlogDate(iso, lang);
  const out = [`# ${p.h1}`, "", `> ${p.intro}`, ""];
  if (p.article) out.push(`${x.published} ${date(p.article.publishedAt)} · ${(lang === "es" ? categoryLabel : categoryLabelEn)[p.article.category]}`, "");
  if (p.highlights.length) out.push(...p.highlights.map((h) => `- ${h}`), "");
  for (const s of p.sections) {
    out.push(`## ${s.h2}`, "", ...s.body.flatMap((b) => [b, ""]));
    if (s.callout) out.push(`> **${s.callout.title}** ${s.callout.text}`, "");
    if (s.bullets) out.push(...s.bullets.map((b) => `- ${b}`), "");
  }
  if (p.referral && sisterLive) out.push(`## ${p.referral.title}`, "", p.referral.text, "", `[${p.referral.linkLabel}](${sisterUrl(p.referral.place)})`, "");
  out.push(`## ${x.faq}`, "");
  for (const f of p.faqs) out.push(`### ${f.q}`, "", f.a, "");
  out.push(`## ${x.sources}`, "", ...p.sources.map((s) => `- [${s.label}](${s.url})`), "");
  out.push(`${x.reviewed}: ${date(p.review.updatedAt)} · ${x.status}: ${p.review.status === "approved" ? x.approved : x.pending}`, "", `URL: ${site.url}${path}`, "");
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

/** Markdown de una página de servicio de un idioma extranjero (src/content/intl). Las etiquetas fijas van en inglés; el cuerpo, en el idioma de la página. */
function intlMd(p: IntlPage, path: string): string[] {
  const out = [`# ${p.h1}`, "", `> ${p.intro}`, ""];
  if (p.highlights.length) out.push(...p.highlights.map((h) => `- ${h}`), "");
  out.push("## Who it is for", "", ...p.forWhom.map((x) => `- ${x}`), "");
  for (const s of p.sections) {
    out.push(`## ${s.h2}`, "", ...s.body.flatMap((b) => [b, ""]));
    if (s.bullets) out.push(...s.bullets.map((b) => `- ${b}`), "");
  }
  out.push("## Scope", "", ...p.scope.map((x) => `- ${x}`), "");
  out.push("## Process", "", ...p.process.map((s, i) => `${i + 1}. **${s.title}** ${s.text}`), "");
  if (p.modalities?.length) out.push("## Ways to engage us", "", ...p.modalities.map((m) => `- **${m.name}** ${m.text}`), "");
  if (p.outcomes?.length) out.push("## What you get", "", ...p.outcomes.map((x) => `- ${x}`), "");
  out.push("## Documents usually requested", "", ...p.documents.map((x) => `- ${x}`), "");
  out.push("## What this service is not", "", p.notThis, "", p.provider, "");
  out.push("## FAQ", "");
  for (const f of p.faqs) out.push(`### ${f.q}`, "", f.a, "");
  out.push("## Sources", "", ...p.sources.map((s) => `- [${s.label}](${s.url})`), "");
  const reviewed = p.review.status === "approved" && p.review.legal === "approved" && p.review.linguistic === "approved";
  out.push(`Last updated: ${formatBlogDate(p.review.updatedAt, "en")} · Status: ${reviewed ? "reviewed by a lawyer" : "pending legal review"}`, "", `URL: ${site.url}${path}`, "");
  return out;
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
  const postEn = path.startsWith(EN_BLOG_HUB) && path !== EN_BLOG_HUB ? getEnPost(path.split("/")[3] ?? "") : undefined;
  const pageEn = enPages.find((p) => enPathOf(p) === path);
  const pageIntl = intlPages.find((p) => intlPath(p) === path);
  if (content) body = contentMd(content, path);
  else if (postEn) body = contentMd(postEn, path, "en");
  else if (pageEn) body = contentMd(pageEn, path, "en");
  else if (pageIntl) body = intlMd(pageIntl, path);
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
  // Las páginas que no están en español llevan el pie en inglés y el formulario inglés, no /presupuesto/.
  const quoteEn = toolEn ? quotePathEn(toolEn) : path === TOOLS_EN_HUB || path.startsWith("/en/plans/") ? "/en/" : "/en/quote/";
  const foot = entry.lang === "es" ? footer : footerEn(quoteEn);
  return [...body, ...foot, ""].join("\n");
}

/** Grupos de llms.txt: primero lo inglés (D-066, el inglés es el primer idioma), después otros idiomas y el español. */
const EN_GROUPS: { title: string; match: (path: string) => boolean }[] = [
  { title: "Countries, marketplaces and solutions (English)", match: (p) => /^\/en\/(countries|marketplaces|solutions)\//.test(p) },
  { title: "Free tools (English)", match: (p) => p.startsWith(TOOLS_EN_HUB) },
  { title: "Blog (English)", match: (p) => p.startsWith(EN_BLOG_HUB) },
  { title: "Plans, quotes and contact (English)", match: (p) => /^\/en\/(plans|quote|about|contact)\//.test(p) },
];
const ES_GROUPS: { title: string; kinds: string[] }[] = [
  { title: "Secciones", kinds: ["inicio", "seccion"] },
  { title: "Páginas", kinds: ["pagina", "novedades"] },
  { title: "Blog", kinds: ["articulo"] },
  { title: "Herramientas", kinds: ["herramienta"] },
  { title: "Contacto", kinds: ["contacto"] },
];

/**
 * llms.txt (propuesta llmstxt.org): índice de lo publicado, con enlace a la versión Markdown. Un solo archivo en la raíz, como pide la
 * propuesta (no define variantes por idioma): resumen en inglés primero, luego la parte en español. Las URL salen del mismo
 * catálogo que el sitemap, así que ninguna aparece en uno y falte en el otro.
 */
export function llmsTxt(): string {
  const cat = agentCatalog();
  const md = (p: { path: string; title: string; description: string }) => `- [${p.title}](${site.url}/api/md${p.path}): ${p.description}`;
  const section = (title: string, items: AgentPage[]) => (items.length ? [`## ${title}`, "", ...items.map(md), ""] : []);
  const english = cat.filter((p) => p.lang === "en");
  const grouped = new Set<string>();
  const englishSections = EN_GROUPS.flatMap((g) => {
    const items = english.filter((p) => g.match(p.path));
    for (const p of items) grouped.add(p.path);
    return section(g.title, items);
  });
  // Todo lo inglés que no cae en otro grupo (el índice /en/ y las páginas de servicio) va primero.
  const englishServices = section("Services (English, start at the home page)", english.filter((p) => !grouped.has(p.path)));
  const others = section("Other languages (Français, Deutsch, Italiano, Nederlands)", cat.filter((p) => p.lang !== "es" && p.lang !== "en"));
  const spanish = cat.filter((p) => p.lang === "es");
  return [
    `# ${site.name}`,
    "",
    `> European Commerce Compliance (ECC) advises foreign and EU e-commerce companies, sellers and brands on selling legally in Spain and Europe: Spanish VAT registration and fiscal representation, OSS and IOSS, Amazon FBA, packaging, WEEE and battery EPR, the GPSR responsible person, product compliance and e-commerce legal services. B2B, quote-based. Legal backing: ${site.legalBacking}. Contact: ${site.phone}, ${site.email}.`,
    "",
    "English is the first language of this site. The main entry points are listed under the English sections below: the home page (/en/), the service pages (VAT registration, fiscal representative, EPR, GPSR, Amazon), countries, marketplaces, solutions, the free tools, the blog, plans, the quote form and contact. Pages in French, German, Italian and Dutch and the Spanish originals are listed after them.",
    "Every link points to the Markdown version of a page. Any page of the site also answers in Markdown when requested with `Accept: text/markdown`.",
    `Read-only MCP server: ${site.url}/api/mcp/ (server card at ${site.url}/.well-known/mcp/server-card.json).` +
      // Las comprobaciones de cumplimiento solo se anuncian cuando están publicadas (D-021).
      (toolsIndexable() ? " Besides the pages it offers compliance checks for international sellers (EPR, GPSR, Spanish VAT, fiscal representation, packaging, Amazon FBA, OSS/IOSS, market entry, calendar) and pre-filled quote links; no tool sends requests." : ""),
    "",
    "Resumen en español: servicios fiscales, de EPR, cumplimiento de productos y jurídicos para empresas de comercio electrónico, sobre todo extranjeras, que venden en España y Europa. Respaldo jurídico de " + site.legalBacking + ". Las páginas españolas están al final, en las secciones en español. También responde en Markdown cualquier URL del sitio pedida con `Accept: text/markdown`.",
    "",
    ...englishServices,
    ...englishSections,
    ...others,
    ...ES_GROUPS.flatMap((g) => section(g.title, spanish.filter((p) => g.kinds.includes(p.kind)))),
    "## Optional",
    "",
    `- [All the content in one file / Todo el contenido en un archivo](${site.url}/llms-full.txt)`,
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
