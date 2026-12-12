/**
 * Blog en inglés (D-098). Cada artículo es un `ContentPage` de `kind: "articulo"` validado por `pageSchema`, con la misma forma que
 * los españoles (src/content/pages/articles-seo.ts); la URL es `/en/blog/<slug>/`. Todos nacen con revisión `pending`: un artículo
 * inglés nunca hereda la aprobación del español (misma regla que `enPage()` en en-content.ts) y no lleva nombre de persona como
 * autor. Para añadir una ola nueva: crear `posts-wave-x.ts` con `export const waveX: ContentPage[]`, importarla aquí y añadirla a `waves`.
 *
 * Este módulo solo depende del esquema: así `en-blog.ts`, el menú, el sitemap y los hreflang lo consultan sin ciclos.
 */
import { pageSchema, type ContentPage } from "@/content/schema";
import { waveA } from "./posts-wave-a";
import { waveB } from "./posts-wave-b";

const waves: ContentPage[][] = [waveA, waveB];

/** Todos los artículos ingleses, validados. Lanza al cargar si alguno no es un artículo. */
export const enPosts: ContentPage[] = waves.flat().map((p) => {
  const page = pageSchema.parse(p);
  if (page.kind !== "articulo" || !page.article) throw new Error(`El artículo inglés ${page.slug} no es de kind "articulo"`);
  return page;
});

/**
 * Gemelos españoles: slug inglés → slug del artículo español equivalente (una adaptación de mercado, no una traducción literal).
 * Solo las guías con equivalente real van aquí; las guías nuevas en inglés no tienen gemelo y no llevan hreflang.
 */
export const esPairs: Record<string, string> = {};
