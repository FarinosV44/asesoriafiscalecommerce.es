/**
 * Páginas inglesas sueltas con equivalente español (D-083, unidad 2D): quiénes somos, contacto y presupuesto. Una sola fuente para
 * el selector de idioma, el hreflang, el sitemap y el registro del menú inglés (`enRegistry`).
 */
import { site } from "@/content/site";

export type EnStaticKey = "about" | "contact" | "quote" | "quote-instant";

export const enStatic: { key: EnStaticKey; es: string; en: string; label: string; /** Título y descripción de la página: los usan la propia página y llms.txt. */ meta?: { title: string; description: string }; /** Texto pendiente de revisión: solo se anuncia con el contenido sin revisar abierto (HOLD_UNREVIEWED, D-039). */ unreviewed?: true }[] = [
  { key: "about", es: "/quienes-somos/", en: "/en/about/", label: "About us", meta: { title: "About us | European Commerce Compliance and Praetoria", description: "European Commerce Compliance is Praetoria's service line for e-commerce companies: tax, EPR, product compliance and legal services." } },
  { key: "contact", es: "/contacto/", en: "/en/contact/", label: "Contact", meta: { title: "Contact | European Commerce Compliance", description: `Speak to an e-commerce tax and legal specialist: phone ${site.phone}, email ${site.email} or the express contact form.` } },
  { key: "quote", es: "/presupuesto/", en: "/en/quote/", label: "Request a quote", meta: { title: "Request a quote for e-commerce tax and legal support | ECC", description: "Request a quote for international VAT, OSS, EPR, GPSR or legal services for your online shop. Three steps, no sign-up, reply during office hours." } },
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
