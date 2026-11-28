import type { MetadataRoute } from "next";
import { pageByPath } from "@/content/registry";
import { hubAlternates, hubPath, intlAlternates, intlPages, intlPagesOf, intlPath, isIntlIndexable } from "@/content/intl";
import { intentPriority, intlLocales } from "@/content/intl/types";
import { site } from "@/content/site";
import { agentCatalog } from "@/lib/agent/catalog";

/**
 * Mismo catálogo que llms.txt, Markdown y MCP: solo lo indexable (src/lib/agent/catalog.ts).
 * Las páginas internacionales (#40) entran solo con revisión jurídica, lingüística y de capacidad aprobada, con sus hreflang.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const es = agentCatalog().map((p) => {
    const content = pageByPath(p.path);
    return { url: p.url, lastModified: content ? new Date(content.review.updatedAt) : now };
  });
  const intl = intlPages.filter(isIntlIndexable).map((p) => ({
    url: `${site.url}${intlPath(p)}`,
    lastModified: new Date(p.review.updatedAt),
    alternates: { languages: intlAlternates(p.key) },
  }));
  const hubs = intlLocales
    .filter((l) => intlPagesOf(l).filter((p) => intentPriority[p.key] === "P0").every(isIntlIndexable))
    .map((l) => ({ url: `${site.url}${hubPath(l)}`, lastModified: now, alternates: { languages: hubAlternates() } }));
  return [...es, ...hubs, ...intl];
}
