import { hubCopy, hubPath, intlPages, intlPagesOf, intlPath, isIntlIndexable } from "@/content/intl";
import { enHubCopy, enHubPath, enKinds, enPages, enPagesOf, enPathOf, isEnHubIndexable, isEnIndexable, type EnKind } from "@/content/intl/en-content";
import { enStatic } from "@/content/intl/en-static";
import { intentPriority, intlLocales, type IntlLocale } from "@/content/intl/types";
import { indexUnreviewed } from "@/content/site";
import type { AgentPage } from "./catalog";

/**
 * Páginas comerciales extranjeras para agentes (llms.txt, Markdown y MCP): los índices por idioma, las páginas de servicio de los
 * cinco idiomas (src/content/intl), países, marketplaces y soluciones en inglés (D-083) y las páginas inglesas sueltas
 * (quiénes somos, contacto, presupuesto). Cada una usa la misma puerta que el sitemap (src/app/sitemap.ts): si el sitemap
 * no la anuncia, aquí tampoco, y al revés. Una prueba (tests/unit/llms-coverage.test.ts) lo comprueba.
 */
type Entry = Omit<AgentPage, "url" | "lang">;

/** Un índice de idioma se publica solo con todas sus páginas P0 indexables (misma regla que el sitemap). */
export const isIntlHubIndexable = (l: IntlLocale): boolean => intlPagesOf(l).filter((p) => intentPriority[p.key] === "P0").every(isIntlIndexable);

export function intlAgentPages(): Entry[] {
  const out: Entry[] = [];
  for (const l of intlLocales) if (isIntlHubIndexable(l)) out.push({ path: hubPath(l), kind: "seccion", title: hubCopy[l].h1, description: hubCopy[l].metaDescription });
  for (const p of intlPages.filter(isIntlIndexable)) out.push({ path: intlPath(p), kind: "pagina", title: p.h1, description: p.metaDescription });
  for (const k of enKinds.filter(isEnHubIndexable)) out.push({ path: enHubPath(k), kind: "seccion", title: enHubCopy[k].h1, description: enHubCopy[k].metaDescription });
  for (const p of enPages.filter(isEnIndexable)) out.push({ path: enPathOf(p), kind: "pagina", title: p.h1, description: p.metaDescription });
  // Quiénes somos, contacto y presupuesto en inglés. El presupuesto al instante sale en el catálogo principal (misma puerta).
  for (const p of enStatic) {
    if (!p.meta || (p.unreviewed && !indexUnreviewed)) continue;
    out.push({ path: p.en, kind: p.key === "about" ? "pagina" : "contacto", title: p.label, description: p.meta.description });
  }
  return out;
}

/**
 * Rutas que el sitemap emite por sus propias secciones (con su hreflang propio), no por la lista del catálogo español. Las
 * páginas inglesas sueltas (quiénes somos, contacto, presupuesto) no entran: el sitemap las emite desde el catálogo.
 */
export function intlSectionPaths(): Set<string> {
  const statics = new Set(enStatic.map((p) => p.en));
  return new Set(intlAgentPages().map((p) => p.path).filter((p) => !statics.has(p)));
}

/** Índices ingleses de países, marketplaces y soluciones, y de cada idioma, con sus páginas hijas indexables. */
export const intlHubKind = (path: string): EnKind | undefined => enKinds.find((k) => enHubPath(k) === path);
export const intlHubLocale = (path: string): IntlLocale | undefined => intlLocales.find((l) => hubPath(l) === path);
export const enKindPaths = (k: EnKind): string[] => enPagesOf(k).filter(isEnIndexable).map(enPathOf);
export const intlLocalePaths = (l: IntlLocale): string[] => intlPagesOf(l).filter(isIntlIndexable).map(intlPath);
