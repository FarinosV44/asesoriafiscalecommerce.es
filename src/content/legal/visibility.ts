import type { MetadataRoute } from "next";
import { platformOpen } from "../../lib/platform";
import { site, TERMS_VERSION } from "../site";
import { legalAlternates, legalKeys, legalPaths } from "./paths";
import { LEGAL_DOCS_REVIEW_STATUS } from "./types";

/**
 * Cuándo se muestran las condiciones y el encargo de tratamiento (B1 de la ronda de correcciones). Son borradores para el
 * letrado: mientras la plataforma no esté abierta y el texto no esté aprobado, no se indexan, no están en el sitemap y no
 * se enlazan desde el pie ni desde la privacidad. Las páginas siguen existiendo por URL para que el letrado las lea.
 * Única fuente de la regla: pies, privacidad, sitemap y robots de las cuatro páginas la usan.
 */
export function legalDocsPublished(open: boolean = platformOpen, status: "pending" | "approved" = LEGAL_DOCS_REVIEW_STATUS): boolean {
  return open || status === "approved";
}

export type LegalFooterLink = { href: string; label: string };

const footerLabels = {
  es: { terms: "Condiciones", dpa: "Encargo de tratamiento" },
  en: { terms: "Terms of use", dpa: "Data processing agreement" },
} as const;

/** Enlaces del pie para un idioma. Solo existen en español e inglés; otros idiomas y el caso «no publicado» devuelven vacío. */
export function legalFooterLinks(locale: string, published: boolean = legalDocsPublished()): LegalFooterLink[] {
  if (!published || (locale !== "es" && locale !== "en")) return [];
  return [
    { href: legalPaths.terms[locale], label: footerLabels[locale].terms },
    { href: legalPaths.dpa[locale], label: footerLabels[locale].dpa },
  ];
}

/** Entradas del sitemap de los cuatro documentos (vacío si no están publicados), con hreflang recíproco. */
export function legalSitemapEntries(published: boolean = legalDocsPublished()): MetadataRoute.Sitemap {
  if (!published) return [];
  return legalKeys.flatMap((key) =>
    (["es", "en"] as const).map((l) => ({ url: `${site.url}${legalPaths[key][l]}`, lastModified: new Date(TERMS_VERSION), alternates: { languages: legalAlternates(key) } })),
  );
}
