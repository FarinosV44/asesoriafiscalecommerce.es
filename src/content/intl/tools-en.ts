/**
 * Herramientas gratuitas en inglés (U2, issue #69) para empresas que venden en España desde fuera. Cada entrada apunta a su
 * herramienta española (`esSlug`): el tipo de evaluación y los pasos se leen de ella (src/content/tools.ts) y las reglas son las
 * mismas. Aquí solo vive el contenido de la página. Ni DAC7 ni la calculadora genérica de IVA se ofrecen en inglés.
 * Revisión jurídica y lingüística pendiente (docs/LEGAL-REVIEW.md); no se muestra al visitante (D-005, D-039).
 */
import { z } from "zod";
import { getTool, type Tool } from "@/content/tools";
import { SRC, pendingIntl } from "./types";
import { intentPathEn } from "./tool-links";

const source = z.object({ label: z.string(), url: z.url() });

export const toolEnSchema = z.object({
  /** Slug de la herramienta española equivalente (hreflang es). */
  esSlug: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  /** Palabra clave principal (docs/SEO-SEGMENTATION.md). */
  keyword: z.string(),
  metaTitle: z.string().min(20).max(70),
  metaDescription: z.string().min(70).max(170),
  h1: z.string(),
  intro: z.string(),
  minutes: z.number().int().min(1),
  /** Necesidad del formulario inglés a la que lleva el resultado. */
  need: z.enum(["epr-rep", "packaging", "vat", "fiscal-rep", "gpsr", "lawyer", "amazon"]),
  /** El resultado incluye además la tabla de trámites por país (evaluador integral + calculadora de expansión). */
  withPlan: z.boolean().default(false),
  /** Qué mide y qué no, antes de usarla. */
  scope: z.string(),
  /** Enlace editorial a una página relacionada, que se muestra bajo la introducción. */
  link: z.object({ text: z.string(), label: z.string(), href: z.string() }).optional(),
  faqs: z.array(z.object({ q: z.string(), a: z.string() })).min(3),
  sources: z.array(source).min(2),
  review: z.object({
    status: z.enum(["pending", "approved"]),
    legal: z.enum(["pending", "approved"]),
    linguistic: z.enum(["pending", "approved"]),
    capacity: z.enum(["pending", "confirmed"]),
    reviewer: z.string().optional(),
    updatedAt: z.string(),
    sourcesCheckedAt: z.string(),
    notes: z.string().optional(),
  }),
});
export type ToolEn = z.infer<typeof toolEnSchema>;

const NOTE = "Machine-assisted English version of the Spanish tool; same rules. Pending legal and linguistic review.";

const spanishScope =
  "The rules are those of EU law as applied in Spain, so the result is most useful if you sell to, or hold stock in, Spain. Other countries are flagged for review rather than analysed.";

const raw: z.input<typeof toolEnSchema>[] = [
  {
    esSlug: "evaluador-epr-envases",
    slug: "epr-packaging-checker-spain",
    name: "EPR and packaging registration checker",
    keyword: "epr packaging registration spain",
    metaTitle: "EPR and packaging registration checker for Spain and the EU",
    metaDescription: "Free checker: which packaging, WEEE, battery and textile EPR registrations you may need in Spain, Germany, France and other EU countries. No sign-up.",
    h1: "Which packaging and EPR registrations do you need to sell online in the EU?",
    intro:
      "Tell us where you sell and what you sell. You get the packaging, electrical equipment, battery and textile registrations that may apply in each country, from the Spanish Producer Register to Germany's LUCID and France's IDU.",
    minutes: 2,
    need: "packaging",
    scope: spanishScope,
    faqs: [
      { q: "Is there one EU-wide packaging register?", a: "No. Each Member State has its own register and its own collective schemes. The EU packaging regulation harmonises the rules, but registration stays national." },
      { q: "Do shipping boxes count as packaging?", a: "Yes. Transport packaging that reaches the end consumer falls under packaging EPR." },
      {
        q: "Do I need an authorised representative in Spain?",
        a: "The result flags a possible authorised representative where the EU packaging regulation (Regulation (EU) 2025/40) may require one from sellers not established in the country. Dates and scope need to be confirmed country by country.",
      },
    ],
    sources: [
      { label: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)", url: SRC.ppwr },
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Producer Register, packaging section (MITECO, in Spanish)", url: SRC.miteco },
      { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-oss-ioss",
    slug: "oss-ioss-checker",
    name: "OSS and IOSS checker",
    keyword: "oss ioss vat registration",
    metaTitle: "OSS and IOSS checker: VAT for EU distance sales",
    metaDescription: "Check in two minutes whether you pass the €10,000 EU distance-sales threshold, whether OSS or IOSS fits, and when you still need a local VAT number.",
    h1: "Do you need to register for the OSS or the IOSS?",
    intro:
      "Find out whether your sales to consumers in other EU countries pass the threshold, which sales the One-Stop Shop does not cover and whether the IOSS suits your imports. It also flags when you may need a Spanish VAT number or a fiscal representative.",
    minutes: 2,
    need: "vat",
    scope: spanishScope,
    faqs: [
      {
        q: "Which sales count towards the €10,000 threshold?",
        a: "Intra-EU distance sales of goods to consumers, plus telecommunications, broadcasting and electronic services to consumers in other Member States.",
      },
      {
        q: "Do I need a Spanish VAT registration number to sell to consumers in Spain?",
        a: "Not always. Distance sales from another EU country can go through the One-Stop Shop. Stock held in Spain, local sales or imports cleared in Spain usually mean registering with the Spanish Tax Agency, and businesses outside the EU normally also need a fiscal representative.",
      },
      {
        q: "Do sales from Amazon's warehouse in my country count?",
        a: "If the customer is in another EU country and the goods leave from your country, they are distance sales. If the warehouse is in the customer's country, it is a local sale.",
      },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "European Commission, VAT One-Stop Shop", url: SRC.oss },
      { label: "Spanish Tax Agency, special one-stop-shop schemes (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html" },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-representante-fiscal",
    slug: "fiscal-representative-checker",
    name: "Fiscal representative checker",
    keyword: "do i need a fiscal representative in spain",
    metaTitle: "Do you need a fiscal representative in Spain? Free checker",
    metaDescription: "Check whether your company needs a fiscal representative to register for VAT in Spain or another EU country, depending on where it is established.",
    h1: "Do you need a fiscal representative to register for VAT?",
    intro:
      "It depends on where your company is established and in which countries you register. Tick both and you get the general rule and the exceptions to check.",
    link: { text: "For what the role involves and how it works, see", label: "fiscal representation in Spain", href: "/en/fiscal-representative-spain/" },
    minutes: 1,
    need: "fiscal-rep",
    scope: spanishScope,
    faqs: [
      {
        q: "Does a company from another EU country need a fiscal representative in Spain?",
        a: "As a rule, no. It registers directly, although in practice a local adviser who files the returns is often useful.",
      },
      {
        q: "Does a Chinese company selling on Amazon.es need one?",
        a: "Yes. Businesses established outside the EU, and in a country without a mutual assistance agreement, have to appoint a fiscal representative in Spain.",
      },
      {
        q: "What does a fiscal representative actually do?",
        a: "It deals with the Spanish Tax Agency on your behalf, receives notifications and files the returns. Your company remains the taxpayer. Because the representative can be held liable in specific cases, the role is only taken on after a review of your operations.",
      },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "Spanish VAT Act, Law 37/1992 (BOE, in Spanish)", url: SRC.liva },
      { label: "Spanish Tax Agency, non-residents (in English)", url: SRC.aeatNonResident },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-gpsr",
    slug: "gpsr-checker",
    name: "GPSR checker",
    keyword: "gpsr responsible person",
    metaTitle: "GPSR checker: EU responsible person and product safety",
    metaDescription: "Check what Regulation (EU) 2023/988 (GPSR) requires from your products and listings: EU responsible person, mandatory information and sector rules.",
    h1: "Do your products meet the EU General Product Safety Regulation (GPSR)?",
    intro:
      "Three questions about where you sell, what you sell and who makes it. We tell you what must appear on your listings, whether you need an EU responsible person and whether your products have specific rules.",
    minutes: 2,
    need: "gpsr",
    scope: spanishScope,
    faqs: [
      { q: "Since when does the GPSR apply?", a: "Since 13 December 2024." },
      { q: "Who is the GPSR responsible person?", a: "If the manufacturer is outside the EU, the product needs an economic operator established in the Union whose details appear on the product or its packaging." },
      { q: "Does it cover second-hand products?", a: "Yes, with nuances, except for antiques and products sold expressly to be repaired." },
    ],
    sources: [
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
      { label: "Regulation (EU) 2019/1020 on market surveillance (EUR-Lex)", url: SRC.surveillance },
      { label: "Safety Gate, the EU rapid alert system", url: SRC.safetyGate },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-amazon-fba",
    slug: "amazon-fba-spain-checker",
    name: "Amazon FBA compliance checker",
    keyword: "amazon fba vat spain",
    metaTitle: "Amazon FBA Spain checker: VAT, EPR and GPSR by programme",
    metaDescription: "Check which VAT, packaging and product-safety obligations you have depending on whether you use local FBA, the European Fulfilment Network or Pan-European FBA.",
    h1: "What do you owe as an Amazon FBA seller in Spain and the EU?",
    intro:
      "Your Amazon fulfilment programme decides where your stock sits, and that decides where you pay VAT. Tell us how you work with Amazon and what you sell, and you get the map of obligations.",
    minutes: 3,
    need: "amazon",
    scope: spanishScope,
    faqs: [
      {
        q: "What is the difference between EFN and Pan-European FBA?",
        a: "With the European Fulfilment Network your stock stays in one country and Amazon ships from there to other marketplaces. With Pan-European FBA, Amazon spreads your stock across warehouses in several countries, which means registering in each of them.",
      },
      {
        q: "Do I need a Spanish VAT number if my FBA stock is in Spain?",
        a: "Usually yes. When goods are stored in Spain and sold from there, the sale takes place in Spain and the seller registers there. The OSS only covers distance sales, not sales from a local warehouse.",
      },
      {
        q: "Does Amazon register me for VAT in other countries?",
        a: "It offers third-party services to do it, but the obligation and the responsibility remain yours.",
      },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "Amazon Seller Central, VAT obligations in Europe", url: SRC.amazonEs },
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
      { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-etiquetado-marcado-ce",
    slug: "ce-marking-labelling-checker",
    name: "CE marking and labelling checker",
    keyword: "ce marking labelling requirements eu",
    metaTitle: "Does your product need CE marking? EU labelling checker",
    metaDescription: "Check which CE marking and labelling rules apply to your product, depending on what it is and whether you manufacture, import or resell it. Official sources.",
    h1: "What CE marking and labelling does your product need to be sold in the EU?",
    intro:
      "Choose what your product is and what your role is. You see the directives and regulations that apply, whether it carries CE marking and what falls to you as manufacturer, importer or distributor.",
    minutes: 2,
    need: "gpsr",
    scope: spanishScope,
    faqs: [
      { q: "Can anyone affix CE marking?", a: "The manufacturer affixes it after assessing conformity. Affixing the marking without having done so is an infringement." },
      { q: "Do textiles carry CE marking?", a: "No. They carry a fibre composition label. They still have to be safe and comply with the GPSR like any other product." },
      { q: "Does the label need to be in Spanish?", a: "To sell in Spain, mandatory information, instructions and warnings must be at least in Spanish (Royal Decree 1468/1988)." },
    ],
    sources: [
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
      { label: "Regulation (EU) 2019/1020 on market surveillance (EUR-Lex)", url: SRC.surveillance },
      { label: "Royal Decree 1468/1988 on labelling of industrial products (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1988-29001" },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "evaluador-obligaciones-ecommerce",
    slug: "european-market-entry-assessment",
    name: "European market entry assessment",
    keyword: "european ecommerce compliance",
    metaTitle: "European market entry assessment: e-commerce obligations",
    metaDescription: "Seven questions give you a map of the VAT, EPR, product-safety and legal obligations of selling online in Spain and the EU, with the filings needed per country.",
    h1: "What does it take to sell online in Spain and the rest of Europe?",
    intro:
      "Seven questions about where you are, where you sell and what you sell. You get a map of tax, environmental, product and legal obligations by level of certainty, plus the registrations and returns each country adds.",
    minutes: 4,
    need: "vat",
    withPlan: true,
    scope: spanishScope,
    faqs: [
      { q: "Is the result a legal report?", a: "No. It is automatic guidance based on general rules. It helps you know what to ask and what to review; the final analysis is done by a professional with your data." },
      { q: "Are my answers stored?", a: "No. The answers stay in your browser and nothing is sent to us. If you later request a quote, the form asks again for the details we need." },
      { q: "Why are there no prices?", a: "Each country and volume changes the cost. Tell us how you sell through the quote form and we reply with a written quote for your case." },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
      { label: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)", url: SRC.ppwr },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "calendario-fiscal-ecommerce",
    slug: "eu-vat-compliance-calendar",
    name: "EU cross-border VAT calendar: OSS, IOSS, Form 349 and Intrastat",
    keyword: "oss deadlines calendar",
    metaTitle: "EU e-commerce calendar: OSS, IOSS, Form 349 and Intrastat dates",
    metaDescription: "Deadlines for Form 369 (OSS and IOSS), Form 349 and Intrastat, based on how you sell across the EU. Add them to Google Calendar, Outlook or iPhone.",
    h1: "Compliance calendar for cross-border e-commerce: OSS, IOSS, Form 349 and Intrastat",
    intro:
      "Tick the cross-border obligations that apply to you and you get every deadline of the year with its form. If your company is outside Spain and has a Spanish VAT number, you can add Forms 303 and 390. Download it to your calendar in one click.",
    minutes: 1,
    need: "vat",
    scope:
      "The OSS and IOSS deadlines come from EU rules. The calendar is built for businesses filing in Spain, so the weekend and holiday rule it applies is the Spanish one, with national holidays only. If you file in another Member State, check its local rules.",
    faqs: [
      {
        q: "Do the OSS and IOSS deadlines move if they fall on a weekend?",
        a: "No. The OSS and IOSS return (Form 369) is due on the last day of the period even if it falls on a weekend or a holiday. Spanish deadlines such as Form 349 or Intrastat move to the next business day.",
      },
      {
        q: "Why are Spanish domestic deadlines not shown?",
        a: "Because they depend on your activity in Spain, not on selling to other countries. This calendar covers what selling across borders adds. If your company is outside Spain and has a Spanish VAT number, tick that option to see Forms 303 and 390.",
      },
      { q: "Does it include regional holidays?", a: "No. It moves Spanish deadlines that end on a Saturday, a Sunday or a national holiday. If the day is a holiday where you are, the deadline may end a day later." },
      { q: "Does the file update if something changes?", a: "No. The file is a copy. If your situation changes or a new year starts, generate it again." },
    ],
    sources: [
      { label: "European Commission, VAT One-Stop Shop", url: SRC.oss },
      { label: "Spanish Tax Agency, taxpayer calendar (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/calendario-contribuyente.html" },
      { label: "Spanish Tax Agency, special one-stop-shop schemes (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html" },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "hoja-ruta-vender-europa",
    slug: "eu-ecommerce-launch-roadmap",
    name: "Launch roadmap for selling online across the EU",
    keyword: "sell online europe from spain launch roadmap",
    metaTitle: "Launch roadmap: selling online across the EU",
    metaDescription: "Ordered steps to sell online across the EU: VAT, OSS, ROI, packaging (LUCID) and GPSR, with forms, deadlines and third-party costs where confirmed. Free.",
    h1: "Launch roadmap for selling online across the EU",
    intro:
      "Tell us where your company is established, what you sell, how and to which countries. You get the steps in order, with the reason, the official form or register, the deadline, the third-party cost where it has been checked, and what changes if you add Amazon later.",
    minutes: 3,
    need: "vat",
    scope:
      "The forms and deadlines are the Spanish ones, so the result is most useful if your company is established in Spain or you sell from stock held in Spain. For another EU State the substance is the same but each State sets its own forms and dates.",
    faqs: [
      { q: "Does it work if my company is outside Spain?", a: "Yes. Choose 'Outside the EU' or 'Another EU country' and tick Spain as a destination or as the place where your stock is. The concrete forms are the Spanish ones; for another State the substance is the same, but that State sets its own forms and dates." },
      { q: "What does it not cover?", a: "It does not cover incorporating the company, bookkeeping, registering a company director on the Spanish self-employed scheme or corporate income tax. Cosmetics and food need a specialist and are not covered either." },
      { q: "Are my answers stored?", a: "No. Everything is calculated in your browser. If you request a quote from the result, the form receives your answers so you do not have to repeat them." },
      { q: "Are the deadlines and rules final?", a: "They are indicative. Some rules are not yet published or adopted, and each step marks them as such. Confirm every deadline with the relevant authority before acting." },
    ],
    sources: [
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
      { label: "Spanish Tax Agency, special one-stop-shop schemes (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html" },
      { label: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)", url: SRC.ppwr },
      { label: "Zentrale Stelle Verpackungsregister (LUCID)", url: "https://www.verpackungsregister.org/" },
      { label: "Royal Decree 1055/2022 on packaging (BOE, in Spanish)", url: SRC.rd1055 },
      { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: SRC.gpsr },
    ],
    review: pendingIntl(NOTE),
  },
  {
    esSlug: "comprobar-nif-iva-vies",
    slug: "vies-vat-number-checker",
    name: "EU VAT number (VIES) checker",
    keyword: "vies vat number checker",
    metaTitle: "EU VAT number (VIES) checker: is the number active?",
    metaDescription: "Free check of whether an EU VAT number is active in the European Commission's VIES, and what to look at in Spain's ROI if a Spanish tax ID comes back not valid.",
    h1: "Check an EU VAT number in VIES",
    intro:
      "Choose the country, enter the VAT number and we look it up in VIES, the European Commission's official system. You see whether it is active and, where the country releases them, the name and address. Useful before you invoice a business in another country without VAT, or to find out whether your own company is listed yet.",
    minutes: 1,
    need: "vat",
    scope:
      "VIES only says whether a number is active when you ask. The ROI explanation below is about Spanish numbers; for another country the number is registered under that country's own rules.",
    faqs: [
      {
        q: "What does “not valid” mean in VIES?",
        a: "That VIES does not hold the number as active at that moment. It may be mistyped, the company may not be registered for intra-EU VAT, or the registration may still be in process. VIES does not say which.",
      },
      {
        q: "Why does my Spanish tax ID come back not valid if my company is registered?",
        a: "To appear in VIES a company has to be in Spain's register of intra-Community operators (ROI): a tax ID or a VAT registration is not enough. The Spanish Tax Agency has up to three months to decide on the registration, and if it does not answer the request may be treated as refused.",
      },
      {
        q: "What does “service unavailable” mean?",
        a: "That VIES or the country queried could not answer. It does not mean the number is invalid. Try again later: countries release their data on their own schedules and have their own outages.",
      },
      {
        q: "Do you store the numbers I check?",
        a: "No. The number goes only to the European Commission's VIES through our server, and we neither store nor log it. If you sign in to the private area you can save your own numbers to be monitored.",
      },
    ],
    sources: [
      { label: "European Commission, VAT number validation (VIES)", url: "https://ec.europa.eu/taxation_customs/vies/" },
      { label: "Spanish Tax Agency, form 036 guide: register of intra-Community operators (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html" },
      { label: "Council Directive 2006/112/EC on VAT (EUR-Lex)", url: SRC.vatDirective },
    ],
    review: pendingIntl(NOTE),
  },
];

export const toolsEn: ToolEn[] = raw.map((t) => toolEnSchema.parse(t));

/** Idiomas que tienen herramientas gratuitas propias (hoy solo el inglés). El resto da 404 en /xx/tools/. */
export const toolLocales = ["en"] as const;

export const toolEnPath = (t: Pick<ToolEn, "slug">) => `/en/tools/${t.slug}/`;
export const TOOLS_EN_HUB = "/en/tools/";
export const getToolEn = (slug: string) => toolsEn.find((t) => t.slug === slug);
export const toolEnForEsSlug = (esSlug: string) => toolsEn.find((t) => t.esSlug === esSlug);
export const quotePathEn = (t: Pick<ToolEn, "need">) => intentPathEn[t.need];

/** La herramienta española de la que sale el tipo de evaluación y los pasos. Lanza si falta: una prueba lo impide. */
export function esToolOf(t: Pick<ToolEn, "esSlug">): Tool {
  const es = getTool(t.esSlug);
  if (!es) throw new Error(`Falta la herramienta española ${t.esSlug}`);
  return es;
}

export const hubEn = {
  metaTitle: "Free EU e-commerce compliance tools for foreign sellers",
  metaDescription: "Free tools for selling in Spain and the EU: EPR, OSS and IOSS, fiscal representative, GPSR, Amazon FBA, CE marking, launch roadmap, VIES check and calendar.",
  eyebrow: "Free and no sign-up",
  h1: "Free tools to find out what you need to sell in Spain and the EU",
  intro:
    "Answer a few questions and get an indicative map of your obligations, split into identified, possible and needs-review. Nothing you tick leaves your browser, and we do not ask for your email to show you the result.",
  disclaimer: "The results are automatic guidance from general rules. They are not legal or tax advice and do not replace a review of your case.",
  cta: { title: "Does your case not fit a tool?", text: "Tell us how you sell in Spain and we reply with the steps you need and a written quote. No account, no obligation." },
};
