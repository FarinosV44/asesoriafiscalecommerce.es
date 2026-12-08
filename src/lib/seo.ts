import type { Metadata } from "next";
import { isProduction, site } from "@/content/site";

export function meta({
  title,
  description,
  path,
  index = true,
  languages,
  ogLocale = "es_ES",
  image,
  article,
}: {
  title: string;
  description: string;
  path: string;
  index?: boolean;
  /** hreflang: solo equivalentes reales (#40). Sin pasar, la página es solo española. Un objeto vacío no declara ninguno. */
  languages?: Record<string, string>;
  ogLocale?: string;
  /** Ruta de una imagen propia de la página (1200 × 630). Sin ella, la imagen común `/og.png`. */
  image?: string;
  /** Artículo del blog: `og:type` = article con sus fechas (D-098). */
  article?: { publishedTime: string; modifiedTime: string };
}): Metadata {
  const url = `${site.url}${path}`;
  const allowIndex = isProduction && index;
  const imageUrl = `${site.url}${image ?? "/og.png"}`;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url, languages: languages ?? { "es-ES": url, "x-default": url } },
    robots: allowIndex ? { index: true, follow: true } : { index: false, follow: true },
    openGraph: {
      title,
      description,
      url,
      siteName: site.name,
      locale: ogLocale,
      ...(article ? { type: "article" as const, publishedTime: article.publishedTime, modifiedTime: article.modifiedTime } : { type: "website" as const }),
      images: [{ url: imageUrl, width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title, description, ...(image ? { images: [imageUrl] } : {}) },
  };
}

export const organizationLd = {
  "@context": "https://schema.org",
  "@type": "ProfessionalService",
  "@id": `${site.url}/#org`,
  name: site.name,
  url: site.url,
  logo: `${site.url}/brand/ecc-logo.svg`,
  telephone: site.phone,
  email: site.email,
  areaServed: ["ES", "EU"],
  knowsAbout: ["IVA ecommerce", "OSS", "IOSS", "DAC7", "Intrastat", "EPR", "Registro de envases", "GPSR", "Amazon FBA", "Derecho del comercio electrónico"],
  // ECC es una línea de PRAETORIA SL con respaldo de Praetoria Abogados: se referencia la entidad del despacho
  // por su @id estable. Sin sameAs: praetoriaabogados.es no es otra URL de ECC, sino otra entidad.
  parentOrganization: { "@type": "LegalService", "@id": "https://praetoriaabogados.es/#despacho", name: site.legalBacking, url: site.legalBackingUrl },
};

export function breadcrumbLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${site.url}${it.path}` })),
  };
}

export function faqLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
