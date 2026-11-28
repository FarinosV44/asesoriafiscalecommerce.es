import { z } from "zod";

export const sourceSchema = z.object({
  label: z.string().min(3),
  url: z.url(),
});

/**
 * Ficha de revisión jurídica. Ningún contenido se marca como "approved" desde el código:
 * lo cambia una persona del despacho tras revisarlo (docs/LEGAL-REVIEW.md).
 */
export const reviewSchema = z.object({
  status: z.enum(["pending", "approved"]),
  jurisdiction: z.string(),
  author: z.string(),
  reviewer: z.string().optional(),
  updatedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  effectiveAt: z.string().optional(),
  nextReview: z.string().optional(),
  notes: z.string().optional(),
});

export const sectionSchema = z.object({
  h2: z.string(),
  body: z.array(z.string()).min(1),
  bullets: z.array(z.string()).optional(),
});

export const pageKinds = ["servicio", "pais", "marketplace", "solucion"] as const;

export const pageSchema = z.object({
  kind: z.enum(pageKinds),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  navLabel: z.string(),
  metaTitle: z.string().min(20).max(70),
  metaDescription: z.string().min(70).max(165),
  eyebrow: z.string(),
  h1: z.string(),
  intro: z.string(),
  highlights: z.array(z.string()).max(4),
  sections: z.array(sectionSchema).min(2),
  /** Quién presta el servicio: el despacho directamente o con colaboradores locales. */
  provider: z.enum(["directo", "colaborador", "mixto"]),
  faqs: z.array(z.object({ q: z.string(), a: z.string() })).min(2),
  sources: z.array(sourceSchema).min(1),
  related: z.array(z.string()),
  tools: z.array(z.string()),
  quote: z.object({
    services: z.array(z.string()).default([]),
    markets: z.array(z.string()).default([]),
    channel: z.string().optional(),
  }),
  review: reviewSchema,
});

export type ContentPage = z.infer<typeof pageSchema>;
export type PageKind = (typeof pageKinds)[number];

export const kindBase: Record<PageKind, string> = {
  servicio: "/servicios",
  pais: "/paises",
  marketplace: "/marketplaces",
  solucion: "/soluciones",
};

export const kindLabel: Record<PageKind, string> = {
  servicio: "Servicios",
  pais: "Países",
  marketplace: "Marketplaces",
  solucion: "Soluciones",
};
