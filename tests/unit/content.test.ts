import { describe, expect, it } from "vitest";
import { articlesByDate, formatDate, pageByPath, pages, pathOf } from "@/content/registry";
import { getTool } from "@/content/tools";
import { leadSchema } from "@/lib/leads/schema";

describe("contenido", () => {
  it("rutas, títulos, descripciones y H1 únicos", () => {
    for (const key of ["metaTitle", "metaDescription", "h1"] as const) {
      const vals = pages.map((p) => p[key]);
      expect(new Set(vals).size, key).toBe(vals.length);
    }
    expect(new Set(pages.map(pathOf)).size).toBe(pages.length);
  });
  it("enlaces relacionados y herramientas existen", () => {
    for (const p of pages) {
      for (const r of p.related) expect(pageByPath(r), `${p.slug} -> ${r}`).toBeDefined();
      for (const t of p.tools) expect(getTool(t), `${p.slug} -> ${t}`).toBeDefined();
    }
  });
  it("ningún contenido se marca como aprobado sin revisor", () => {
    for (const p of pages) if (p.review.status === "approved") expect(p.review.reviewer).toBeTruthy();
  });
  it("no hay afirmaciones prohibidas", () => {
    const banned = [/garantiza(mos)? (el )?resultado/i, /oficinas en \d+ países/i, /líderes/i, /\d+ clientes/i];
    const text = JSON.stringify(pages);
    for (const b of banned) expect(text).not.toMatch(b);
  });
});

describe("blog", () => {
  it("los artículos van bajo /blog/, del más reciente al más antiguo, y solo ellos llevan fecha", () => {
    const list = articlesByDate();
    expect(list.length).toBeGreaterThan(0);
    for (const a of list) expect(pathOf(a)).toMatch(/^\/blog\/[a-z0-9-]+\/$/);
    const dates = list.map((a) => a.article!.publishedAt);
    expect([...dates].sort().reverse()).toEqual(dates);
    for (const p of pages) expect(!!p.article, p.slug).toBe(p.kind === "articulo");
  });
  it("formatea la fecha en español sin depender de la zona horaria", () => {
    expect(formatDate("2026-11-28")).toBe("28 de noviembre de 2026");
  });
});

describe("solicitudes", () => {
  it("exige privacidad y correo válido", () => {
    expect(leadSchema.safeParse({ funnel: "express", name: "Ana", email: "x", privacy: true }).success).toBe(false);
    expect(leadSchema.safeParse({ funnel: "express", name: "Ana", email: "ana@example.com", privacy: false }).success).toBe(false);
    expect(leadSchema.safeParse({ funnel: "express", name: "Ana", email: "ana@example.com", privacy: true }).success).toBe(true);
  });
  it("rechaza códigos de catálogo inventados", () => {
    expect(leadSchema.safeParse({ funnel: "quick", name: "Ana", email: "ana@example.com", privacy: true, markets: ["XX"] }).success).toBe(false);
  });
});

it("acepta solo teléfono como medio de contacto", () => {
  expect(leadSchema.safeParse({ funnel: "express", name: "Ana", phone: "+34 600 000 000", privacy: true }).success).toBe(true);
  expect(leadSchema.safeParse({ funnel: "express", name: "Ana", privacy: true }).success).toBe(false);
});
