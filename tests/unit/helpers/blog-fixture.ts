import type { ArticleCategory, ContentPage } from "@/content/schema";

/** Artículo inglés de prueba con la forma que debe entregar quien redacta el blog inglés (D-098): `ContentPage` de kind "articulo". */
export function fixturePost(slug: string, o: Partial<{ category: ArticleCategory; publishedAt: string; featured: boolean; series: "amazon"; topics: string[]; excerpt: string; status: "pending" | "approved"; tools: string[]; callout: boolean }> = {}): ContentPage {
  return {
    kind: "articulo",
    slug,
    navLabel: `Guide ${slug}`,
    metaTitle: `Guide ${slug}: what a foreign seller needs to know`,
    metaDescription: `A fixture guide about ${slug} for international sellers who ship into Spain and the EU, with the official sources.`,
    eyebrow: "Guide",
    h1: `Everything a foreign seller needs to know about ${slug}`,
    intro: `This is the introduction of the fixture guide ${slug}. It is the lede under the title.`,
    highlights: ["First key takeaway of the guide", "Second key takeaway of the guide"],
    sections: [
      {
        h2: "What changes for you",
        body: ["First paragraph of the first section.", "Second paragraph of the first section."],
        bullets: ["A bullet point"],
        ...(o.callout ? { callout: { tone: "deadline" as const, title: "Deadline", text: "Register before the first sale in Spain." } } : {}),
      },
      {
        h2: "Rates and deadlines",
        body: ["A paragraph before the table."],
        table: { caption: "Rates by country", head: ["Country", "Rate"], rows: [["Spain", "21 %"], ["Germany", "19 %"]] },
        cta: { text: "Need a hand?", label: "Request a quote", href: "/en/quote/" },
      },
      { h2: "What changes for you", body: ["A repeated heading must get a distinct anchor."] },
    ],
    provider: "directo",
    faqs: [
      { q: "Is this legal advice?", a: "No. It is general information." },
      { q: "Who writes it?", a: "The ECC editorial team." },
    ],
    sources: [{ label: "Agencia Tributaria", url: "https://sede.agenciatributaria.gob.es/" }],
    related: [],
    tools: o.tools ?? [],
    quote: { services: [], markets: [] },
    review: {
      status: o.status ?? "pending",
      jurisdiction: "Spain",
      author: "ECC editorial team (technical draft)",
      updatedAt: o.publishedAt ?? "2026-12-08",
      nextReview: "2027-06-08",
      ...(o.status === "approved" ? { reviewer: "Jane Lawyer, lawyer" } : {}),
    },
    article: {
      publishedAt: o.publishedAt ?? "2026-12-08",
      category: o.category ?? "fiscalidad",
      readingMinutes: 6,
      ...(o.excerpt ? { excerpt: o.excerpt } : {}),
      ...(o.featured ? { featured: true } : {}),
      ...(o.series ? { series: o.series } : {}),
      ...(o.topics ? { topics: o.topics } : {}),
    },
  };
}
