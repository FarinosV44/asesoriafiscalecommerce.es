/**
 * Páginas inglesas de países, marketplaces y soluciones (D-083, unidad 2). Cada una es la versión adaptada de una página española
 * (`es`): el inglés aporta solo los textos visibles; lo que no cambia con el idioma (páginas relacionadas, herramientas, proveedor,
 * parámetros del formulario y plazo de revisión) se hereda de la española para que no pueda divergir. El estado de revisión nunca se hereda como «approved»: una traducción adaptada necesita su propia revisión lingüística y
 * jurídica, así que todas nacen `pending` (docs/LEGAL-REVIEW.md). Se indexan con la misma regla que las españolas (D-039).
 *
 * Este módulo solo depende del registro español y del esquema: así `intl/index.ts` puede consultarlo sin ciclos.
 */
import { getPage } from "@/content/registry";
import { kindBase, pageSchema, type ContentPage, type PageKind } from "@/content/schema";
import { indexUnreviewed, site } from "@/content/site";
import { countriesInput } from "./en-pages/countries";
import { marketplacesInput } from "./en-pages/marketplaces";
import { solutionsInput } from "./en-pages/solutions";

export type EnKind = Extract<PageKind, "pais" | "marketplace" | "solucion">;
export const enKinds: EnKind[] = ["pais", "marketplace", "solucion"];

export const enKindBase: Record<EnKind, string> = { pais: "/en/countries", marketplace: "/en/marketplaces", solucion: "/en/solutions" };
export const enKindLabel: Record<EnKind, string> = { pais: "Countries", marketplace: "Marketplaces", solucion: "Solutions" };

/** Lo que redacta quien escribe la versión inglesa. Todo lo demás sale de la página española (`es`). */
export type EnInput = Pick<ContentPage, "navLabel" | "metaTitle" | "metaDescription" | "eyebrow" | "h1" | "intro" | "highlights" | "sections" | "faqs" | "sources" | "providerText"> & {
  /** Slug de la página española equivalente. */
  es: string;
  /** Slug inglés (URL). */
  slug: string;
  /** Necesidad que precarga el formulario internacional: epr-rep, packaging, vat, fiscal-rep, gpsr, lawyer o amazon. */
  need: string;
  /** Jurisdicción en inglés (ámbito del Service y ficha de revisión). */
  jurisdiction: string;
  /** Nota de revisión en inglés (qué hay que verificar), si la española la tenía. */
  notes?: string;
  /** Fecha de la última revisión del texto inglés, si difiere de la fecha general. */
  updatedAt?: string;
};

export type EnContentPage = ContentPage & { esSlug: string; need: string };

const TODAY = "2026-12-07";

/** Construye la página inglesa a partir de la española. Falla al cargar si la española no existe: no hay páginas huérfanas. */
export function enPage(kind: EnKind, i: EnInput): EnContentPage {
  const es = getPage(kind, i.es);
  if (!es) throw new Error(`Falta la página española ${kind}/${i.es} para ${i.slug}`);
  const { es: _es, slug, need, jurisdiction, notes, updatedAt, ...texts } = i;
  void _es;
  const page = pageSchema.parse({
    kind,
    slug,
    ...texts,
    provider: es.provider,
    related: es.related,
    tools: es.tools,
    quote: es.quote,
    review: {
      status: "pending",
      jurisdiction,
      author: "ECC drafting team (technical draft)",
      updatedAt: updatedAt ?? TODAY,
      nextReview: es.review.nextReview,
      notes,
    },
  });
  return { ...page, esSlug: i.es, need };
}

export const enPages: EnContentPage[] = [...countriesInput.map((i) => enPage("pais", i)), ...marketplacesInput.map((i) => enPage("marketplace", i)), ...solutionsInput.map((i) => enPage("solucion", i))];

export const enPagesOf = (kind: EnKind): EnContentPage[] => enPages.filter((p) => p.kind === kind);
export const getEnPage = (kind: EnKind, slug: string): EnContentPage | undefined => enPages.find((p) => p.kind === kind && p.slug === slug);
export const enPathOf = (p: Pick<EnContentPage, "kind" | "slug">): string => `${enKindBase[p.kind as EnKind]}/${p.slug}/`;
export const esPathOfEn = (p: Pick<EnContentPage, "kind" | "esSlug">): string => `${kindBase[p.kind]}/${p.esSlug}/`;
export const enByEsPath = (esPath: string): EnContentPage | undefined => enPages.find((p) => esPathOfEn(p) === esPath);
export const enHubPath = (kind: EnKind): string => `${enKindBase[kind]}/`;
export const esHubPath = (kind: EnKind): string => `${kindBase[kind]}/`;

/** Misma puerta que las páginas españolas (D-039): aprobada o INDEX_UNREVIEWED. */
export const isEnIndexable = (p: Pick<ContentPage, "review">): boolean => p.review.status === "approved" || indexUnreviewed;

/** El índice se publica con todas sus páginas: si alguna no fuera indexable, el índice tampoco. */
export const isEnHubIndexable = (kind: EnKind): boolean => enPagesOf(kind).length > 0 && enPagesOf(kind).every(isEnIndexable);

/** hreflang recíproco ES↔EN de una página. x-default es el inglés (D-066). */
export function enAlternates(p: Pick<EnContentPage, "kind" | "slug" | "esSlug">): Record<string, string> {
  const en = `${site.url}${enPathOf(p)}`;
  return { "es-ES": `${site.url}${esPathOfEn(p)}`, en, "x-default": en };
}

export function enHubAlternates(kind: EnKind): Record<string, string> {
  const en = `${site.url}${enHubPath(kind)}`;
  return { "es-ES": `${site.url}${esHubPath(kind)}`, en, "x-default": en };
}

/** Para la página española: sus equivalentes ingleses, o undefined mientras no existan o no sean indexables (como `alternatesForEsPath`). */
export function enAlternatesForEsPath(esPath: string): Record<string, string> | undefined {
  const hub = enKinds.find((k) => esHubPath(k) === esPath);
  if (hub) return isEnHubIndexable(hub) ? enHubAlternates(hub) : undefined;
  const p = enByEsPath(esPath);
  return p && isEnIndexable(p) ? enAlternates(p) : undefined;
}

/** Texto de los índices ingleses. */
export const enHubCopy: Record<EnKind, { metaTitle: string; metaDescription: string; h1: string; intro: string }> = {
  pais: {
    metaTitle: "Selling online in each European country: VAT and EPR | ECC",
    metaDescription: "VAT, packaging and local rules for selling online in Spain, Germany, France, Italy, Portugal, the UK, the Netherlands, Belgium and Poland.",
    h1: "Selling online in each European country",
    intro: "VAT, packaging and the quirks of each market. We start with the countries where most cross-border sellers expand first.",
  },
  marketplace: {
    metaTitle: "Tax and legal support by sales channel: Amazon, Shopify | ECC",
    metaDescription: "Tax and legal obligations by sales channel: Amazon FBA and FBM, Pan-European FBA, Shopify, WooCommerce, TikTok Shop, Etsy, eBay and more.",
    h1: "Support that matches your sales channel",
    intro: "Each channel changes who collects the VAT, where your stock sits and what the platform asks of you.",
  },
  solucion: {
    metaTitle: "Common problems for online sellers and how to solve them",
    metaDescription: "Solutions for online sellers: suspended Amazon accounts, held funds, LUCID registration, tax inspections, back VAT and legal adaptation.",
    h1: "I have a problem with my shop or my account",
    intro: "Suspended accounts, held funds, tax authority requests or registrations that Amazon demands. What to do, and in what order.",
  },
};

/**
 * Etiquetas inglesas de los importes de src/content/prices.ts (las cifras salen de allí, nunca se repiten). Clave: etiqueta
 * española. Una prueba comprueba que cada importe que muestra una página inglesa tiene su etiqueta.
 */
export const priceLabelEn: Record<string, string> = {
  "NIF y alta en IVA en otro país de la UE": "Tax number and VAT registration in another EU country",
  "Declaraciones periódicas en ese país": "Periodic VAT returns in that country",
  "Gestión recurrente por país": "Ongoing management per country",
  "Autónomo con ventas a otros países de la UE o en marketplaces de otros países (contabilidad, IVA, IRPF y OSS)":
    "Sole trader (autónomo) selling to other EU countries or on marketplaces in other countries (bookkeeping, VAT, income tax and OSS)",
  "Sociedad limitada con tienda online o marketplace": "Limited company (SL) with an online shop or marketplace",
  "Alta censal y puesta en marcha (036, OSS si procede)": "Tax census registration and set-up (form 036, OSS where applicable)",
  "Alta en la ventanilla única OSS": "Registration in the OSS one-stop shop",
  "Declaración OSS trimestral (modelo 369)": "Quarterly OSS return (form 369)",
  "Condiciones de venta y suscripción para producto digital": "Terms of sale and subscription for a digital product",
  "Diagnóstico de la situación de IVA": "Diagnosis of your VAT position",
  "Regularización (declaraciones complementarias, altas atrasadas)": "Regularisation (supplementary returns, overdue registrations)",
  "Análisis de la suspensión y plan de acción (POA)": "Analysis of the suspension and plan of action (POA)",
  "Recurso o reclamación posterior": "Subsequent appeal or claim",
  "Estudio y reclamación de fondos retenidos": "Review and claim of withheld funds",
  "Registro en LUCID y coordinación del sistema dual": "LUCID registration and dual-system coordination",
  "Comunicación anual de cantidades": "Annual quantity report",
  "Primera revisión del requerimiento o de la comprobación": "First review of the request or audit",
  "Defensa en el procedimiento": "Defence in the proceedings",
  "Auditoría legal de la tienda online": "Legal audit of the online shop",
  "Textos legales a medida": "Tailor-made legal texts",
};
