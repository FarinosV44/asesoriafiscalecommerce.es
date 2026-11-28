import type { MetadataRoute } from "next";
import { isIndexable, pages, pathOf } from "@/content/registry";
import { indexUnreviewed, site } from "@/content/site";
import { tools } from "@/content/tools";
import { RULES_REVIEW_STATUS } from "@/rules/engine";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const fixed = ["/", "/servicios/", "/paises/", "/marketplaces/", "/soluciones/", "/blog/", "/herramientas/", "/presupuesto/", "/contacto/", "/quienes-somos/"];
  const content = pages.filter(isIndexable).map((p) => ({ path: pathOf(p), lastModified: new Date(p.review.updatedAt) }));
  const toolPaths = RULES_REVIEW_STATUS === "approved" || indexUnreviewed ? tools.map((t) => `/herramientas/${t.slug}/`) : [];
  return [
    ...fixed.map((p) => ({ url: `${site.url}${p}`, lastModified: now })),
    ...content.map((c) => ({ url: `${site.url}${c.path}`, lastModified: c.lastModified })),
    ...toolPaths.map((p) => ({ url: `${site.url}${p}`, lastModified: now })),
  ];
}
