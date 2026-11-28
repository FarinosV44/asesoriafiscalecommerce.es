import { countries } from "./pages/countries";
import { marketplaces } from "./pages/marketplaces";
import { services } from "./pages/services";
import { solutions } from "./pages/solutions";
import { kindBase, pageSchema, type ContentPage, type PageKind } from "./schema";
import { indexUnreviewed } from "./site";

export const pages: ContentPage[] = [...services, ...countries, ...marketplaces, ...solutions].map((p) =>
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

/** Contenido jurídico sin aprobar no se indexa salvo que se active INDEX_UNREVIEWED. */
export function isIndexable(p: ContentPage): boolean {
  return p.review.status === "approved" || indexUnreviewed;
}
