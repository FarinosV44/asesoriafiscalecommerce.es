import { z } from "zod";
import { sisterPlaces } from "@/lib/sister";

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
  /** Tabla comparativa (blog Amazon, #48): cabecera y filas de texto. */
  table: z.object({ caption: z.string(), head: z.array(z.string()).min(2), rows: z.array(z.array(z.string())).min(1) }).optional(),
  /** Llamada a la acción contextual tras la sección (artículos, #48). */
  cta: z.object({ text: z.string(), label: z.string(), href: z.string() }).optional(),
  /**
   * Recuadro destacado tras los párrafos de la sección (blog, D-098): `note` (aviso general), `deadline` (plazo o fecha límite)
   * y `rule` (norma oficial, con su cita). Opcional: ninguna página existente lo usa.
   */
  callout: z.object({ tone: z.enum(["note", "deadline", "rule"]), title: z.string().min(2), text: z.string().min(10) }).optional(),
});

/**
 * Bloque comercial de un servicio (#61–#63): para quién, modalidades sin precio, qué se obtiene,
 * documentación, proceso de contratación y qué no es. Con `need`, el formulario del héroe es el embudo
 * de representación (país, productos, envases, canales, cantidades y situación).
 */
export const offerSchema = z.object({
  forWhom: z.array(z.string()).min(2),
  whenMandatory: z.array(z.string()).min(1),
  modalities: z.array(z.object({ name: z.string(), text: z.string() })).min(2).max(4),
  outcomes: z.array(z.string()).min(3),
  documents: z.array(z.string()).min(2),
  process: z.array(z.object({ title: z.string(), text: z.string() })).min(3).max(6),
  complementary: z.array(z.object({ label: z.string(), href: z.string() })).min(1),
  notThis: z.string(),
  need: z.enum(["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr", "lawyer", "amazon"]).optional(),
});

export const pageKinds = ["servicio", "pais", "marketplace", "solucion", "articulo"] as const;

export const articleCategories = ["fiscalidad", "envases-producto", "marketplaces", "juridico"] as const;

/** Datos propios de un artículo del blog (portado de Mobility, issue #20). */
export const articleSchema = z.object({
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.enum(articleCategories),
  readingMinutes: z.number().int().min(1).max(60),
  /**
   * Campos opcionales del blog (D-098). `excerpt`: texto de la tarjeta (sin él se usa `metaDescription`). `featured`: candidato al
   * destacado del índice (sin ninguno se destaca el más reciente). `series`: serie a la que pertenece (`amazon`). `topics`: rutas de
   * las páginas comerciales del mismo idioma a las que sirve la guía (p. ej. `/en/vat-registration-spain/`); con ellas la página
   * comercial lista la guía en «Guides for this topic».
   */
  excerpt: z.string().min(40).max(240).optional(),
  featured: z.boolean().optional(),
  series: z.enum(["amazon"]).optional(),
  topics: z.array(z.string().regex(/^\/[a-z0-9\-/]+\/$/)).max(6).optional(),
});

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
  /**
   * Derivación contextual a Asesoría Fiscal Digital tras las secciones (D-044). Solo en páginas donde el lector puede
   * necesitar lo que aquí no se presta (IRPF, IVA nacional, cuota de autónomos, renta). Nunca en todas las páginas.
   */
  referral: z.object({ place: z.enum(sisterPlaces), title: z.string(), text: z.string(), linkLabel: z.string() }).optional(),
  /** Quién presta el servicio: el despacho directamente o con colaboradores locales. */
  provider: z.enum(["directo", "colaborador", "mixto"]),
  /** Texto propio de quién presta el servicio, cuando la nota genérica se queda corta (#61–#63). */
  providerText: z.string().optional(),
  offer: offerSchema.optional(),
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
  article: articleSchema.optional(),
}).refine((p) => (p.kind === "articulo") === !!p.article, {
  message: "solo los artículos llevan fecha y categoría, y todos la llevan",
  path: ["article"],
});

export type ContentPage = z.infer<typeof pageSchema>;
export type PageKind = (typeof pageKinds)[number];

export const kindBase: Record<PageKind, string> = {
  servicio: "/servicios",
  pais: "/paises",
  marketplace: "/marketplaces",
  solucion: "/soluciones",
  articulo: "/blog",
};

export const kindLabel: Record<PageKind, string> = {
  servicio: "Servicios",
  pais: "Países",
  marketplace: "Marketplaces",
  solucion: "Soluciones",
  articulo: "Blog",
};

export type ArticleCategory = (typeof articleCategories)[number];

export const categoryLabel: Record<ArticleCategory, string> = {
  fiscalidad: "Fiscalidad e IVA",
  "envases-producto": "Envases y producto",
  marketplaces: "Marketplaces",
  juridico: "Jurídico",
};

/** Categorías del blog en inglés (D-098). Mismas claves que `categoryLabel`. */
export const categoryLabelEn: Record<ArticleCategory, string> = {
  fiscalidad: "Tax and VAT",
  "envases-producto": "Packaging and product",
  marketplaces: "Marketplaces",
  juridico: "Legal",
};
