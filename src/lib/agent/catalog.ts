import { legalWatchReview } from "@/content/legal-watch";
import { isIndexable, pages, pagesOf, pathOf } from "@/content/registry";
import { kindBase, type PageKind } from "@/content/schema";
import { indexUnreviewed, site } from "@/content/site";
import { blogCopy } from "@/components/blog/copy";
import { EN_BLOG_HUB, enBlogPosts, enPostPath, isEnBlogHubIndexable } from "@/content/intl/en-blog";
import { isEnIndexable } from "@/content/intl/en-content";
import { hubEn, TOOLS_EN_HUB, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { tools } from "@/content/tools";
import { RULES_REVIEW_STATUS } from "@/rules/engine";
import { isNoindexPath } from "@/lib/security/private-paths";
import { enKindPaths, intlAgentPages, intlHubKind, intlHubLocale, intlLocalePaths } from "./intl-catalog";

export type AgentKind = "inicio" | "seccion" | "pagina" | "articulo" | "herramienta" | "novedades" | "contacto";

export type AgentLang = "es" | "en" | "fr" | "de" | "it" | "nl";

export type AgentPage = {
  url: string;
  path: string;
  /** Idioma del texto de la página (el prefijo de la ruta: /en/, /fr/...; sin prefijo, español). */
  lang: AgentLang;
  kind: AgentKind;
  title: string;
  description: string;
};

const hub = (kind: Exclude<PageKind, "articulo"> | "articulo", title: string, description: string): Omit<AgentPage, "url" | "lang"> => ({
  path: `${kindBase[kind]}/`,
  kind: "seccion",
  title,
  description,
});

/** Páginas comerciales sin contenido jurídico propio: siempre visibles. */
const fixed: Omit<AgentPage, "url" | "lang">[] = [
  { path: "/", kind: "inicio", title: site.name, description: `Asesoría fiscal, EPR, cumplimiento de productos y servicios jurídicos para tiendas online y vendedores de marketplaces en España y Europa. Respaldo jurídico de ${site.legalBacking}.` },
  hub("servicio", "Servicios", "Catálogo de servicios: IVA internacional, OSS e IOSS, representación fiscal, EPR y envases, GPSR y abogados ecommerce."),
  hub("pais", "Países", "Obligaciones de IVA y envases para vender online en cada país europeo."),
  hub("marketplace", "Marketplaces", "Obligaciones según el canal: Amazon FBA, Pan-European FBA, Shopify y TikTok Shop."),
  hub("solucion", "Soluciones", "Incidencias de vendedores online: cuentas suspendidas, fondos retenidos, LUCID, inspecciones y adaptación legal."),
  hub("articulo", "Blog", "Artículos sobre fiscalidad y normativa para vender online, con fuentes oficiales."),
  { path: "/herramientas/", kind: "seccion", title: "Herramientas gratuitas", description: `Evaluadores de obligaciones, hoja de ruta de lanzamiento, comprobador de NIF-IVA (VIES), calendario fiscal y calculadora de IVA. Gratis, sin registro.${indexUnreviewed ? " El presupuesto al instante de alta de IVA y representación fiscal está en su propia página." : ""}` },
  { path: "/herramientas/integrar/", kind: "seccion", title: "Insertar las herramientas en otra web", description: "Código iframe para insertar las herramientas gratuitas en webs de terceros." },
  { path: "/presupuesto/", kind: "contacto", title: "Pedir presupuesto", description: "Formulario de solicitud de presupuesto cerrado. Lo rellena una persona; no admite envíos automáticos." },
  { path: "/contacto/", kind: "contacto", title: "Contacto", description: `Teléfono ${site.phone} y correo ${site.email}.` },
  { path: "/planes/", kind: "pagina", title: "Planes", description: "Planes de la plataforma de cumplimiento para ecommerce: Gratis, Control, Gestión con asesor y Empresa. Precios sin IVA." },
  { path: "/en/plans/", kind: "pagina", title: "Plans", description: "Compliance platform plans for ecommerce sellers: Free, Control, Managed with an adviser and Enterprise. Prices exclude VAT." },
  { path: "/tarifas/", kind: "pagina", title: "Tarifas", description: "Honorarios orientativos sin IVA de cada servicio: asesoría fiscal ecommerce, IVA en otros países, OSS, EPR, GPSR, textos legales y Amazon." },
  { path: "/quienes-somos/", kind: "pagina", title: "Quiénes somos", description: `Quién presta el servicio: ${site.legalBacking}.` },
];

export const toolsIndexable = () => RULES_REVIEW_STATUS === "approved" || indexUnreviewed;
export const legalWatchIndexable = () => legalWatchReview.status === "approved" || indexUnreviewed;

/**
 * Lo que se ofrece a buscadores y agentes de IA (sitemap, llms.txt, Markdown y MCP): exactamente lo
 * indexable. El contenido jurídico sin revisión humana nunca se anuncia (como en Mobility, #186).
 */
export function agentCatalog(): AgentPage[] {
  const list: Omit<AgentPage, "url" | "lang">[] = [...fixed];
  for (const p of pages.filter(isIndexable))
    list.push({ path: pathOf(p), kind: p.kind === "articulo" ? "articulo" : "pagina", title: p.h1, description: p.metaDescription });
  if (toolsIndexable()) for (const t of tools) list.push({ path: `/herramientas/${t.slug}/`, kind: "herramienta", title: t.name, description: t.metaDescription });
  // Herramientas en inglés (U2): mismo criterio de publicación que las españolas. Sus textos van en inglés.
  if (toolsIndexable()) {
    list.push({ path: TOOLS_EN_HUB, kind: "seccion", title: hubEn.metaTitle, description: hubEn.metaDescription + (indexUnreviewed ? " The instant itemised quote has its own page." : "") });
    for (const t of toolsEn) list.push({ path: toolEnPath(t), kind: "herramienta", title: t.name, description: t.metaDescription });
  }
  // Presupuesto al instante (D-096): sus textos de obligatoriedad están pendientes de revisión jurídica, así que sigue la puerta de D-039 (HOLD_UNREVIEWED).
  if (indexUnreviewed) {
    list.push({ path: "/presupuesto/instantaneo/", kind: "herramienta", title: "Presupuesto al instante", description: "Presupuesto desglosado de alta de IVA, representación fiscal, declaraciones, OSS y EPR: alta, primer año y renovación, con los honorarios publicados y los costes de terceros aparte." });
    list.push({ path: "/en/quote/instant/", kind: "herramienta", title: "Instant quote", description: "Itemised quote for Spanish VAT registration, fiscal representation, filings, OSS and packaging EPR: set-up, first year and renewal, from our published fees, with third-party costs listed apart." });
  }
  // Blog inglés (D-098): el índice con todos sus artículos indexables y cada artículo indexable. Con cero artículos, nada.
  if (isEnBlogHubIndexable()) list.push({ path: EN_BLOG_HUB, kind: "seccion", title: blogCopy.en.index.h1, description: blogCopy.en.index.metaDescription });
  for (const p of enBlogPosts().filter(isEnIndexable)) list.push({ path: enPostPath(p), kind: "articulo", title: p.h1, description: p.metaDescription });
  // Páginas comerciales extranjeras (índices por idioma, servicios, países, marketplaces, soluciones, quiénes somos, contacto y presupuesto): misma puerta que el sitemap.
  list.push(...intlAgentPages());
  if (legalWatchIndexable())
    list.push({ path: "/novedades-normativas/", kind: "novedades", title: "Novedades normativas", description: "Fechas de aplicación de DAC7, GPSR, accesibilidad, envases y la reforma del IVA digital." });
  // Las rutas de la plataforma (área privada, acceso, /admin) nunca se anuncian, aunque alguien las añada al contenido.
  return list.filter((p) => !isNoindexPath(p.path)).map((p) => ({ ...p, lang: langOf(p.path), url: `${site.url}${p.path}` }));
}

/** Idioma por el prefijo de la ruta. */
export function langOf(path: string): AgentLang {
  const first = path.split("/")[1];
  return first === "en" || first === "fr" || first === "de" || first === "it" || first === "nl" ? first : "es";
}

/** Páginas hijas de una sección, para su versión en Markdown. */
export function hubChildren(path: string): AgentPage[] {
  const kind = (Object.entries(kindBase) as [PageKind, string][]).find(([, base]) => `${base}/` === path)?.[0];
  const all = agentCatalog();
  if (kind) {
    const paths = new Set(pagesOf(kind).map(pathOf));
    return all.filter((p) => paths.has(p.path));
  }
  if (path === "/herramientas/") return all.filter((p) => p.kind === "herramienta" && p.path.startsWith("/herramientas/"));
  if (path === TOOLS_EN_HUB) return all.filter((p) => p.kind === "herramienta" && p.path.startsWith(TOOLS_EN_HUB));
  if (path === EN_BLOG_HUB) return all.filter((p) => p.kind === "articulo" && p.path.startsWith(EN_BLOG_HUB));
  const enKind = intlHubKind(path);
  if (enKind) {
    const paths = new Set(enKindPaths(enKind));
    return all.filter((p) => paths.has(p.path));
  }
  const locale = intlHubLocale(path);
  if (locale) {
    const paths = new Set(intlLocalePaths(locale));
    return all.filter((p) => paths.has(p.path));
  }
  return [];
}
