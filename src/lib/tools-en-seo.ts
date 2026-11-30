import { toolEnPath, TOOLS_EN_HUB, type ToolEn } from "@/content/intl/tools-en";
import { site } from "@/content/site";
import { toolsIndexable } from "@/lib/agent/catalog";

/**
 * hreflang de las herramientas inglesas. La española y la inglesa son equivalentes reales (D-024); la española solo se anuncia si
 * las herramientas son indexables (misma puerta que el sitemap y llms.txt). x-default es el inglés.
 */
export function toolAlternates(t: Pick<ToolEn, "slug" | "esSlug">): Record<string, string> {
  const url = `${site.url}${toolEnPath(t)}`;
  return { ...(toolsIndexable() ? { "es-ES": `${site.url}/herramientas/${t.esSlug}/` } : {}), en: url, "x-default": url };
}

/** hreflang del índice: /herramientas/ ↔ /en/tools/. */
export function hubToolsAlternates(): Record<string, string> {
  const url = `${site.url}${TOOLS_EN_HUB}`;
  return { ...(toolsIndexable() ? { "es-ES": `${site.url}/herramientas/` } : {}), en: url, "x-default": url };
}

/** Lo mismo para el índice español `/herramientas/`: undefined (solo español) si las herramientas no se indexan. */
export const esHubToolsAlternates = (): Record<string, string> | undefined => (toolsIndexable() ? hubToolsAlternates() : undefined);

/** Alternates que la página española de una herramienta con equivalente inglés debe declarar, o undefined si no lo tiene o no se indexa. */
export function esToolAlternates(t: Pick<ToolEn, "slug" | "esSlug">): Record<string, string> | undefined {
  return toolsIndexable() ? toolAlternates(t) : undefined;
}
