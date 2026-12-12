import { articles } from "./pages/articles";
import { amazonArticles } from "./pages/articles-amazon";
import { seoArticles } from "./pages/articles-seo";
import { dec11Articles } from "./pages/articles-dic11";
import { dec12Articles } from "./pages/articles-dic12";
import { extraCountries, extraMarketplaces, extraServices, extraSolutions } from "./pages/extra";
import { channelPages } from "./pages/channels";
import { countries } from "./pages/countries";
import { marketplaces } from "./pages/marketplaces";
import { services } from "./pages/services";
import { solutions } from "./pages/solutions";
import { kindBase, pageSchema, type ContentPage, type PageKind } from "./schema";
import { indexUnreviewed } from "./site";

export const pages: ContentPage[] = [...services, ...extraServices, ...countries, ...extraCountries, ...marketplaces, ...extraMarketplaces, ...channelPages, ...solutions, ...extraSolutions, ...articles, ...amazonArticles, ...seoArticles, ...dec11Articles, ...dec12Articles].map((p) =>
  pageSchema.parse(p),
);

export function pagesOf(kind: PageKind): ContentPage[] {
  return pages.filter((p) => p.kind === kind);
}

export function getPage(kind: PageKind, slug: string): ContentPage | undefined {
  return pages.find((p) => p.kind === kind && p.slug === slug);
}

export function pathOf(p: Pick<ContentPage, "kind" | "slug">): string {
  return `${kindBase[p.kind]}/${p.slug}/`;
}

export function pageByPath(path: string): ContentPage | undefined {
  return pages.find((p) => pathOf(p) === path);
}

/** Artículos del blog, del más reciente al más antiguo. */
export function articlesByDate(): ContentPage[] {
  return pagesOf("articulo").sort((a, b) => b.article!.publishedAt.localeCompare(a.article!.publishedAt));
}

/** "28 de noviembre de 2026", sin depender del reloj ni de la zona horaria del visitante. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}

/** Contenido jurídico sin aprobar no se indexa salvo que se active INDEX_UNREVIEWED. */
export function isIndexable(p: ContentPage): boolean {
  return p.review.status === "approved" || indexUnreviewed;
}
