/**
 * Modelo único del blog para español e inglés (D-098). Une los artículos españoles (registro) y los ingleses (blog-en) en un mismo
 * `BlogPost` con su ruta y su gemelo, de modo que el índice, las tarjetas y la plantilla de artículo no saben de qué idioma son.
 * Aquí no hay textos de interfaz (están en src/components/blog/copy.ts) ni se inventa nada: todo sale de los datos de cada página.
 */
import { amazonArticles } from "./pages/articles-amazon";
import { articlesByDate, pathOf } from "./registry";
import { articleCategories, categoryLabel, categoryLabelEn, type ArticleCategory, type ContentPage } from "./schema";
import { enBlogPosts, enPostPath, enTwinOfEs, esPostPath, esTwinOfEn, getEnPost, isEnBlogLive } from "./intl/en-blog";

export type BlogLang = "es" | "en";

export type BlogPost = {
  lang: BlogLang;
  page: ContentPage;
  /** Ruta del artículo, con barra final. */
  path: string;
  /** Equivalente en el otro idioma, si existe. */
  twin?: { path: string; page: ContentPage };
};

/** Portadas de índice por idioma. */
export const blogHubPath: Record<BlogLang, string> = { es: "/blog/", en: "/en/blog/" };

/** Mínimo de artículos para destacar uno en el índice (con menos, solo la rejilla). */
export const FEATURED_MIN_POSTS = 4;
/** Mínimo de artículos en dos categorías para mostrar el filtro por tema. */
export const FILTER_MIN_TOPICS = 2;
/** La banda de la serie de Amazon en inglés solo aparece con al menos estas guías. */
export const SERIES_MIN_POSTS_EN = 4;

function toPost(lang: BlogLang, page: ContentPage): BlogPost {
  if (lang === "es") {
    const en = enTwinOfEs(page.slug);
    return { lang, page, path: pathOf(page), ...(en ? { twin: { path: enPostPath(en), page: en } } : {}) };
  }
  const es = esTwinOfEn(page.slug);
  return { lang, page, path: enPostPath(page), ...(es ? { twin: { path: esPostPath(es.slug), page: es } } : {}) };
}

/** Artículos de un idioma, del más reciente al más antiguo. El inglés es vacío mientras no haya ninguno. */
export function blogPosts(lang: BlogLang): BlogPost[] {
  return (lang === "es" ? articlesByDate() : enBlogPosts()).map((p) => toPost(lang, p));
}

export function getBlogPost(lang: BlogLang, slug: string): BlogPost | undefined {
  if (lang === "es") {
    const p = articlesByDate().find((x) => x.slug === slug);
    return p ? toPost("es", p) : undefined;
  }
  const p = getEnPost(slug);
  return p ? toPost("en", p) : undefined;
}

export const isBlogLive = (lang: BlogLang): boolean => (lang === "es" ? true : isEnBlogLive());

export const categoryName = (lang: BlogLang, c: ArticleCategory): string => (lang === "es" ? categoryLabel : categoryLabelEn)[c];

export const categoryOf = (p: BlogPost): ArticleCategory => p.page.article!.category;

/** Categorías con artículos, con su recuento, en el orden en que aparecen en `articleCategories`. */
export function topicCounts(posts: BlogPost[]): { id: ArticleCategory; count: number }[] {
  return articleCategories.map((id) => ({ id, count: posts.filter((p) => categoryOf(p) === id).length })).filter((t) => t.count > 0);
}

/** El destacado: uno marcado `featured` (el más reciente de ellos) o, si no hay, el más reciente. Solo con `FEATURED_MIN_POSTS` o más. */
export function pickFeatured(posts: BlogPost[]): BlogPost | undefined {
  if (posts.length < FEATURED_MIN_POSTS) return undefined;
  return posts.find((p) => p.page.article?.featured) ?? posts[0];
}

/** Fecha de última modificación: la mayor de publicación y revisión (algún artículo se revisó antes de la fecha editorial). */
export const modifiedOf = (p: ContentPage): string => (p.review.updatedAt > p.article!.publishedAt ? p.review.updatedAt : p.article!.publishedAt);

/** «Revisado por un abogado» exige las dos cosas: estado aprobado y revisor con nombre. Sin revisor, no se muestra como revisado. */
export const isReviewed = (p: ContentPage): boolean => p.review.status === "approved" && Boolean(p.review.reviewer);

/** Texto de la tarjeta: el extracto propio o, sin él, la meta descripción. */
export const excerptOf = (p: ContentPage): string => p.article?.excerpt ?? p.metaDescription;

/** Artículos para seguir leyendo por artículo (D-057 enlazaba cuatro; ahora también hay filas de páginas relacionadas). */
export const KEEP_READING = 4;

/**
 * Hasta `n` artículos para seguir leyendo: primero la misma categoría y la misma serie, luego el resto, sin el propio ni los de
 * `exclude` (rutas que el artículo ya enlaza en su fila de páginas relacionadas, para no repetirlos).
 */
export function relatedPosts(post: BlogPost, n = KEEP_READING, exclude: string[] = []): BlogPost[] {
  const others = blogPosts(post.lang).filter((p) => p.path !== post.path && !exclude.includes(p.path));
  const cat = categoryOf(post);
  const series = post.page.article?.series;
  const score = (p: BlogPost) => (series && p.page.article?.series === series ? 2 : 0) + (categoryOf(p) === cat ? 1 : 0);
  return others
    .map((p, i) => ({ p, i, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, n)
    .map((x) => x.p);
}

/** Guías de la serie «Amazon» de un idioma, en el orden numerado de la banda. */
export function amazonSeries(lang: BlogLang): BlogPost[] {
  if (lang === "es") return amazonArticles.map((a) => getBlogPost("es", a.slug)).filter((p): p is BlogPost => Boolean(p));
  return blogPosts("en")
    .filter((p) => p.page.article?.series === "amazon")
    .sort((a, b) => a.page.article!.publishedAt.localeCompare(b.page.article!.publishedAt) || a.page.slug.localeCompare(b.page.slug));
}

/** Guías inglesas que declaran servir a una página comercial (`article.topics`), para «Guides for this topic». */
export function guidesForTopic(path: string, limit = 3): BlogPost[] {
  return blogPosts("en")
    .filter((p) => p.page.article?.topics?.includes(path))
    .slice(0, limit);
}

/** Las más recientes de un idioma, para la franja de la portada inglesa. */
export const latestPosts = (lang: BlogLang, n = 3): BlogPost[] => blogPosts(lang).slice(0, n);
