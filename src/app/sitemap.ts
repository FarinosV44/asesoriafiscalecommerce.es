import type { MetadataRoute } from "next";
import { pageByPath } from "@/content/registry";
import { agentCatalog } from "@/lib/agent/catalog";

/** Mismo catálogo que llms.txt, Markdown y MCP: solo lo indexable (src/lib/agent/catalog.ts). */
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return agentCatalog().map((p) => {
    const content = pageByPath(p.path);
    return { url: p.url, lastModified: content ? new Date(content.review.updatedAt) : now };
  });
}
