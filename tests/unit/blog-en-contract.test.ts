import { readFileSync } from "node:fs";
import { join } from "node:path";
/**
 * Contrato del blog inglés (D-098) sobre los datos REALES: valen con cero artículos y con los que entregue quien los redacta.
 * Si una ola nueva rompe una de estas reglas, falla aquí y no en producción.
 */
import { describe, expect, it, vi } from "vitest";
import { enPosts, esPairs } from "@/content/intl/blog-en";
import { waveA } from "@/content/intl/blog-en/posts-wave-a";
import { enBlogHubAlternates, enBlogPosts, enPostAlternates, enPostPath, enTwinOfEs, esTwinOfEn } from "@/content/intl/en-blog";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { intlPages, intlPath, alternatesForEsPath } from "@/content/intl";
import { TOOLS_EN_HUB, toolEnPath, toolsEn } from "@/content/intl/tools-en";
import { articlesByDate } from "@/content/registry";
import { articleSchema, pageSchema } from "@/content/schema";

/** Rutas inglesas comerciales que existen hoy, a las que puede servir una guía (`article.topics`). */
const commercial = new Set<string>([
  "/en/",
  TOOLS_EN_HUB,
  ...intlPages.filter((p) => p.locale === "en").map(intlPath),
  ...enPages.map(enPathOf),
  ...toolsEn.map(toolEnPath),
]);

describe("contrato del blog inglés: ContentPage de kind articulo", () => {
  it("cada artículo cumple pageSchema, es un artículo, tiene slug único y su ruta es /en/blog/<slug>/", () => {
    const slugs = enPosts.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const p of enPosts) {
      expect(pageSchema.safeParse(p).success, p.slug).toBe(true);
      expect(p.kind, p.slug).toBe("articulo");
      expect(p.article, p.slug).toBeDefined();
      expect(enPostPath(p), p.slug).toMatch(/^\/en\/blog\/[a-z0-9-]+\/$/);
    }
    expect(enBlogPosts()).toHaveLength(enPosts.length);
    const dates = enBlogPosts().map((p) => p.article!.publishedAt);
    expect([...dates].sort().reverse()).toEqual(dates);
  });

  it("el estado de revisión nunca es «approved» sin una revisión real: pendientes sin revisor, o aprobados con revisor y entrada en docs/LEGAL-REVIEW.md (D-083, D-103)", () => {
    const legalReview = readFileSync(join(process.cwd(), "docs/LEGAL-REVIEW.md"), "utf8");
    for (const p of enPosts) {
      expect(p.review.author, p.slug).toMatch(/ECC/);
      if (p.review.status === "pending") {
        expect(p.review.reviewer, p.slug).toBeUndefined();
        continue;
      }
      expect(p.review.status, p.slug).toBe("approved");
      expect(p.review.reviewer, p.slug).toMatch(/Farinós.*13\.981/);
      expect(legalReview, `${p.slug}: falta su aprobación en docs/LEGAL-REVIEW.md`).toContain(`/en/blog/${p.slug}/`);
    }
  });

  it("los pares existen, son uno a uno y son recíprocos en hreflang", () => {
    const es = Object.values(esPairs);
    expect(new Set(es).size, "dos artículos ingleses no pueden compartir gemelo español").toBe(es.length);
    for (const [en, esSlug] of Object.entries(esPairs)) {
      expect(enPosts.find((p) => p.slug === en), `falta el artículo inglés ${en}`).toBeDefined();
      expect(articlesByDate().find((p) => p.slug === esSlug), `falta el artículo español ${esSlug}`).toBeDefined();
      expect(esTwinOfEn(en)?.slug).toBe(esSlug);
      expect(enTwinOfEs(esSlug)?.slug).toBe(en);
      const alt = enPostAlternates(en);
      expect(alt.en).toBe(`https://asesoriafiscalecommerce.es/en/blog/${en}/`);
      expect(alt["es-ES"]).toBe(`https://asesoriafiscalecommerce.es/blog/${esSlug}/`);
      expect(alt["x-default"]).toBe(alt.en);
    }
    // Los artículos nuevos en inglés (sin gemelo) no declaran hreflang.
    for (const p of enPosts.filter((x) => !esPairs[x.slug])) expect(enPostAlternates(p.slug), p.slug).toEqual({});
  });

  it("el índice español y el inglés se declaran el uno al otro con x-default en inglés", () => {
    expect(enBlogHubAlternates()).toEqual({
      "es-ES": "https://asesoriafiscalecommerce.es/blog/",
      en: "https://asesoriafiscalecommerce.es/en/blog/",
      "x-default": "https://asesoriafiscalecommerce.es/en/blog/",
    });
  });

  // La declaración del par de índices sigue a la indexación del índice inglés: existe y todos sus artículos son indexables
  // (aprobados, o pendientes con HOLD_UNREVIEWED distinto de "true"). Se prueban los dos estados del entorno sobre los datos reales.
  it.each([
    ["HOLD_UNREVIEWED=true", "true"],
    ["HOLD_UNREVIEWED=false", "false"],
  ])("hreflang del índice español con %s: se declara solo si el índice inglés es indexable", async (_label, hold) => {
    vi.stubEnv("HOLD_UNREVIEWED", hold);
    vi.resetModules();
    const real = await import("@/content/intl/blog-en");
    const index = await import("@/content/intl");
    const enBlog = await import("@/content/intl/en-blog");
    const indexable = real.enPosts.length > 0 && real.enPosts.every((p) => p.review.status === "approved" || hold !== "true");
    expect(enBlog.isEnBlogHubIndexable()).toBe(indexable);
    expect(index.alternatesForEsPath("/blog/")).toEqual(indexable ? enBlog.enBlogHubAlternates() : undefined);
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("ningún artículo inglés trata como asunto principal lo de Asesoría Fiscal Digital (D-044, SEO-SEGMENTATION)", () => {
    const afd = /\b(self[- ]employed|freelanc\w*|autónom\w*|autonom\w*|irpf|income tax return|social security contributions?)\b/i;
    for (const p of enPosts) for (const field of [p.metaTitle, p.h1, p.slug, p.navLabel]) expect(field, `${p.slug}: «${field}»`).not.toMatch(afd);
  });

  it("los temas (`article.topics`) apuntan a páginas comerciales inglesas que existen", () => {
    for (const p of enPosts) for (const t of p.article!.topics ?? []) expect(commercial.has(t), `${p.slug} -> ${t}`).toBe(true);
  });

  it("el cuerpo del artículo inglés está en inglés: no enlaza a páginas comerciales españolas desde el texto del propio artículo", () => {
    for (const p of enPosts) {
      for (const s of p.sections) if (s.cta) expect(s.cta.href, `${p.slug}: ${s.cta.href}`).toMatch(/^(\/en\/|https:\/\/)/);
      // `related` de un artículo inglés: rutas inglesas que existen (páginas comerciales o guías); una ruta rota o española se omitiría.
      for (const r of p.related) expect(commercial.has(r) || enPosts.some((x) => enPostPath(x) === r), `${p.slug}: ${r}`).toBe(true);
    }
  });

  it("la ola A es el contrato de entrega: un array de ContentPage", () => {
    expect(Array.isArray(waveA)).toBe(true);
    expect(enPosts.length).toBeGreaterThanOrEqual(waveA.length);
  });
});

describe("campos nuevos del esquema (opcionales, D-098)", () => {
  const base = { publishedAt: "2026-12-08", category: "fiscalidad", readingMinutes: 5 };
  it("los artículos existentes siguen siendo válidos sin ellos", () => {
    expect(articleSchema.safeParse(base).success).toBe(true);
  });
  it("excerpt, featured, series y topics se validan", () => {
    expect(articleSchema.safeParse({ ...base, excerpt: "x".repeat(60), featured: true, series: "amazon", topics: ["/en/vat-registration-spain/"] }).success).toBe(true);
    expect(articleSchema.safeParse({ ...base, excerpt: "corto" }).success).toBe(false);
    expect(articleSchema.safeParse({ ...base, series: "otra" }).success).toBe(false);
    expect(articleSchema.safeParse({ ...base, topics: ["no-es-ruta"] }).success).toBe(false);
  });
});
