import { describe, expect, it } from "vitest";
import { waveA } from "@/content/intl/blog-en/posts-wave-a";
import { enPages, enPathOf } from "@/content/intl/en-content";
import { intlPages, intlPath } from "@/content/intl";
import { enStatic } from "@/content/intl/en-static";
import { toolEnForEsSlug, toolEnPath, toolsEn, TOOLS_EN_HUB } from "@/content/intl/tools-en";
import { pageByPath, pages } from "@/content/registry";
import { pageSchema } from "@/content/schema";

/**
 * Ola A del blog en inglés (8 guías). Comprueba el contrato de entrega: esquema, slugs únicos y sin choque con los españoles,
 * fuentes oficiales, revisión pendiente, sin plazos de trabajo de ECC, enlaces internos que existen, y límites de título y meta.
 */

const OFFICIAL = /^https:\/\/([a-z0-9-]+\.)*(gob\.es|boe\.es|bundesumweltministerium\.de|europa\.eu)\//;

/** Rutas inglesas a las que puede enlazar un artículo: comerciales, herramientas, estáticas y las propias guías de la ola. */
const routes = new Set<string>([
  "/en/",
  "/en/plans/",
  "/en/blog/",
  TOOLS_EN_HUB,
  ...intlPages.filter((p) => p.locale === "en").map(intlPath),
  ...enPages.map(enPathOf),
  ...toolsEn.map(toolEnPath),
  ...enStatic.map((s) => s.en),
  ...waveA.map((p) => `/en/blog/${p.slug}/`),
]);

/** Todo el texto visible de un artículo, para buscar frases prohibidas. */
const textOf = (p: (typeof waveA)[number]): string =>
  [
    p.metaTitle,
    p.metaDescription,
    p.h1,
    p.intro,
    ...p.highlights,
    ...p.sections.flatMap((s) => [s.h2, ...s.body, ...(s.bullets ?? []), ...(s.table ? [s.table.caption, ...s.table.head, ...s.table.rows.flat()] : []), s.cta?.text ?? "", s.callout?.title ?? "", s.callout?.text ?? ""]),
    ...p.faqs.flatMap((f) => [f.q, f.a]),
  ].join("\n");

describe("blog inglés, ola A", () => {
  it("son ocho guías, cada una válida según pageSchema y de kind articulo", () => {
    expect(waveA).toHaveLength(8);
    for (const p of waveA) {
      expect(pageSchema.safeParse(p).success, p.slug).toBe(true);
      expect(p.kind, p.slug).toBe("articulo");
      expect(p.article, p.slug).toBeDefined();
    }
  });

  it("los slugs son únicos y no chocan con los de las páginas españolas", () => {
    const slugs = waveA.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    const es = new Set(pages.map((p) => p.slug));
    for (const s of slugs) expect(es.has(s), `${s} ya existe en español`).toBe(false);
  });

  it("cada guía tiene al menos tres fuentes oficiales con https y revisión pendiente sin revisor", () => {
    for (const p of waveA) {
      expect(p.sources.length, p.slug).toBeGreaterThanOrEqual(3);
      for (const s of p.sources) expect(s.url, `${p.slug}: ${s.url}`).toMatch(OFFICIAL);
      expect(new Set(p.sources.map((s) => s.url)).size, `${p.slug}: fuentes repetidas`).toBe(p.sources.length);
      expect(p.review.status, p.slug).toBe("pending");
      expect(p.review.reviewer, p.slug).toBeUndefined();
      expect(p.review.author, p.slug).toMatch(/ECC/);
    }
  });

  it("no promete plazos ni duraciones del trabajo de ECC (sin «weeks»/«semanas»)", () => {
    for (const p of waveA) {
      const t = textOf(p);
      expect(t, `${p.slug}: «weeks»`).not.toMatch(/\bweeks?\b/i);
      expect(t, `${p.slug}: «semanas»`).not.toMatch(/\bsemanas?\b/i);
      expect(t, `${p.slug}: duración del trabajo`).not.toMatch(/\b(within|in|takes?|usually|typically)\s+(about\s+|around\s+)?\d+\s*(business\s+|working\s+)?(days?|hours?|months?)\b/i);
      expect(t, `${p.slug}: precio inventado`).not.toMatch(/(€|EUR\s?)\s?\d{2,}\s*(\/|per)\s*(month|year)/i);
    }
  });

  it("los enlaces internos (related, cta, topics) apuntan a rutas que existen y las herramientas se resuelven", () => {
    for (const p of waveA) {
      for (const r of p.related) expect(routes.has(r), `${p.slug} related -> ${r}`).toBe(true);
      for (const s of p.sections) if (s.cta) expect(routes.has(s.cta.href), `${p.slug} cta -> ${s.cta.href}`).toBe(true);
      for (const t of p.article?.topics ?? []) expect(routes.has(t), `${p.slug} topic -> ${t}`).toBe(true);
      for (const slug of p.tools) expect(toolEnForEsSlug(slug), `${p.slug} tool -> ${slug}`).toBeDefined();
      expect(new Set(p.related).size, `${p.slug}: related repetido`).toBe(p.related.length);
      expect(p.related.includes(`/en/blog/${p.slug}/`), `${p.slug} se enlaza a sí mismo`).toBe(false);
      for (const r of p.related) expect(pageByPath(r) ?? true).toBeTruthy();
    }
  });

  it("título de 60 caracteres como máximo y meta descripción de 120 a 160", () => {
    for (const p of waveA) {
      expect(p.metaTitle.length, `${p.slug}: título de ${p.metaTitle.length}`).toBeLessThanOrEqual(60);
      expect(p.metaDescription.length, `${p.slug}: meta de ${p.metaDescription.length}`).toBeGreaterThanOrEqual(120);
      expect(p.metaDescription.length, `${p.slug}: meta de ${p.metaDescription.length}`).toBeLessThanOrEqual(160);
    }
  });

  it("respeta D-091 y el reparto con AFD: sin las palabras de las páginas dueñas ni temas de autónomo en título, H1 o slug", () => {
    for (const p of waveA) {
      const head = `${p.metaTitle} ${p.h1} ${p.slug}`.toLowerCase();
      expect(head, p.slug).not.toMatch(/fiscal representative spain|how to sell on amazon spain|self[- ]employed|freelanc|aut[oó]nomo|irpf/);
    }
  });

  it("cada guía lleva extracto, temas (1 a 3) y como mucho una es la destacada; la serie solo en las de Amazon", () => {
    for (const p of waveA) {
      expect(p.article?.excerpt, p.slug).toBeDefined();
      const topics = p.article?.topics ?? [];
      expect(topics.length, p.slug).toBeGreaterThanOrEqual(1);
      expect(topics.length, p.slug).toBeLessThanOrEqual(3);
    }
    expect(waveA.filter((p) => p.article?.featured).length).toBe(1);
    expect(waveA.filter((p) => p.article?.series === "amazon").map((p) => p.slug)).toEqual(["amazon-pan-eu-spanish-vat"]);
  });

  it("cada guía tiene contenido sustancial: tabla o lista, preguntas, ejemplo anónimo y llamada a la acción", () => {
    for (const p of waveA) {
      expect(p.sections.some((s) => s.table), `${p.slug}: sin tabla`).toBe(true);
      expect(p.sections.some((s) => s.cta), `${p.slug}: sin CTA`).toBe(true);
      expect(p.faqs.length, p.slug).toBeGreaterThanOrEqual(4);
      expect(textOf(p), `${p.slug}: el ejemplo hipotético debe decir que no es real`).toMatch(/illustrations?, not (a )?real|hypothetical/i);
    }
  });
});
