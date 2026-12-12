import { pending } from "@/content/pages/review";
import { pageSchema, type ContentPage } from "@/content/schema";
import { vatFormatTable } from "@/content/vat-formats";

/**
 * English blog, wave B (D-102, DinoRANK content gap of 12/12/2026): informational searches around the Spanish VAT number
 * ("spanish vat number", "vat number spain", "spain vat id", "vat number spain example"), where hellotax.com ranks with a blog
 * post. This article answers format and checking questions and sends the transactional intent to /en/vat-registration-spain/,
 * which keeps "Spanish VAT registration". Getting the NIF stays with /en/blog/spanish-nif-foreign-company/.
 *
 * Same rules as wave A: facts only from the official sources listed, pending review, no ECC processing times.
 */

const review = (jurisdiction: string, notes: string): ContentPage["review"] => ({
  ...pending(jurisdiction, notes),
  author: "ECC editorial team (technical draft)",
  updatedAt: "2026-12-12",
});

const src = {
  directive: { label: "Council Directive 2006/112/EC on the common system of VAT, art. 215 (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02006L0112-20250101" },
  vatAct: { label: "Spanish VAT Act, Law 37/1992, consolidated text (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740" },
  aeatNifLegalEntities: {
    label: "Spanish Tax Agency, composition of the NIF of legal persons and entities (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/informacion-sobre-numero-identificacion-fiscal/composicion-nif/personas-juridicas-entidades.html",
  },
  aeatRoi: {
    label: "Spanish Tax Agency, form 036 guide: register of intra-EU operators, ROI (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
  },
  vies: { label: "European Commission, VIES VAT number validation", url: "https://ec.europa.eu/taxation_customs/vies/" },
} as const;

const raw = [
  {
    kind: "articulo",
    provider: "directo",
    slug: "spanish-vat-number-format",
    navLabel: "Spanish VAT number: format and examples",
    metaTitle: "Spanish VAT number format, examples and how to check one",
    metaDescription:
      "What a Spanish VAT number looks like (ES plus the NIF), examples for local and foreign companies, the format in each EU country and how to check it in VIES.",
    eyebrow: "Spain · VAT number",
    h1: "The Spanish VAT number: format, examples and how to check it",
    intro:
      "A Spanish VAT number is the company's tax ID, the NIF, with ES in front. A Spanish limited company has a VAT number like ESB12345678. A foreign company registered in Spain gets an NIF that starts with N, so its number looks like ESN1234567A. The number only works for intra-EU trade once the Spanish Tax Agency (AEAT) has put the company in the register of intra-EU operators, the ROI, and you can see that in VIES.",
    highlights: [
      "Format: ES followed by 9 characters, which are the Spanish NIF",
      "The first letter of a company NIF shows the type of entity: B for a limited company, N for a foreign entity",
      "The number is valid for intra-EU trade only after inclusion in the ROI",
      "Check any EU VAT number for free in VIES, and keep the result with its date",
    ],
    sections: [
      {
        h2: "What the number looks like",
        body: [
          "Every EU VAT number starts with a two-letter country code. The VAT Directive uses the ISO code, except for Greece, which uses EL (art. 215). For Spain the prefix is ES, and the nine characters after it are the Spanish tax ID of the business.",
          "For companies the NIF has a letter, seven digits and a control character. The AEAT publishes what each first letter means. A is used for public limited companies (sociedad anónima) and B for private limited companies (sociedad de responsabilidad limitada), which is the usual form for a Spanish online shop. Foreign entities get an NIF that starts with N, and the permanent establishment in Spain of a non-resident entity gets one that starts with W.",
        ],
        table: {
          caption: "Examples of Spanish VAT numbers (made up, with the right format)",
          head: ["Who", "NIF starts with", "Example VAT number"],
          rows: [
            ["Spanish private limited company (S.L.)", "B", "ESB12345678"],
            ["Spanish public limited company (S.A.)", "A", "ESA12345678"],
            ["Foreign company registered in Spain", "N", "ESN1234567A"],
            ["Permanent establishment of a non-resident entity", "W", "ESW1234567A"],
          ],
        },
      },
      {
        h2: "An NIF is not yet a VAT number you can quote",
        body: [
          "A company can have a Spanish NIF and still fail a VIES check. The AEAT links the VIES listing to the register of intra-EU operators (ROI). Until the company is in it, EU customers and suppliers will see the number as not valid and will charge VAT as if you had no number.",
          "The entry is requested with form 036 (box 582, with the expected date of the first operation in box 584). The AEAT can refuse it, and if the request is not resolved within three months it may be treated as refused. A foreign company first needs the NIF itself; our guide on getting a Spanish NIF covers the documents.",
        ],
        cta: { text: "Need the NIF first? The steps, the documents and the apostille rules.", label: "Read: Spanish NIF for a foreign company", href: "/en/blog/spanish-nif-foreign-company/" },
      },
      {
        h2: "How to check a Spanish or EU VAT number",
        body: [
          "VIES is the European Commission's system that tells you whether a VAT number is active for intra-EU trade. It is free and needs no account. Choose the country, type the number without the prefix and save the answer with the date. That record is what supports an invoice without VAT to a business customer in another EU country.",
          "VIES only says valid or not valid on the day of the check. It does not tell you whether the company is in good standing, and some countries do not show the name or address.",
        ],
        cta: { text: "Check a number from here, using the same VIES service.", label: "Open the VIES VAT number checker", href: "/en/tools/vies-vat-number-checker/" },
      },
      {
        h2: "VAT number format in every EU country",
        body: [
          "If a number does not fit its country's format, a character is usually missing or extra. The format alone does not prove the number is active: only VIES does.",
        ],
        table: vatFormatTable("en"),
      },
      {
        h2: "When a foreign seller needs a Spanish VAT number",
        body: [
          "Selling to Spanish consumers from another EU country does not always mean a Spanish VAT number: distance sales declared through the Union OSS are reported in one Member State. Stock in a Spanish warehouse, including an Amazon fulfilment centre, imports in your own name or local sales outside the OSS change that, and then you register in Spain.",
          "A company established outside the EU that registers for Spanish VAT must also appoint a representative with a tax domicile in Spain (VAT Act, art. 164.Uno.7.º). The AEAT says the exception currently covers only Norway.",
        ],
        cta: { text: "Stock in Spain or selling on Amazon.es? We register you and file the returns.", label: "See Spanish VAT registration", href: "/en/vat-registration-spain/" },
      },
    ],
    faqs: [
      { q: "How many characters does a Spanish VAT number have?", a: "Eleven: the prefix ES and the nine characters of the Spanish NIF." },
      { q: "Is the Spanish VAT number the same as the NIF?", a: "It is the NIF with ES in front. It is valid for intra-EU trade only after the AEAT includes the company in the ROI." },
      { q: "Why does VIES say my Spanish VAT number is not valid?", a: "Usually because the company is not, or no longer, in the ROI. A typing error or the wrong country selected also gives that result." },
      { q: "What is the VAT number of a foreign company registered in Spain?", a: "ES followed by its Spanish NIF, which for a foreign entity starts with the letter N." },
    ],
    sources: [src.directive, src.aeatNifLegalEntities, src.aeatRoi, src.vies, src.vatAct],
    related: ["/en/vat-registration-spain/", "/en/blog/spanish-nif-foreign-company/", "/en/fiscal-representative-spain/", "/en/blog/oss-vs-spanish-vat-registration/"],
    tools: ["comprobar-nif-iva-vies", "evaluador-representante-fiscal"],
    quote: { services: ["vat"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the AEAT letter table (A, B, N, W) against the current composition page; (2) the made-up examples follow the shapes in src/lib/vies/format.ts, which come from the Commission list, and are tested; (3) the three-month ROI rule as in the NIF article; (4) that no country in the table has changed its format.",
    ),
    article: {
      publishedAt: "2026-12-12",
      category: "fiscalidad",
      readingMinutes: 5,
      excerpt: "ES plus the NIF: what the number looks like for Spanish and foreign companies, the format in each EU country and how to check it in VIES.",
      topics: ["/en/vat-registration-spain/", "/en/fiscal-representative-spain/"],
    },
  },
];

export const waveB: ContentPage[] = raw.map((p) => pageSchema.parse(p));
