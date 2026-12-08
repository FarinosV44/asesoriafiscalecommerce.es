/** Piezas del blog (D-098): anclas, portadas, imagen Open Graph, llamadas y filtro. */
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { coverMotifs } from "@/components/blog/cover-art";
import { formatBlogDate } from "@/components/blog/copy";
import { sectionIds, slugifyHeading } from "@/components/blog/ids";
import { PostCover } from "@/components/blog/post-cover";
import { TopicFilter } from "@/components/blog/topic-filter";
import { blogPosts, categoryOf, excerptOf, pickFeatured, relatedPosts, topicCounts } from "@/content/blog";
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
