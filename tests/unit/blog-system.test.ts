/**
 * Sistema de blog compartido ES/EN (D-098): infraestructura que debe funcionar con cero artículos ingleses y con N. Los artículos
 * ingleses reales los entrega otro agente; aquí se simulan con `fixturePost` (la forma del contrato: ContentPage de kind "articulo").
 */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ContentPage } from "@/content/schema";
import { fixturePost } from "./helpers/blog-fixture";

const html = (el: ReactNode) => renderToStaticMarkup(el as never);
/** El HTML de la ficha de revisión de un artículo (no el de las tarjetas de otros artículos). */
const reviewBoxOf = (out: string) => out.slice(out.indexOf('aria-labelledby="review-box-h"'), out.indexOf("</section>", out.indexOf('aria-labelledby="review-box-h"')));
const h = createElement as unknown as (type: unknown, props?: unknown, ...children: unknown[]) => ReactNode;

/** Carga los módulos del blog con los artículos ingleses simulados. */
async function load(posts: ContentPage[], pairs: Record<string, string> = {}, hold = false) {
  vi.stubEnv("HOLD_UNREVIEWED", hold ? "true" : "false");
  vi.resetModules();
  vi.doMock("@/content/intl/blog-en", async () => {
    const { pageSchema } = await import("@/content/schema");
    return { enPosts: posts.map((p) => pageSchema.parse(p)), esPairs: pairs };
  });
  return {
    blog: await import("@/content/blog"),
    enBlog: await import("@/content/intl/en-blog"),
    index: await import("@/content/intl"),
    nav: await import("@/content/intl/en-nav"),
    catalog: await import("@/lib/agent/catalog"),
    md: await import("@/lib/agent/markdown"),
    langMap: await import("@/components/intl/lang-map"),
    sitemap: (await import("@/app/sitemap")).default,
    BlogIndex: (await import("@/components/blog/blog-index")).BlogIndex,
    ArticleView: (await import("@/components/blog/article-view")).ArticleView,
  };
}

afterEach(() => {
  vi.doUnmock("@/content/intl/blog-en");
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("blog inglés con cero artículos", () => {
  it("no hay índice, ni enlace en el menú ni en el pie, ni entradas de sitemap, llms.txt o selector de idioma", async () => {
    const m = await load([]);
    expect(m.enBlog.isEnBlogLive()).toBe(false);
    expect(m.enBlog.isEnBlogNavVisible()).toBe(false);
    expect(m.nav.enRegistry.blog).toBeNull();
    const nav = m.nav.buildEnNav(m.nav.enRegistry);
    expect(nav.links.map((l) => l.href)).not.toContain("/en/blog/");
    expect(m.nav.buildEnFooter(m.nav.enRegistry).columns.flatMap((c) => c.items.map((i) => i.href))).not.toContain("/en/blog/");
    expect(m.catalog.agentCatalog().some((p) => p.path.startsWith("/en/blog/"))).toBe(false);
    expect(m.sitemap().some((e) => e.url.includes("/en/blog/"))).toBe(false);
    expect(m.md.llmsTxt()).not.toContain("/en/blog/");
    expect(m.md.llmsTxt()).not.toContain("Blog (English)");
    const map = m.langMap.buildLangMap();
    expect(map["/en/blog/"]).toBeUndefined();
    expect(map["/blog/"]).toBeUndefined();
  });

  it("el blog español sigue como antes: hreflang por defecto, sin enlace al blog inglés", async () => {
    const m = await load([]);
    expect(m.index.alternatesForEsPath("/blog/")).toBeUndefined();
    const out = html(h(m.BlogIndex, { lang: "es", posts: m.blog.blogPosts("es"), showOtherLanguage: m.enBlog.isEnBlogNavVisible() }));
    expect(out).not.toContain("/en/blog/");
    expect(out).toContain("<h1");
    // El recuento de la banda de Amazon sale de la lista, no del texto («Doce» fijo).
    expect(out).toContain(`${m.blog.amazonSeries("es").length} guías prácticas`);
    expect(m.blog.guidesForTopic("/en/vat-registration-spain/")).toEqual([]);
    expect(m.blog.latestPosts("en")).toEqual([]);
  });
});

describe("blog inglés con HOLD_UNREVIEWED=true", () => {
  it("las rutas existen pero nada pendiente se anuncia: ni sitemap, ni llms.txt, ni hreflang", async () => {
    const m = await load([fixturePost("alpha-guide")], { "alpha-guide": "que-es-ioss" }, true);
    expect(m.enBlog.isEnBlogLive()).toBe(true);
    expect(m.enBlog.isEnBlogHubIndexable()).toBe(false);
    expect(m.catalog.agentCatalog().some((p) => p.path.startsWith("/en/blog/"))).toBe(false);
    expect(m.sitemap().some((e) => e.url.includes("/en/blog/"))).toBe(false);
    expect(m.index.alternatesForEsPath("/blog/")).toBeUndefined();
    expect(m.index.alternatesForEsPath("/blog/que-es-ioss/")).toBeUndefined();
  });
});

describe("hreflang del par de índices /blog/ ↔ /en/blog/ en cada estado", () => {
  const pending = [fixturePost("alpha-guide"), fixturePost("beta-guide")];
  const hub = (m: Awaited<ReturnType<typeof load>>) => m.enBlog.enBlogHubAlternates();

  it("sin artículos: no se declara (el índice inglés no existe)", async () => {
    for (const hold of [false, true]) {
      const m = await load([], {}, hold);
      expect(m.enBlog.isEnBlogHubIndexable()).toBe(false);
      expect(m.index.alternatesForEsPath("/blog/")).toBeUndefined();
    }
  });
  it("artículos pendientes: con HOLD_UNREVIEWED=true no se declara; sin él, sí, con x-default en inglés", async () => {
    const held = await load(pending, {}, true);
    expect(held.enBlog.isEnBlogHubIndexable()).toBe(false);
    expect(held.index.alternatesForEsPath("/blog/")).toBeUndefined();
    const open = await load(pending, {}, false);
    expect(open.enBlog.isEnBlogHubIndexable()).toBe(true);
    expect(open.index.alternatesForEsPath("/blog/")).toEqual(hub(open));
    expect(hub(open)["x-default"]).toBe("https://asesoriafiscalecommerce.es/en/blog/");
  });
  it("mezcla de aprobados y pendientes con HOLD_UNREVIEWED=true: el índice sigue sin indexarse, como el resto de índices ingleses", async () => {
    const m = await load([fixturePost("alpha-guide", { status: "approved" }), fixturePost("beta-guide")], {}, true);
    expect(m.enBlog.isEnBlogHubIndexable()).toBe(false);
    expect(m.index.alternatesForEsPath("/blog/")).toBeUndefined();
    // El artículo aprobado sí se anuncia: es indexable por sí mismo.
    expect(m.sitemap().some((e) => e.url.includes("/en/blog/alpha-guide/"))).toBe(true);
    expect(m.sitemap().some((e) => e.url.includes("/en/blog/beta-guide/"))).toBe(false);
  });
  it("todos aprobados con HOLD_UNREVIEWED=true: se declara", async () => {
    const m = await load([fixturePost("alpha-guide", { status: "approved" })], {}, true);
    expect(m.enBlog.isEnBlogHubIndexable()).toBe(true);
    expect(m.index.alternatesForEsPath("/blog/")).toEqual(hub(m));
  });
});

describe("blog inglés con artículos", () => {
  const posts = [
    fixturePost("alpha-guide", { category: "fiscalidad", publishedAt: "2026-12-08", featured: true, topics: ["/en/vat-registration-spain/"], tools: ["evaluador-oss-ioss"] }),
    fixturePost("beta-guide", { category: "envases-producto", publishedAt: "2026-12-07", excerpt: "A custom excerpt for the card of the beta guide, longer than forty characters." }),
    fixturePost("gamma-guide", { category: "marketplaces", publishedAt: "2026-12-06", series: "amazon", callout: true }),
    fixturePost("delta-guide", { category: "juridico", publishedAt: "2026-12-05", series: "amazon" }),
    fixturePost("epsilon-guide", { category: "fiscalidad", publishedAt: "2026-12-04" }),
  ];
  const pairs = { "alpha-guide": "que-es-ioss", "beta-guide": "alta-en-el-roi" };

  it("las rutas, el orden y los gemelos salen del contrato (enPosts y esPairs)", async () => {
    const m = await load(posts, pairs);
    const list = m.blog.blogPosts("en");
    expect(list.map((p) => p.path)).toEqual(["/en/blog/alpha-guide/", "/en/blog/beta-guide/", "/en/blog/gamma-guide/", "/en/blog/delta-guide/", "/en/blog/epsilon-guide/"]);
    expect(list[0].twin?.path).toBe("/blog/que-es-ioss/");
    expect(list[2].twin).toBeUndefined();
    const es = m.blog.getBlogPost("es", "que-es-ioss")!;
    expect(es.twin?.path).toBe("/en/blog/alpha-guide/");
    expect(m.blog.getBlogPost("es", "como-vender-en-amazon")!.twin).toBeUndefined();
    expect(m.blog.pickFeatured(list)?.page.slug).toBe("alpha-guide");
    expect(m.blog.pickFeatured(list.slice(0, 3))).toBeUndefined();
    expect(m.blog.topicCounts(list).map((t) => `${t.id}:${t.count}`)).toEqual(["fiscalidad:2", "envases-producto:1", "marketplaces:1", "juridico:1"]);
    expect(m.blog.guidesForTopic("/en/vat-registration-spain/").map((p) => p.page.slug)).toEqual(["alpha-guide"]);
    expect(m.blog.amazonSeries("en").map((p) => p.page.slug)).toEqual(["delta-guide", "gamma-guide"]);
    expect(m.blog.relatedPosts(list[2], 3).map((p) => p.page.slug)).toContain("delta-guide");
  });

  it("hreflang: los pares son recíprocos con x-default en inglés; sin gemelo, ninguno; el par de índices siempre", async () => {
    const m = await load(posts, pairs);
    const en = "https://asesoriafiscalecommerce.es/en/blog/alpha-guide/";
    const es = "https://asesoriafiscalecommerce.es/blog/que-es-ioss/";
    expect(m.enBlog.enPostAlternates("alpha-guide")).toEqual({ "es-ES": es, en, "x-default": en });
    expect(m.index.alternatesForEsPath("/blog/que-es-ioss/")).toEqual({ "es-ES": es, en, "x-default": en });
    expect(m.enBlog.enPostAlternates("gamma-guide")).toEqual({});
    expect(m.index.alternatesForEsPath("/blog/como-vender-en-amazon/")).toBeUndefined();
    const hub = { "es-ES": "https://asesoriafiscalecommerce.es/blog/", en: "https://asesoriafiscalecommerce.es/en/blog/", "x-default": "https://asesoriafiscalecommerce.es/en/blog/" };
    expect(m.enBlog.enBlogHubAlternates()).toEqual(hub);
    expect(m.index.alternatesForEsPath("/blog/")).toEqual(hub);
  });

  it("el menú inglés enlaza «Blog» y el selector de idioma une cada par; el artículo sin gemelo lleva al índice español", async () => {
    const m = await load(posts, pairs);
    expect(m.nav.enRegistry.blog).toEqual({ label: "Blog", href: "/en/blog/" });
    expect(m.nav.buildEnNav(m.nav.enRegistry).links.map((l) => l.href)).toContain("/en/blog/");
    expect(m.nav.buildEnFooter(m.nav.enRegistry).columns.flatMap((c) => c.items.map((i) => i.href))).toContain("/en/blog/");
    const map = m.langMap.buildLangMap();
    expect(map["/en/blog/"]).toMatchObject({ en: "/en/blog/", es: "/blog/" });
    expect(map["/blog/"]).toMatchObject({ en: "/en/blog/", es: "/blog/" });
    expect(map["/en/blog/alpha-guide/"]).toMatchObject({ en: "/en/blog/alpha-guide/", es: "/blog/que-es-ioss/" });
    expect(map["/blog/que-es-ioss/"]).toMatchObject({ en: "/en/blog/alpha-guide/", es: "/blog/que-es-ioss/" });
    expect(map["/en/blog/gamma-guide/"]).toMatchObject({ es: "/blog/" });
    // Un artículo español sin gemelo cambia de idioma al índice inglés.
    expect(map["/blog/como-vender-en-amazon/"]).toMatchObject({ en: "/en/blog/" });
  });

  it("sitemap, catálogo, llms.txt y Markdown incluyen el blog inglés, en inglés y con su pie en inglés", async () => {
    const m = await load(posts, pairs);
    const entries = m.sitemap();
    const hub = entries.find((e) => e.url.endsWith("/en/blog/"))!;
    expect(hub.alternates?.languages).toMatchObject({ en: expect.stringContaining("/en/blog/"), "es-ES": expect.stringContaining("/blog/") });
    const pair = entries.find((e) => e.url.endsWith("/en/blog/alpha-guide/"))!;
    expect(pair.alternates?.languages).toMatchObject({ "es-ES": expect.stringContaining("/blog/que-es-ioss/"), "x-default": expect.stringContaining("/en/blog/alpha-guide/") });
    expect(entries.find((e) => e.url.endsWith("/en/blog/gamma-guide/"))!.alternates).toBeUndefined();
    const esTwin = entries.find((e) => e.url.endsWith("/blog/que-es-ioss/"))!;
    expect(esTwin.alternates?.languages).toMatchObject({ en: expect.stringContaining("/en/blog/alpha-guide/") });
    expect(entries.filter((e) => e.url.includes("/en/blog/")).length).toBe(1 + posts.length);
    const txt = m.md.llmsTxt();
    expect(txt).toContain("## Blog (English)");
    expect(txt).toContain("/api/md/en/blog/alpha-guide/");
    expect(txt.split("## Blog\n")[1]?.split("##")[0]).not.toContain("/en/blog/");
    const md = m.md.pageMarkdown("/en/blog/alpha-guide/")!;
    expect(md).toContain("# Everything a foreign seller needs to know about alpha-guide");
    expect(md).toContain("Published on 8 December 2026 · Tax and VAT");
    expect(md).toContain("## Frequently asked questions");
    expect(md).toContain("pending legal review");
    expect(md).toContain("Source: European Commerce Compliance");
    expect(md).not.toContain("Preguntas frecuentes");
    expect(m.md.pageMarkdown("/en/blog/")).toContain("[Everything a foreign seller needs to know about alpha-guide]");
    expect(m.md.pageMarkdown("/en/blog/nope/")).toBeNull();
  });

  it("el índice se pinta en inglés: filtro con recuentos, destacado, banda de serie solo con 4 guías, tarjetas del servidor y sin formulario", async () => {
    const m = await load(posts, pairs);
    const out = html(h(m.BlogIndex, { lang: "en", posts: m.blog.blogPosts("en") }));
    expect(out.match(/<h1[ >]/g)).toHaveLength(1);
    expect(out).toContain("Selling online in Spain and the EU");
    expect(out).toContain('aria-pressed="true"');
    expect(out).toContain("Tax and VAT");
    expect(out).toContain('role="group"');
    expect(out).toContain("Showing 5 guides");
    // Destacado (≥ 4 artículos) y cuatro tarjetas más: el destacado no se repite en la rejilla.
    expect(out).toContain("Featured");
    expect(out.match(/data-topic="/g)).toHaveLength(5);
    // (next/link quita la barra final fuera de Next: `\/?`.)
    expect(out.match(/href="\/en\/blog\/alpha-guide\/?"/g)).toHaveLength(1);
    // Serie de Amazon: solo hay 2 guías inglesas, por debajo de 4.
    expect(out).not.toContain("Guide for Amazon sellers");
    expect(out).toContain("A custom excerpt for the card of the beta guide");
    expect(out).toContain('hrefLang="es"');
    expect(out).not.toContain("<form");
    expect(out).not.toMatch(/Próximamente|coming soon/i);
    // Una sola categoría o pocas guías: sin filtro ni destacado.
    const few = html(h(m.BlogIndex, { lang: "en", posts: m.blog.blogPosts("en").slice(0, 2).map((p) => ({ ...p, page: { ...p.page, article: { ...p.page.article!, category: "fiscalidad" as const, featured: false } } })) }));
    expect(few).not.toContain("aria-pressed");
    expect(few).not.toContain("Featured");
  });

  it("la banda de la serie de Amazon en inglés aparece con 4 guías o más", async () => {
    const amazon = ["a", "b", "c", "d"].map((x, i) => fixturePost(`amazon-${x}`, { series: "amazon", publishedAt: `2026-12-0${i + 1}` }));
    const m = await load(amazon);
    const out = html(h(m.BlogIndex, { lang: "en", posts: m.blog.blogPosts("en") }));
    expect(out).toContain("Guide for Amazon sellers");
    expect(out).toContain("4 practical guides");
  });

  it("el artículo inglés: héroe sin formulario, un h1, índice, ficha de revisión pendiente, tabla accesible, anclas únicas y JSON-LD en inglés", async () => {
    const m = await load(posts, pairs);
    const out = html(h(m.ArticleView, { post: m.blog.getBlogPost("en", "alpha-guide")! }));
    expect(out.match(/<h1[ >]/g)).toHaveLength(1);
    expect(out).not.toContain("<form");
    expect(out).not.toContain("quick-quote");
    expect(out).toContain("Everything a foreign seller needs to know about alpha-guide");
    expect(out).toContain("Key takeaways");
    expect(out).toContain("In this article");
    expect(out).toContain('id="what-changes-for-you"');
    expect(out).toContain('id="what-changes-for-you-2"');
    expect(out).toContain('id="faq"');
    expect(out).toContain('id="sources"');
    expect(out).toContain('role="region"');
    expect(out).toContain('tabindex="0"');
    expect(out).toContain('aria-label="Rates by country"');
    // Ficha honesta: pendiente, nada de «Reviewed by» ni de nombres inventados; el original español aprobado se menciona como tal.
    expect(out).toContain("Draft pending legal review");
    expect(out).not.toContain("Reviewed by a lawyer");
    expect(out).toContain("The Spanish original was reviewed by");
    expect(out).toContain("this English adaptation is awaiting its own review");
    expect(out).toContain("ECC editorial team (technical draft).");
    expect(out).toContain("Leer en español");
    expect(out).toContain('hrefLang="es"');
    expect(out).toContain("Published");
    expect(out).toContain("8 December 2026");
    expect(out).toContain("6 min read");
    expect(out).toContain('"inLanguage":"en"');
    expect(out).toContain("/og/blog/en/alpha-guide.png");
    expect(out).not.toContain("reviewedBy");
    expect(out).toMatch(/href="\/en\/quote\/?"/);
    expect(out).not.toMatch(/href="\/presupuesto/);
    // Herramientas: las del inglés, nunca la española.
    expect(out).toContain("/en/tools/");
    expect(out).not.toContain("/herramientas/");
    expect(out).toContain("Keep reading");
    expect(out.match(/href="[^"]*\/en\/blog\/[a-z-]+\/?"/g)!.length).toBeGreaterThanOrEqual(3);
    // Enlaces externos con aviso para lectores de pantalla.
    expect(out).toContain("(opens in a new tab)");
  });

  it("el índice inglés marca en español la frase y el enlace al blog español", async () => {
    const m = await load(posts, pairs);
    const out = html(h(m.BlogIndex, { lang: "en", posts: m.blog.blogPosts("en") }));
    expect(out).toContain('<span lang="es">¿Prefieres leerlo en español?</span>');
    expect(out).toMatch(/<a[^>]*lang="es"[^>]*>Blog en español</);
    expect(out).toContain("Showing 5 guides");
  });

  it("las páginas relacionadas de una guía inglesa se resuelven por ruta /en/…, omiten las que no existen y no se repiten en «Keep reading»", async () => {
    const withRelated = { ...fixturePost("alpha-guide", { category: "fiscalidad", publishedAt: "2026-12-08" }), related: ["/en/vat-registration-spain/", "/en/blog/beta-guide/", "/en/no-such-page/"] };
    const m = await load([withRelated, ...posts.slice(1)], pairs);
    const out = html(h(m.ArticleView, { post: m.blog.getBlogPost("en", "alpha-guide")! }));
    const row = out.slice(out.indexOf('aria-labelledby="related-pages-h"'), out.indexOf("</section>", out.indexOf('aria-labelledby="related-pages-h"')));
    expect(row).toContain("You may also need");
    expect(row).toMatch(/href="\/en\/vat-registration-spain\/?"/);
    expect(row).toMatch(/href="\/en\/blog\/beta-guide\/?"/);
    expect(row).not.toContain("no-such-page");
    expect(row).not.toMatch(/href="\/(servicios|blog)\//);
    const keep = out.slice(out.indexOf('aria-labelledby="related-h"'), out.indexOf("</section>", out.indexOf('aria-labelledby="related-h"')));
    expect(keep).not.toMatch(/href="\/en\/blog\/beta-guide\/?"/);
    expect(keep.match(/<h3/g)).toHaveLength(3);
    // Sin `related` no hay fila.
    const bare = html(h(m.ArticleView, { post: m.blog.getBlogPost("en", "delta-guide")! }));
    expect(bare).not.toContain("related-pages-h");
  });

  it("la ficha de revisión: aprobado muestra a quien firmó; pendiente lo dice; sin gemelo no hay nota", async () => {
    const m = await load([fixturePost("approved-guide", { status: "approved" }), fixturePost("pending-guide")]);
    const approved = html(h(m.ArticleView, { post: m.blog.getBlogPost("en", "approved-guide")! }));
    expect(approved).toContain("Reviewed by a lawyer");
    expect(approved).toContain("Jane Lawyer, lawyer, on 8 December 2026.");
    expect(approved).toContain("Next review: 8 June 2027.");
    expect(approved).toContain('"reviewedBy":{"@type":"Person","name":"Jane Lawyer"}');
    expect(approved).not.toContain("Draft pending legal review");
    const pending = html(h(m.ArticleView, { post: m.blog.getBlogPost("en", "pending-guide")! }));
    expect(pending).toContain("Draft pending legal review");
    expect(pending).not.toContain("The Spanish original");
    expect(reviewBoxOf(pending)).not.toContain("Reviewed by a lawyer");
    expect(pending).not.toContain("Leer en español");
  });

  it("los artículos españoles reales usan la misma plantilla: aprobados con revisor, pendientes con su aviso, sin formulario en el héroe", async () => {
    const m = await load(posts, pairs);
    const approved = html(h(m.ArticleView, { post: m.blog.getBlogPost("es", "que-es-ioss")! }));
    expect(approved).toContain("Revisado por un abogado");
    expect(approved).toContain("Juan José Farinós Ibáñez");
    expect(approved).toContain("Read in English");
    expect(approved).toContain('hrefLang="en"');
    expect(approved).toContain("Lo esencial");
    expect(approved).toContain("En este artículo");
    expect(approved).not.toContain("<form");
    const pending = html(h(m.ArticleView, { post: m.blog.getBlogPost("es", "alta-en-el-roi")! }));
    expect(pending).toContain("Borrador pendiente de revisión jurídica");
    // La ficha del propio artículo (las tarjetas de «Sigue leyendo» de otros artículos aprobados sí llevan su marca).
    expect(reviewBoxOf(pending)).not.toContain("Revisado por un abogado");
    expect(pending).toContain("Redacción ECC (borrador técnico).");
    expect(pending).toContain("/og/blog/es/alta-en-el-roi.png");
    expect(pending).toContain('"inLanguage":"es-ES"');
    expect(pending).toContain("Preguntas frecuentes");
    expect(html(h(m.ArticleView, { post: m.blog.getBlogPost("es", "como-vender-en-amazon")! }))).not.toContain("Read in English");
  });

  it("«Latest guides» y «Guides for this topic» listan solo guías inglesas", async () => {
    const m = await load(posts, pairs);
    const { LatestGuides, GuidesForTopic } = await import("@/components/blog/guide-strips");
    const latest = html(h(LatestGuides));
    expect(latest).toContain("Latest guides");
    expect(latest.match(/<h3/g)).toHaveLength(3);
    expect(latest).not.toMatch(/href="\/blog\//);
    const topic = html(h(GuidesForTopic, { path: "/en/vat-registration-spain/" }));
    expect(topic).toContain("Guides for this topic");
    expect(topic).toMatch(/\/en\/blog\/alpha-guide\/?"/);
    expect(html(h(GuidesForTopic, { path: "/en/gpsr-compliance-spain/" }))).toBe("");
    expect(m.blog.latestPosts("en", 3)).toHaveLength(3);
  });
});
