import type { MetadataRoute } from "next";
import { pageByPath } from "@/content/registry";
import { hubAlternates, hubPath, intlAlternates, intlPages, intlPagesOf, intlPath, isIntlIndexable } from "@/content/intl";
import { TOOLS_EN_HUB, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { intentPriority, intlLocales } from "@/content/intl/types";
import { legalSitemapEntries } from "@/content/legal/visibility";
import { site } from "@/content/site";
import { agentCatalog } from "@/lib/agent/catalog";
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
  const catalog = agentCatalog();
  const es = catalog
    .filter((p) => !enToolPaths.has(p.path))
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
  const intl = intlPages.filter(isIntlIndexable).map((p) => ({
    url: `${site.url}${intlPath(p)}`,
    lastModified: new Date(p.review.updatedAt),
    alternates: { languages: intlAlternates(p.key) },
  }));
  const hubs = intlLocales
    .filter((l) => intlPagesOf(l).filter((p) => intentPriority[p.key] === "P0").every(isIntlIndexable))
    .map((l) => ({ url: `${site.url}${hubPath(l)}`, lastModified: now, alternates: { languages: hubAlternates() } }));
  // Condiciones y encargo de tratamiento: borradores del letrado. Solo con la plataforma abierta o el texto aprobado (B1).
  return [...es, ...hubs, ...intl, ...enTools, ...legalSitemapEntries()];
}
