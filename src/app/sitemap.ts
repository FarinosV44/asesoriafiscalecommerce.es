import type { MetadataRoute } from "next";
import { pageByPath } from "@/content/registry";
import { hubAlternates, hubPath, intlAlternates, intlPages, intlPagesOf, intlPath, isIntlIndexable } from "@/content/intl";
import { enAlternates, enAlternatesForEsPath, enHubAlternates, enHubPath, enKinds, enPages, enPathOf, esHubPath, esPathOfEn, isEnHubIndexable, isEnIndexable } from "@/content/intl/en-content";
import { enStatic, enStaticAlternates } from "@/content/intl/en-static";
import { enBlogAlternatesForEsPath, enBlogHubAlternates, enBlogPosts, enPostAlternates, enPostPath, EN_BLOG_HUB, ES_BLOG_HUB, esPostPath } from "@/content/intl/en-blog";
import { esPairs } from "@/content/intl/blog-en";
import { TOOLS_EN_HUB, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { intentPriority, intlLocales } from "@/content/intl/types";
import { legalSitemapEntries } from "@/content/legal/visibility";
import { indexUnreviewed, site } from "@/content/site";
import { agentCatalog } from "@/lib/agent/catalog";
import { intlSectionPaths } from "@/lib/agent/intl-catalog";
import { esHubToolsAlternates, esToolAlternates, hubToolsAlternates, toolAlternates } from "@/lib/tools-en-seo";

/**
 * Mismo catálogo que llms.txt, Markdown y MCP: solo lo indexable (src/lib/agent/catalog.ts).
 * Las páginas internacionales (#40) entran solo con revisión jurídica, lingüística y de capacidad aprobada, con sus hreflang.
 * Las herramientas inglesas (U2) y sus equivalentes españolas llevan hreflang recíproco; el catálogo ya las filtra por la misma puerta.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const enToolPaths = new Set<string>([TOOLS_EN_HUB, ...toolsEn.map(toolEnPath)]);
  // Las páginas españolas solo declaran la inglesa si las herramientas se indexan (D-024): `undefined` si no.
  const hubAlt = esHubToolsAlternates();
  const esAlternatesByPath = new Map<string, Record<string, string>>();
  if (hubAlt) esAlternatesByPath.set("/herramientas/", hubAlt);
  for (const t of toolsEn) {
    const alt = esToolAlternates(t);
    if (alt) esAlternatesByPath.set(`/herramientas/${t.esSlug}/`, alt);
  }
  // Planes: /planes/ ↔ /en/plans/ con hreflang recíproco.
  const plansAlt = { "es-ES": `${site.url}/planes/`, en: `${site.url}/en/plans/`, "x-default": `${site.url}/planes/` };
  esAlternatesByPath.set("/planes/", plansAlt);
  esAlternatesByPath.set("/en/plans/", plansAlt);
  // Países, marketplaces y soluciones con versión inglesa (D-083): la española declara la inglesa solo si esta es indexable.
  for (const k of enKinds) {
    const alt = enAlternatesForEsPath(esHubPath(k));
    if (alt) esAlternatesByPath.set(esHubPath(k), alt);
  }
  for (const p of enPages) {
    const alt = enAlternatesForEsPath(esPathOfEn(p));
    if (alt) esAlternatesByPath.set(esPathOfEn(p), alt);
  }
  for (const p of enStatic) {
    if (p.unreviewed && !indexUnreviewed) continue; // cerrada: no se anuncia ni su hreflang
    esAlternatesByPath.set(p.es, enStaticAlternates(p));
    esAlternatesByPath.set(p.en, enStaticAlternates(p)); // las inglesas que también están en el catálogo (llms.txt) salen una sola vez, aquí
  }
  // Blog (D-098): el índice español declara el inglés si este se indexa; cada artículo español con gemelo, también.
  const blogHubAlt = enBlogAlternatesForEsPath(ES_BLOG_HUB);
  if (blogHubAlt) esAlternatesByPath.set(ES_BLOG_HUB, blogHubAlt);
  for (const esSlug of Object.values(esPairs)) {
    const alt = enBlogAlternatesForEsPath(esPostPath(esSlug));
    if (alt) esAlternatesByPath.set(esPostPath(esSlug), alt);
  }
  const catalog = agentCatalog();
  const enBlogPaths = new Set<string>([EN_BLOG_HUB, ...enBlogPosts().map(enPostPath)]);
  // Las páginas extranjeras del catálogo (índices por idioma, servicios, países, marketplaces, soluciones) salen por sus propias secciones, con su hreflang.
  const intlOwn = intlSectionPaths();
  const es = catalog
    .filter((p) => !enToolPaths.has(p.path) && !enBlogPaths.has(p.path) && !intlOwn.has(p.path))
    .map((p) => {
      const content = pageByPath(p.path);
      const alternates = esAlternatesByPath.get(p.path);
      return { url: p.url, lastModified: content ? new Date(content.review.updatedAt) : now, ...(alternates ? { alternates: { languages: alternates } } : {}) };
    });
  const enTools = catalog
    .filter((p) => enToolPaths.has(p.path))
    .map((p) => {
      const t = toolsEn.find((x) => toolEnPath(x) === p.path);
      return { url: p.url, lastModified: t ? new Date(t.review.updatedAt) : now, alternates: { languages: t ? toolAlternates(t) : hubToolsAlternates() } };
    });
  // Blog inglés (D-098): el catálogo ya solo trae lo indexable. El índice declara el par con el español; cada artículo, el suyo
  // (sin gemelo, ninguno: solo canónica propia).
  const enBlog = catalog
    .filter((p) => enBlogPaths.has(p.path))
    .map((p) => {
      const post = enBlogPosts().find((x) => enPostPath(x) === p.path);
      if (!post) return { url: p.url, lastModified: now, alternates: { languages: enBlogHubAlternates() } };
      const languages = enPostAlternates(post.slug);
      return { url: p.url, lastModified: new Date(post.review.updatedAt), ...(Object.keys(languages).length ? { alternates: { languages } } : {}) };
    });
  const intl = intlPages.filter(isIntlIndexable).map((p) => ({
    url: `${site.url}${intlPath(p)}`,
    lastModified: new Date(p.review.updatedAt),
    alternates: { languages: intlAlternates(p.key) },
  }));
  const enContent = [
    ...enKinds.filter(isEnHubIndexable).map((k) => ({ url: `${site.url}${enHubPath(k)}`, lastModified: now, alternates: { languages: enHubAlternates(k) } })),
    ...enPages.filter(isEnIndexable).map((p) => ({ url: `${site.url}${enPathOf(p)}`, lastModified: new Date(p.review.updatedAt), alternates: { languages: enAlternates(p) } })),
  ];
  const inCatalog = new Set(catalog.map((p) => p.path));
  const enStaticEntries = enStatic.filter((p) => !inCatalog.has(p.en) && (!p.unreviewed || indexUnreviewed)).map((p) => ({ url: `${site.url}${p.en}`, lastModified: now, alternates: { languages: enStaticAlternates(p) } }));
  const hubs = intlLocales
    .filter((l) => intlPagesOf(l).filter((p) => intentPriority[p.key] === "P0").every(isIntlIndexable))
    .map((l) => ({ url: `${site.url}${hubPath(l)}`, lastModified: now, alternates: { languages: hubAlternates() } }));
  // Condiciones y encargo de tratamiento: borradores del letrado. Solo con la plataforma abierta o el texto aprobado (B1).
  return [...es, ...hubs, ...intl, ...enContent, ...enStaticEntries, ...enTools, ...enBlog, ...legalSitemapEntries()];
}
