/** Piezas del blog (D-098): anclas, portadas, imagen Open Graph, llamadas y filtro. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { coverMotifs } from "@/components/blog/cover-art";
import { blogCopy, formatBlogDate } from "@/components/blog/copy";
import { sectionIds, slugifyHeading } from "@/components/blog/ids";
import { PostCover } from "@/components/blog/post-cover";
import { TopicFilter } from "@/components/blog/topic-filter";
import { blogPosts, categoryOf, excerptOf, getBlogPost, isReviewed, modifiedOf, pickFeatured, relatedPosts, topicCounts } from "@/content/blog";
import { articleCategories } from "@/content/schema";
import { meta } from "@/lib/seo";

const h = createElement as unknown as (type: unknown, props?: unknown, ...children: unknown[]) => ReactNode;
const html = (el: ReactNode) => renderToStaticMarkup(el as never);

describe("anclas", () => {
  it("quitan acentos, son únicas y respetan los ids reservados", () => {
    expect(slugifyHeading("¿Qué es el régimen OSS?")).toBe("que-es-el-regimen-oss");
    expect(slugifyHeading("???")).toBe("section");
    expect(sectionIds(["Plazos", "Plazos", "FAQ", "Faq"], ["faq"])).toEqual(["plazos", "plazos-2", "faq-2", "faq-3"]);
  });
});

describe("fechas", () => {
  it("español de España e inglés británico, sin depender de la zona horaria", () => {
    expect(formatBlogDate("2026-12-08", "es")).toBe("8 de diciembre de 2026");
    expect(formatBlogDate("2026-12-08", "en")).toBe("8 December 2026");
  });
});

describe("portadas", () => {
  it("hay un motivo por categoría, todos en la mitad derecha, con aristas que apuntan a nodos reales", () => {
    for (const c of articleCategories) {
      const m = coverMotifs[c];
      expect(m.nodes.length, c).toBeGreaterThanOrEqual(5);
      for (const [x] of m.nodes) expect(x, c).toBeGreaterThan(600);
      for (const [a, b] of m.edges) {
        expect(m.nodes[a], c).toBeDefined();
        expect(m.nodes[b], c).toBeDefined();
      }
    }
  });
  it("la portada en página es decorativa, sin texto y con la proporción de la imagen OG", () => {
    const out = html(h(PostCover, { category: "fiscalidad" }));
    expect(out).toContain('aria-hidden="true"');
    expect(out).toContain('viewBox="0 0 1200 630"');
    expect(out).not.toContain("<text");
    expect(out).not.toContain("<img");
  });
});

describe("imagen Open Graph de un artículo", () => {
  it("la ruta devuelve un PNG de 1200 × 630 para un artículo y 404 para lo que no existe", async () => {
    const { GET, generateStaticParams } = await import("@/app/og/blog/[lang]/[file]/route");
    const params = generateStaticParams();
    expect(params.length).toBeGreaterThan(20);
    expect(params.every((p) => p.file.endsWith(".png") && (p.lang === "es" || p.lang === "en"))).toBe(true);
    const slug = blogPosts("es")[0].page.slug;
    const ok = await GET(new Request("http://x/"), { params: Promise.resolve({ lang: "es", file: `${slug}.png` }) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await ok.arrayBuffer());
    expect([...bytes.slice(1, 4)]).toEqual([80, 78, 71]);
    const view = new DataView(bytes.buffer);
    expect(view.getUint32(16)).toBe(1200);
    expect(view.getUint32(20)).toBe(630);
    for (const bad of [{ lang: "es", file: "no-existe.png" }, { lang: "en", file: `${slug}.png` }, { lang: "fr", file: `${slug}.png` }, { lang: "es", file: slug }]) {
      const r = await GET(new Request("http://x/"), { params: Promise.resolve(bad) });
      expect(r.status, JSON.stringify(bad)).toBe(404);
    }
  }, 60_000);

  it("el título largo reduce el cuerpo de letra", async () => {
    const { titleSize } = await import("@/lib/og/blog-cover");
    expect(titleSize("x".repeat(40))).toBe(64);
    expect(titleSize("x".repeat(70))).toBe(56);
    expect(titleSize("x".repeat(100))).toBe(48);
  });
});

describe("meta() de artículo", () => {
  it("con imagen y fechas declara og:type article y la imagen propia; sin ellas, todo como antes", () => {
    const m = meta({ title: "T".repeat(30), description: "D".repeat(80), path: "/blog/x/", image: "/og/blog/es/x.png", article: { publishedTime: "2026-12-01", modifiedTime: "2026-12-02" } });
    expect(m.openGraph).toMatchObject({ type: "article", publishedTime: "2026-12-01", modifiedTime: "2026-12-02" });
    expect((m.openGraph as { images: { url: string }[] }).images[0].url).toMatch(/\/og\/blog\/es\/x\.png$/);
    expect((m.twitter as { images: string[] }).images[0]).toMatch(/\/og\/blog\/es\/x\.png$/);
    const plain = meta({ title: "T".repeat(30), description: "D".repeat(80), path: "/x/" });
    expect(plain.openGraph).toMatchObject({ type: "website" });
    expect((plain.openGraph as { images: { url: string }[] }).images[0].url).toMatch(/\/og\.png$/);
    expect(plain.alternates?.languages).toEqual({ "es-ES": expect.any(String), "x-default": expect.any(String) });
  });
  it("un objeto de idiomas vacío no declara hreflang (artículo nuevo sin gemelo)", () => {
    expect(meta({ title: "T".repeat(30), description: "D".repeat(80), path: "/en/blog/x/", languages: {} }).alternates?.languages).toEqual({});
  });
});

describe("modelo del blog español", () => {
  const es = blogPosts("es");
  it("los 26 artículos de hoy se listan del más reciente al más antiguo y sin cambiar de ruta", () => {
    expect(es.length).toBeGreaterThanOrEqual(26);
    for (const p of es) expect(p.path).toBe(`/blog/${p.page.slug}/`);
    const dates = es.map((p) => p.page.article!.publishedAt);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(es.every((p) => !p.twin)).toBe(true);
  });
  it("destacado, categorías con recuento, extracto y lecturas relacionadas", () => {
    expect(pickFeatured(es)?.path).toBe(es[0].path);
    expect(topicCounts(es).reduce((n, t) => n + t.count, 0)).toBe(es.length);
    expect(excerptOf(es[0].page)).toBe(es[0].page.metaDescription);
    const rel = relatedPosts(es[0], 3);
    expect(rel).toHaveLength(3);
    expect(relatedPosts(es[0])).toHaveLength(4);
    expect(rel.map((r) => r.path)).not.toContain(es[0].path);
    expect(categoryOf(rel[0])).toBe(categoryOf(es[0]));
  });
});

describe("filtro por tema", () => {
  it("se pinta con todos los botones aria-pressed, «Todos» activo y el estado anunciado", () => {
    const out = html(
      h(TopicFilter, {
        targetId: "posts",
        total: 7,
        topics: [{ id: "fiscalidad", label: "Fiscalidad", count: 4 }, { id: "juridico", label: "Jurídico", count: 3 }],
        copy: { groupLabel: "Filtrar por tema", all: "Todos", statusOne: "Mostrando 1 artículo", statusMany: "Mostrando {n} artículos", empty: "Sin artículos", showAll: "Ver todos" },
      }),
    );
    expect(out.match(/<button[^>]*aria-pressed/g)).toHaveLength(3);
    expect(out).toContain('aria-pressed="true"');
    expect(out).toContain('role="group"');
    expect(out).toContain('role="status"');
    expect(out).toContain("Mostrando 7 artículos");
    // Antes de hidratar la fila se reserva en blanco: ni se ve ni se lee, pero conserva su altura.
    expect(out).toContain("invisible");
    expect(out).toContain("min-h-11");
    expect(out).not.toContain("Sin artículos");
  });
});

describe("revisión de la fase 2 del blog (D-098)", () => {
  const ids = (out: string) => [...out.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const sectionOf = (out: string, id: string) => out.slice(out.indexOf(`aria-labelledby="${id}"`), out.indexOf("</section>", out.indexOf(`aria-labelledby="${id}"`)));
  const hrefRe = (path: string) => new RegExp(`href="${path.replace(/\/$/, "")}/?"`);

  it("«Seguir leyendo» trae cuatro artículos y deja fuera los que el artículo ya enlaza en su fila de páginas relacionadas", () => {
    const es = blogPosts("es");
    const first = relatedPosts(es[0])[0].path;
    const excluded = relatedPosts(es[0], 4, [first]);
    expect(excluded).toHaveLength(4);
    expect(excluded.map((p) => p.path)).not.toContain(first);
  });

  it("un artículo real (numero-iva-intracomunitario) pinta sus páginas relacionadas: servicio y guías, resueltas por ruta", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    const post = getBlogPost("es", "numero-iva-intracomunitario")!;
    const out = html(h(ArticleView, { post }));
    const row = sectionOf(out, "related-pages-h");
    expect(row).toContain("Te puede interesar");
    expect(post.page.related).toContain("/servicios/intrastat-roi-vies/");
    for (const path of post.page.related) expect(row, path).toMatch(hrefRe(path));
    expect(row).toContain("Servicios");
    const keep = sectionOf(out, "related-h");
    expect(keep).toContain("Sigue leyendo");
    for (const path of post.page.related) expect(keep, path).not.toMatch(hrefRe(path));
  });

  it("un artículo revisado antes de su fecha editorial no se anuncia como «actualizado»; la fecha de modificación es la mayor", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    const post = getBlogPost("es", "envio-danado-perdido-reclamar-transportista")!;
    expect(post.page.review.updatedAt < post.page.article!.publishedAt).toBe(true);
    expect(modifiedOf(post.page)).toBe(post.page.article!.publishedAt);
    const out = html(h(ArticleView, { post }));
    expect(out).not.toContain("Actualizado el");
    expect(out).toContain(`"dateModified":"${post.page.article!.publishedAt}"`);
    for (const p of blogPosts("es")) expect(modifiedOf(p.page) >= p.page.article!.publishedAt, p.path).toBe(true);
    const later = { ...post, page: { ...post.page, review: { ...post.page.review, updatedAt: "2027-01-15" } } };
    const out2 = html(h(ArticleView, { post: later }));
    expect(out2).toContain("Actualizado el");
    expect(out2).toContain('"dateModified":"2027-01-15"');
  });

  it("los ids son únicos aunque la tarjeta de contacto vaya en línea y en el lateral; el «#» de cada sección queda fuera del h2", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    for (const slug of ["numero-iva-intracomunitario", "que-es-ioss"]) {
      const out = html(h(ArticleView, { post: getBlogPost("es", slug)! }));
      const all = ids(out);
      expect(new Set(all).size, `${slug}: ids repetidos ${all.filter((x, i) => all.indexOf(x) !== i)}`).toBe(all.length);
      expect(out).toContain('id="contact-card-h"');
      expect(out).toContain('id="contact-card-inline-h"');
      expect(out).not.toMatch(/<h2[^>]*>[^<]*<a[ >]/);
    }
  });

  it("con una sola sección el contacto en línea va tras la última", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    const post = getBlogPost("es", "numero-iva-intracomunitario")!;
    const one = { ...post, page: { ...post.page, sections: post.page.sections.slice(0, 1) } };
    expect(html(h(ArticleView, { post: one }))).toContain('id="contact-card-inline-h"');
  });

  it("la tarjeta de contacto lleva la nota de quién presta el servicio (LEGAL-MATRIX), con el texto propio de la página si existe", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    const post = getBlogPost("es", "numero-iva-intracomunitario")!;
    const out = html(h(ArticleView, { post }));
    expect(out).toContain("Quién presta el servicio");
    expect(out).toContain(post.page.providerText ?? blogCopy.es.article.providerNote[post.page.provider]);
    const own = { ...post, page: { ...post.page, providerText: "Texto propio del prestador." } };
    expect(html(h(ArticleView, { post: own }))).toContain("Texto propio del prestador.");
  });

  it("«revisado» exige estado aprobado y revisor con nombre, en la tarjeta y en la ficha", async () => {
    const { ArticleView } = await import("@/components/blog/article-view");
    const { PostCard } = await import("@/components/blog/post-card");
    // numero-iva-intracomunitario volvió a revisión al ampliarse (D-102): el ejemplo aprobado es otro artículo de D-053.
    const ok = getBlogPost("es", "que-es-ioss")!;
    expect(isReviewed(ok.page)).toBe(true);
    const noReviewer = { ...ok, page: { ...ok.page, review: { ...ok.page.review, reviewer: undefined } } };
    expect(isReviewed(noReviewer.page)).toBe(false);
    expect(html(h(PostCard, { post: ok }))).toContain("Revisado por un abogado");
    expect(html(h(PostCard, { post: noReviewer }))).not.toContain("Revisado por un abogado");
    const out = html(h(ArticleView, { post: noReviewer }));
    const box = sectionOf(out, "review-box-h");
    expect(box).toContain("Borrador pendiente de revisión jurídica");
    expect(out).not.toContain("reviewedBy");
  });

  it("la portada recortada a la derecha ancla el motivo; la cuadrícula es un fondo CSS y no pesa en el HTML", () => {
    const center = html(h(PostCover, { category: "fiscalidad" }));
    const right = html(h(PostCover, { category: "fiscalidad", align: "right" }));
    expect(center).toContain("xMidYMid slice");
    expect(right).toContain("xMaxYMid slice");
    expect(center).toContain("linear-gradient");
    expect(center).not.toMatch(/<path/);
    expect(center.length).toBeLessThan(2500);
  });

  it("el índice español marca «English blog» como inglés y lleva la banda de serie fuera del filtro", async () => {
    const { BlogIndex } = await import("@/components/blog/blog-index");
    const es = html(h(BlogIndex, { lang: "es", posts: blogPosts("es") }));
    expect(es).toMatch(/<a[^>]*lang="en"[^>]*>English blog</);
    expect(es).not.toContain("Blog en inglés");
    expect(es).toContain("data-hide-on-filter");
    expect(es).toContain(`Mostrando ${blogPosts("es").length} artículos`);
  });
});
