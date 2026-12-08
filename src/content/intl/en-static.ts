/**
 * Páginas inglesas sueltas con equivalente español (D-083, unidad 2D): quiénes somos, contacto y presupuesto. Una sola fuente para
 * el selector de idioma, el hreflang, el sitemap y el registro del menú inglés (`enRegistry`).
 */
import { site } from "@/content/site";

export type EnStaticKey = "about" | "contact" | "quote" | "quote-instant";

export const enStatic: { key: EnStaticKey; es: string; en: string; label: string; /** Texto pendiente de revisión: solo se anuncia con el contenido sin revisar abierto (HOLD_UNREVIEWED, D-039). */ unreviewed?: true }[] = [
  { key: "about", es: "/quienes-somos/", en: "/en/about/", label: "About us" },
  { key: "contact", es: "/contacto/", en: "/en/contact/", label: "Contact" },
  { key: "quote", es: "/presupuesto/", en: "/en/quote/", label: "Request a quote" },
  { key: "quote-instant", es: "/presupuesto/instantaneo/", en: "/en/quote/instant/", label: "Instant quote", unreviewed: true },
];

export const enStaticByKey = (key: EnStaticKey) => enStatic.find((p) => p.key === key)!;

/** hreflang recíproco ES↔EN. x-default es el inglés (D-066). */
export function enStaticAlternates(p: { es: string; en: string }): Record<string, string> {
  const en = `${site.url}${p.en}`;
  return { "es-ES": `${site.url}${p.es}`, en, "x-default": en };
}

/** Para la página española: su equivalente inglés, o undefined si no lo tiene. */
export const enStaticAlternatesForEsPath = (esPath: string): Record<string, string> | undefined => {
  const p = enStatic.find((x) => x.es === esPath);
  return p ? enStaticAlternates(p) : undefined;
};
