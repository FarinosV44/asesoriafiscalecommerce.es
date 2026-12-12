import { enPagesOf, enPathOf } from "@/content/intl/en-content";
import { pagesOf, pathOf } from "@/content/registry";

/**
 * Franja de marketplaces de la portada (D-101). Son los canales en los que venden nuestros clientes potenciales,
 * no socios: ECC no tiene acuerdos de colaboración con ninguna plataforma y el texto no puede sugerirlo (CLAUDE.md:
 * no inventar colaboradores). Los nombres se pintan como texto, sin logotipos oficiales: es un uso descriptivo de
 * la marca, con la nota de titularidad debajo.
 *
 * `slug` es el de la página española del canal, si existe; la versión inglesa enlaza la página inglesa que la traduce.
 */
/**
 * `logo`: archivo en `public/marketplaces/` con el logotipo OFICIAL descargado del kit de prensa de la plataforma
 * (lo aporta el propietario, respetando las condiciones de uso de cada marca). Sin archivo, se pinta el nombre.
 * Ningún logotipo se dibuja ni se recrea en el código.
 */
const strip: { name: string; slug?: string; logo?: string }[] = [
  { name: "Amazon", slug: "amazon-fba" },
  { name: "Shopify", slug: "shopify" },
  { name: "eBay", slug: "ebay" },
  { name: "Etsy", slug: "etsy" },
  { name: "TikTok Shop", slug: "tiktok-shop" },
  { name: "WooCommerce", slug: "woocommerce" },
  { name: "Miravia", slug: "miravia" },
  { name: "Zalando" },
  { name: "Temu", slug: "temu" },
  { name: "Cdiscount" },
  { name: "OTTO" },
  { name: "bol." },
];

export type StripItem = { name: string; href?: string; logo?: string };

export function marketplaceStrip(locale: "es" | "en"): StripItem[] {
  if (locale === "es") {
    const es = pagesOf("marketplace");
    return strip.map(({ name, slug, logo }) => {
      const page = slug ? es.find((p) => p.slug === slug) : undefined;
      return { name, logo: logo && `/marketplaces/${logo}`, href: page ? pathOf(page) : undefined };
    });
  }
  const en = enPagesOf("marketplace");
  return strip.map(({ name, slug, logo }) => {
    const page = slug ? en.find((p) => p.esSlug === slug) : undefined;
    return { name, logo: logo && `/marketplaces/${logo}`, href: page ? enPathOf(page) : undefined };
  });
}

export const marketplaceStripCopy = {
  es: {
    label: "Expertos en fiscalidad de las principales plataformas de ecommerce",
    subtitle: "Asesoramos a vendedores online en sus obligaciones de IVA, registros fiscales, representación fiscal y cumplimiento normativo en Europa.",
    // Enlaces a los servicios, sin afirmar que todos aplican a todo vendedor.
    servicesLead: "Según dónde vendas, desde dónde envíes y qué productos tengas, te puede tocar",
    services: [
      { label: "IVA intracomunitario", href: "/servicios/iva-internacional/" },
      { label: "OSS e IOSS", href: "/servicios/oss-ioss/" },
      { label: "ROI y VIES", href: "/servicios/intrastat-roi-vies/" },
      { label: "representación fiscal", href: "/servicios/representacion-fiscal/" },
      { label: "registro de envases (EPR)", href: "/servicios/epr-registro-envases/" },
      { label: "GPSR", href: "/servicios/gpsr-seguridad-productos/" },
    ],
    note: "Los nombres de las plataformas son marcas de sus titulares. No somos socios ni representantes de ninguna: asesoramos a las empresas que venden en ellas.",
  },
  en: {
    label: "Tax specialists for sellers on the main ecommerce platforms",
    subtitle: "We advise online sellers on VAT, tax registrations, fiscal representation and regulatory compliance in Europe.",
    servicesLead: "Depending on where you sell, where you ship from and what you sell, you may need",
    services: [
      { label: "a Spanish VAT registration", href: "/en/vat-registration-spain/" },
      { label: "a fiscal representative", href: "/en/fiscal-representative-spain/" },
      { label: "packaging EPR registration", href: "/en/packaging-registration-spain/" },
      { label: "GPSR compliance", href: "/en/gpsr-compliance-spain/" },
    ],
    note: "Platform names are trademarks of their owners. We are not partners or agents of any of them: we advise the businesses that sell on them.",
  },
} as const;

/**
 * Cifras clave de la normativa (D-101). Solo datos legales con fuente pública, nada sobre ECC: el umbral de 10.000 €
 * (art. 73 LIVA y art. 59 quater de la Directiva 2006/112/CE), el límite de 150 € del IOSS, el alta sin umbral con
 * existencias en otro país y el representante fiscal de las empresas de fuera de la UE (art. 164.Uno.7.º LIVA;
 * la AEAT indica que la excepción solo alcanza hoy a Noruega).
 */
export const keyFacts = {
  es: {
    eyebrow: "IVA en Europa",
    title: "Cuatro cifras que deciden dónde pagas el IVA",
    intro: "Antes de abrir un país nuevo o activar un almacén fuera de España conviene tener claras estas reglas. Las aplicamos en cada presupuesto.",
    items: [
      {
        k: "10.000 €",
        v: "Es el umbral anual de ventas a consumidores de otros países de la UE. Si lo superas, cobras el IVA del país del comprador y lo declaras en la ventanilla única (OSS).",
        link: { label: "Ventanilla única OSS e IOSS", href: "/servicios/oss-ioss/" },
      },
      {
        k: "150 €",
        v: "Es el valor máximo de los envíos importados que pueden ir por el IOSS. Por encima, el IVA se paga en la aduana.",
        link: { label: "Qué es la ventanilla única", href: "/blog/que-es-la-ventanilla-unica-oss/" },
      },
      {
        k: "Desde la 1.ª venta",
        v: "Con stock en un almacén de otro país, por ejemplo en Amazon FBA, necesitas el alta de IVA allí antes de vender. Aquí no hay umbral.",
        link: { label: "IVA con Amazon FBA", href: "/marketplaces/amazon-fba/" },
      },
      {
        k: "Fuera de la UE",
        v: "Una empresa de fuera de la UE con obligaciones de IVA en España necesita, en general, un representante fiscal. Hoy la excepción solo alcanza a Noruega.",
        link: { label: "Representación fiscal en España", href: "/servicios/representacion-fiscal/" },
      },
    ],
  },
  en: {
    eyebrow: "VAT in Europe",
    title: "Four figures that decide where you pay VAT",
    intro: "Before opening a new country or a warehouse outside your home market, get these rules clear. We apply them in every quote.",
    items: [
      {
        k: "€10,000",
        v: "The yearly threshold for sales to consumers in other EU countries. Above it you charge the buyer's country VAT and report it through the One-Stop Shop (OSS).",
        link: { label: "VAT registration in Spain", href: "/en/vat-registration-spain/" },
      },
      {
        k: "€150",
        v: "The maximum value of imported consignments that can go through IOSS. Above it, VAT is paid at customs.",
        link: undefined,
      },
      {
        k: "From the 1st sale",
        v: "With stock in a warehouse in another country, Amazon FBA for example, you need a VAT registration there before you sell. There is no threshold.",
        link: { label: "Selling on Amazon Spain", href: "/en/selling-on-amazon-spain/" },
      },
      {
        k: "Outside the EU",
        v: "A non-EU company with VAT obligations in Spain generally needs a fiscal representative. Today the only exception is Norway.",
        link: { label: "Fiscal representative in Spain", href: "/en/fiscal-representative-spain/" },
      },
    ],
  },
} as const;
