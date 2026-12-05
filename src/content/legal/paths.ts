import { site } from "../site";
import type { LegalDocKey, LegalLocale } from "./types";

/** Rutas de cada documento por idioma. Fuente única para páginas, pie, sitemap, hreflang y selector de idioma. */
export const legalPaths: Record<LegalDocKey, Record<LegalLocale, string>> = {
  terms: { es: "/condiciones/", en: "/en/terms/" },
  dpa: { es: "/encargo-tratamiento/", en: "/en/dpa/" },
};

export const legalKeys: readonly LegalDocKey[] = ["terms", "dpa"];

/** hreflang recíproco. El inglés es el idioma por defecto de la plataforma (D-066). */
export function legalAlternates(key: LegalDocKey): Record<string, string> {
  const p = legalPaths[key];
  return { "es-ES": `${site.url}${p.es}`, en: `${site.url}${p.en}`, "x-default": `${site.url}${p.en}` };
}
