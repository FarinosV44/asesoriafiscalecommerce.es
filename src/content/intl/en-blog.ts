/**
 * Blog en inglés (D-098): rutas, gemelos españoles, hreflang y la puerta del menú. Todo sale de `blog-en/index.ts` (los artículos y
 * sus pares) y de las mismas reglas de indexación que el resto de páginas inglesas (`isEnIndexable`). Con cero artículos nada de
 * esto aparece: sin índice, sin enlace en el menú, sin entradas de sitemap ni de llms.txt. Solo depende del registro español y de
 * `en-content.ts`, así que `intl/index.ts` puede consultarlo sin ciclos.
 */
import { getPage } from "@/content/registry";
import type { ContentPage } from "@/content/schema";
import { site } from "@/content/site";
import { enPosts, esPairs } from "./blog-en";
import { isEnIndexable } from "./en-content";

export const EN_BLOG_HUB = "/en/blog/";
export const ES_BLOG_HUB = "/blog/";

/**
 * Artículos que hacen falta para enlazar el blog inglés desde el menú, el pie, la portada y el selector de idioma (D-098: uno
 * basta; el propietario prefiere que aparezca con la primera guía). Una sola constante para subirla si se quiere un mínimo mayor.
 */
export const EN_BLOG_NAV_MIN = 1;

/** Del más reciente al más antiguo; a igual fecha, por slug, para que el orden sea estable. */
export function enBlogPosts(): ContentPage[] {
  return [...enPosts].sort((a, b) => b.article!.publishedAt.localeCompare(a.article!.publishedAt) || a.slug.localeCompare(b.slug));
}

export const getEnPost = (slug: string): ContentPage | undefined => enPosts.find((p) => p.slug === slug);
export const enPostPath = (p: Pick<ContentPage, "slug">): string => `/en/blog/${p.slug}/`;

/** El blog inglés existe (al menos un artículo): hay índice y rutas de artículo. */
export const isEnBlogLive = (): boolean => enPosts.length > 0;
/** Se enlaza desde menú, pie, portada inglesa y selector de idioma. */
export const isEnBlogNavVisible = (): boolean => enPosts.length >= EN_BLOG_NAV_MIN;
/** El índice se indexa solo si lo están todos sus artículos (como los demás índices ingleses). */
export const isEnBlogHubIndexable = (): boolean => isEnBlogLive() && enPosts.every(isEnIndexable);

/** Artículo español equivalente a uno inglés, si existe. */
export function esTwinOfEn(enSlug: string): ContentPage | undefined {
  const es = esPairs[enSlug];
  return es ? getPage("articulo", es) : undefined;
}
/** Artículo inglés equivalente a uno español, si existe. */
export function enTwinOfEs(esSlug: string): ContentPage | undefined {
  const slug = Object.entries(esPairs).find(([, es]) => es === esSlug)?.[0];
  return slug ? getEnPost(slug) : undefined;
}
export const esPostPath = (esSlug: string): string => `/blog/${esSlug}/`;

/** hreflang de un artículo inglés: con gemelo, par recíproco con x-default = inglés (D-066); sin gemelo, ninguno (solo canónica propia). */
export function enPostAlternates(enSlug: string): Record<string, string> {
  const es = esPairs[enSlug];
  if (!es) return {};
  const en = `${site.url}/en/blog/${enSlug}/`;
  return { "es-ES": `${site.url}${esPostPath(es)}`, en, "x-default": en };
}

/** El par de índices /blog/ ↔ /en/blog/, siempre declarado; x-default es el inglés (como `enHubAlternates`). */
export function enBlogHubAlternates(): Record<string, string> {
  const en = `${site.url}${EN_BLOG_HUB}`;
  return { "es-ES": `${site.url}${ES_BLOG_HUB}`, en, "x-default": en };
}

/**
 * Para una página española del blog: su equivalente inglés, o undefined mientras no exista o no sea indexable (como
 * `enAlternatesForEsPath`). Un artículo español sin gemelo conserva su hreflang por defecto.
 */
export function enBlogAlternatesForEsPath(esPath: string): Record<string, string> | undefined {
  if (esPath === ES_BLOG_HUB) return isEnBlogHubIndexable() ? enBlogHubAlternates() : undefined;
  const esSlug = /^\/blog\/([a-z0-9-]+)\/$/.exec(esPath)?.[1];
  if (!esSlug) return undefined;
  const en = enTwinOfEs(esSlug);
  return en && isEnIndexable(en) ? enPostAlternates(en.slug) : undefined;
}
