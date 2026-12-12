import type { BlogLang } from "@/content/blog";
import type { ContentPage } from "@/content/schema";

/**
 * Textos de interfaz del blog (D-098), uno por idioma. Lo que escribe quien redacta cada artículo (títulos, párrafos, tablas) no
 * está aquí: viene de los datos de la página. El inglés es natural, no una traducción literal (D-066).
 */
export type BlogCopy = {
  htmlLang: string;
  dateLocale: string;
  home: string;
  homeHref: string;
  breadcrumb: string;
  blog: string;
  index: {
    eyebrow: string;
    h1: string;
    lede: string;
    metaTitle: string;
    metaDescription: string;
    filterLabel: string;
    all: string;
    /** Estado del filtro; `many` lleva el marcador `{n}`. */
    status: { one: string; many: string };
    empty: string;
    showAll: string;
    gridLabel: string;
    featured: string;
    /** Enlace al índice del otro idioma. `leadLang` y `labelLang` marcan el idioma de cada trozo cuando no es el de la página. */
    otherLanguage: { lead: string; leadLang?: string; label: string; labelLang: string; href: string } | null;
    ctaTitle: string;
    ctaText: string;
  };
  series: { eyebrow: string; title: string; intro: (n: number) => string };
  card: { readMinutes: (n: number) => string; reviewed: string; team: string; read: string };
  article: {
    published: string;
    updated: string;
    readMinutes: (n: number) => string;
    toc: string;
    takeaways: string;
    faq: string;
    sources: string;
    sourcesUpdated: string;
    opensNewTab: string;
    /** Seguir leyendo: otros artículos. */
    related: string;
    /** Fila de páginas relacionadas (servicios, países, marketplaces, guías) que declara el artículo (D-057). */
    relatedPages: string;
    sectionLink: (h2: string) => string;
    otherLanguage: string;
    otherLanguageLang: string;
    tableScroll: string;
    share: string;
    copyLink: string;
    copied: string;
    linkedin: string;
    email: string;
    emailSubject: string;
    contactTitle: string;
    contactText: string;
    /** Título de la nota de quién presta el servicio (docs/LEGAL-MATRIX.md). */
    providerTitle: string;
    providerNote: Record<ContentPage["provider"], string>;
    /** Enlace a la web del despacho (Praetoria Abogados) bajo «Quién presta el servicio». */
    firmLink: string;
    firmLogoAlt: string;
    quote: string;
    quoteHref: string;
    toolsTitle: string;
    callout: Record<"note" | "deadline" | "rule", string>;
    stickyCta: string;
    aboutLabel: string;
    aboutHref: string;
    cta: { title: string; text: string; cta: string; orCall: string };
  };
  review: {
    title: string;
    approved: string;
    pending: string;
    approvedLine: (reviewer: string, date: string) => string;
    pendingText: string;
    writtenBy: (author: string) => string;
    twinApproved: (reviewer: string, date: string) => string;
    updatedOn: (date: string) => string;
    nextReview: (date: string) => string;
  };
};

const es: BlogCopy = {
  htmlLang: "es",
  dateLocale: "es-ES",
  home: "Inicio",
  homeHref: "/",
  breadcrumb: "Migas de pan",
  blog: "Blog",
  index: {
    eyebrow: "Blog",
    h1: "Fiscalidad y normativa para vender online",
    lede: "Casos que vemos en el despacho, explicados con la norma concreta y la fecha en que lo revisamos.",
    metaTitle: "Blog de fiscalidad y normativa para ecommerce | ECC",
    metaDescription: "Artículos sobre IVA, OSS, DAC7, envases y obligaciones legales para tiendas online y vendedores de Amazon, con fuentes oficiales y fecha de revisión.",
    filterLabel: "Filtrar por tema",
    all: "Todos",
    status: { one: "Mostrando 1 artículo", many: "Mostrando {n} artículos" },
    empty: "Todavía no hay artículos de este tema.",
    showAll: "Ver todos",
    gridLabel: "Artículos",
    featured: "Destacado",
    otherLanguage: { lead: "¿Prefieres leerlo en inglés?", label: "English blog", labelLang: "en", href: "/en/blog/" },
    ctaTitle: "¿Tu caso no encaja en ningún artículo?",
    ctaText: "Cuéntanoslo y te decimos qué obligaciones tienes y cuánto cuesta ponerte al día.",
  },
  series: {
    eyebrow: "Guía para vendedores de Amazon",
    title: "Vender en Amazon, de la primera venta a Europa",
    intro: (n) => `${n} guías prácticas: empezar, suspensiones, fichas, cuentas y marcas, envíos, tarifas, stock y requisitos para vender en Francia, Alemania, Italia y Reino Unido.`,
  },
  card: { readMinutes: (n) => `${n} min de lectura`, reviewed: "Revisado por un abogado", team: "Equipo editorial de ECC", read: "Leer artículo" },
  article: {
    published: "Publicado el",
    updated: "Actualizado el",
    readMinutes: (n) => `${n} min de lectura`,
    toc: "En este artículo",
    takeaways: "Lo esencial",
    faq: "Preguntas frecuentes",
    sources: "Fuentes oficiales",
    sourcesUpdated: "Fuentes comprobadas el",
    opensNewTab: "(se abre en una pestaña nueva)",
    related: "Sigue leyendo",
    relatedPages: "Te puede interesar",
    sectionLink: (h2) => `Enlace a la sección «${h2}»`,
    otherLanguage: "Read in English",
    otherLanguageLang: "en",
    tableScroll: "Tabla: desplázala en horizontal si no cabe",
    share: "Compartir",
    copyLink: "Copiar enlace",
    copied: "Enlace copiado",
    linkedin: "LinkedIn",
    email: "Correo",
    emailSubject: "Un artículo que te puede interesar",
    contactTitle: "¿Necesitas ayuda con esto?",
    contactText: "Cuéntanos tu caso y te enviamos un presupuesto cerrado, sin compromiso y sin registro.",
    providerTitle: "Quién presta el servicio",
    providerNote: {
      directo: "Lo presta directamente el equipo de Praetoria Abogados.",
      colaborador: "Lo coordinamos desde España con profesionales locales del país cuando su normativa lo exige. Te indicamos quién interviene antes de empezar.",
      mixto: "La parte española la presta Praetoria Abogados; los trámites en otros países, con profesionales locales que te identificamos en el presupuesto.",
    },
    firmLink: "Conoce el despacho",
    firmLogoAlt: "Logotipo de Praetoria Abogados",
    quote: "Pedir presupuesto",
    quoteHref: "/presupuesto/",
    toolsTitle: "Compruébalo gratis",
    callout: { note: "Nota", deadline: "Plazo", rule: "Norma oficial" },
    stickyCta: "Pedir presupuesto",
    aboutLabel: "Quiénes somos",
    aboutHref: "/quienes-somos/",
    cta: { title: "Cuéntanos tu caso y te enviamos un presupuesto cerrado", text: "Sin compromiso y sin registro. Contestamos en horario laboral; si es urgente, llámanos.", cta: "Pedir presupuesto", orCall: "o llama al" },
  },
  review: {
    title: "Revisión jurídica",
    approved: "Revisado por un abogado",
    pending: "Borrador pendiente de revisión jurídica",
    approvedLine: (r, d) => `${r}, el ${d}.`,
    pendingText: "Un abogado todavía no lo ha revisado. Es información general y no sustituye al asesoramiento sobre tu caso.",
    writtenBy: (a) => `${a}.`,
    twinApproved: (r, d) => `El original en español lo revisó ${r} el ${d}; esta adaptación al inglés espera su propia revisión.`,
    updatedOn: (d) => `Última actualización: ${d}.`,
    nextReview: (d) => `Próxima revisión: ${d}.`,
  },
};

const en: BlogCopy = {
  htmlLang: "en",
  dateLocale: "en-GB",
  home: "Home",
  homeHref: "/en/",
  breadcrumb: "Breadcrumb",
  blog: "Blog",
  index: {
    eyebrow: "Guides",
    h1: "Selling online in Spain and the EU: compliance guides",
    lede: "VAT, EPR, product safety and marketplace rules for international sellers. Each guide cites its official sources and shows when it was last updated and whether a lawyer has reviewed it.",
    metaTitle: "Spain and EU e-commerce compliance guides | ECC",
    metaDescription: "Guides for international sellers on Spanish VAT, OSS and IOSS, EPR packaging, GPSR and marketplace rules, with official sources and a clear review status.",
    filterLabel: "Filter by topic",
    all: "All",
    status: { one: "Showing 1 guide", many: "Showing {n} guides" },
    empty: "No articles in this topic yet.",
    showAll: "Show all",
    gridLabel: "Guides",
    featured: "Featured",
    otherLanguage: { lead: "¿Prefieres leerlo en español?", leadLang: "es", label: "Blog en español", labelLang: "es", href: "/blog/" },
    ctaTitle: "Does your case not fit any guide?",
    ctaText: "Tell us what you sell and where. We tell you what you need and what it costs.",
  },
  series: {
    eyebrow: "Guide for Amazon sellers",
    title: "Selling on Amazon in Europe, from the first sale to every marketplace",
    intro: (n) => `${n} practical guides: getting started, VAT, packaging and product rules, inventory and the requirements of each European marketplace.`,
  },
  card: { readMinutes: (n) => `${n} min read`, reviewed: "Reviewed by a lawyer", team: "ECC editorial team", read: "Read guide" },
  article: {
    published: "Published",
    updated: "Updated",
    readMinutes: (n) => `${n} min read`,
    toc: "In this article",
    takeaways: "Key takeaways",
    faq: "Frequently asked questions",
    sources: "Official sources",
    sourcesUpdated: "Sources checked on",
    opensNewTab: "(opens in a new tab)",
    related: "Keep reading",
    relatedPages: "You may also need",
    sectionLink: (h2) => `Link to the section “${h2}”`,
    otherLanguage: "Leer en español",
    otherLanguageLang: "es",
    tableScroll: "Table: scroll sideways if it does not fit",
    share: "Share",
    copyLink: "Copy link",
    copied: "Link copied",
    linkedin: "LinkedIn",
    email: "Email",
    emailSubject: "A guide you may find useful",
    contactTitle: "Need help with this?",
    contactText: "Tell us your case and we send you a fixed quote. No obligation and no sign-up.",
    providerTitle: "Who provides the service",
    providerNote: {
      directo: "Provided directly by the Praetoria Abogados team.",
      colaborador: "We coordinate it from Spain with local professionals in the country when its rules require it. We tell you who is involved before we start.",
      mixto: "The Spanish part is provided by Praetoria Abogados; procedures in other countries are handled with local professionals whom we name in the quote.",
    },
    firmLink: "Visit the law firm",
    firmLogoAlt: "Praetoria Abogados logo",
    quote: "Request a quote",
    quoteHref: "/en/quote/",
    toolsTitle: "Check it for free",
    callout: { note: "Note", deadline: "Deadline", rule: "Official rule" },
    stickyCta: "Request a quote",
    aboutLabel: "About us",
    aboutHref: "/en/about/",
    cta: { title: "Tell us your case and we will send you a fixed quote", text: "No obligation and no sign-up. We reply during office hours; if it is urgent, call us.", cta: "Request a quote", orCall: "or call" },
  },
  review: {
    title: "Legal review",
    approved: "Reviewed by a lawyer",
    pending: "Draft pending legal review",
    approvedLine: (r, d) => `${r}, on ${d}.`,
    pendingText: "A lawyer has not reviewed this guide yet. It is general information, not legal advice on your case.",
    writtenBy: (a) => `${a}.`,
    twinApproved: (r, d) => `The Spanish original was reviewed by ${r} on ${d}; this English adaptation is awaiting its own review.`,
    updatedOn: (d) => `Last updated: ${d}.`,
    nextReview: (d) => `Next review: ${d}.`,
  },
};

export const blogCopy: Record<BlogLang, BlogCopy> = { es, en };

/** "8 de diciembre de 2026" / "8 December 2026", sin depender de la zona horaria del visitante. */
export function formatBlogDate(iso: string, lang: BlogLang): string {
  return new Intl.DateTimeFormat(blogCopy[lang].dateLocale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
}
