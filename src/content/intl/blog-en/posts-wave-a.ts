import { pending } from "@/content/pages/review";
import { pageSchema, type ContentPage } from "@/content/schema";

/**
 * English blog, wave A (docs/SEO-SEGMENTATION.md, section 12): eight English-first articles for foreign sellers (non-EU and EU
 * companies) who sell in Spain and the rest of Europe. They have no Spanish twin, so there is no hreflang pair.
 *
 * Rules followed here:
 * - Facts come only from official sources read for this wave (AEAT, BOE, EUR-Lex, European Commission). Each one is listed in the
 *   sources of the article. What could not be verified is left out or sent to "check with us".
 * - Every review is the pending helper (no reviewer, no approval). Entries are in docs/LEGAL-REVIEW.md.
 * - No processing times or durations of ECC work. Deadlines are legal ones, taken from the norm and sourced.
 * - Internal links (related, section cta.href) are English routes. The tools field keeps the Spanish tool slug, which is how the
 *   English view resolves its English twin (src/content/intl/en-view.ts, enTools).
 * - D-091: no article targets "fiscal representative spain" or "how to sell on amazon spain"; they link to the owner pages.
 */

const review = (jurisdiction: string, notes: string): ContentPage["review"] => ({
  ...pending(jurisdiction, notes),
  author: "ECC editorial team (technical draft)",
  updatedAt: "2026-12-08",
});

const PUBLISHED = "2026-12-08";

const src = {
  vatAct: { label: "Spanish VAT Act, Law 37/1992, consolidated text (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740" },
  directive: { label: "Council Directive 2006/112/EC on the common system of VAT, consolidated text (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:02006L0112-20250101" },
  aeatIdentification: {
    label: "Spanish Tax Agency, identification of non-established businesses (VAT, in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/identificacion-empresarios-no-establecidos.html",
  },
  aeatForeignEntityDocs: {
    label: "Spanish Tax Agency, documents for the NIF of foreign entities (form 036 guide, in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/documentacion-solicitud-nif-personas-juridicas-entidades/entidades-extranjeras-sucursales-establecimientos-permanentes-espana.html",
  },
  aeatNifLegalEntities: {
    label: "Spanish Tax Agency, composition of the NIF of legal persons and entities (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/anexos/anexo-01-solicitud-nif-documentacion-aportar/informacion-sobre-numero-identificacion-fiscal/composicion-nif/personas-juridicas-entidades.html",
  },
  aeatRoi: {
    label: "Spanish Tax Agency, form 036 guide: register of intra-EU operators, ROI (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/guia-practica-cumplimentacion-modelo-censal-036/capitulo-06-impuesto-sobre-valor-anadido/registros/registro-operadores-intracomunitarios.html",
  },
  aeatIntraAcquisitions: {
    label: "Spanish Tax Agency, intra-EU operations and operator look-up for non-established businesses (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/no-residentes/iva-empresarios-profesionales-no-establecidos/operaciones-intracomunitarias-consulta-operadores.html",
  },
  aeatEori: {
    label: "Spanish Tax Agency, EORI: who must obtain the number and where (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/censos-nif-domicilio-fiscal/quien-debe-estar-censado/registro-identificacion-operadores-economicos/solicitantes-eori.html",
  },
  aeatUnionRegime: {
    label: "Spanish Tax Agency, VAT manual 2026: Union OSS regime (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-06-regimenes-especiales-iva/reg-espec-ventas-distancia-entreg-servic/regimen-union.html",
  },
  aeat369: {
    label: "Spanish Tax Agency, OSS returns, form 369 (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/presentacion-autoliquidaciones-periodicas-modelo-369.html",
  },
  aeat349: {
    label: "Spanish Tax Agency, VAT manual 2026: form 349 (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349.html",
  },
  aeat349Deadline: {
    label: "Spanish Tax Agency, form 349: filing periods and deadlines (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/plazo-presentacion.html",
  },
  aeatIntrastat: {
    label: "Spanish Tax Agency, Intrastat: who must file and the threshold (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/intrastat-obligaciones-estadisticas/obligacion-presentar-declaracion-plazos-presentacion.html",
  },
  aeatIntrastatDeadline: {
    label: "Spanish Tax Agency, Intrastat: reference period and deadline (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/intrastat-obligaciones-estadisticas/obligacion-presentar-declaracion-plazos-presentacion/periodo-referencia-plazos.html",
  },
  aeatRates: { label: "Spanish Tax Agency, VAT rates (in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/iva/calculo-iva-repercutido-clientes/tipos-impositivos-iva.html" },
  aeatTerritory: {
    label: "Spanish Tax Agency, VAT manual 2026: territory where the tax applies (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-02-introduccion/territorio-que-se-aplica-impuesto.html",
  },
  aeatCeutaMelilla: { label: "Spanish Tax Agency, Ceuta and Melilla (customs, in Spanish)", url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/islas-canarias-ciudades-ceuta-melilla/ceuta-melilla.html" },
  aeatCanarias: {
    label: "Spanish Tax Agency, Canary Islands: import and introduction declarations, IGIC (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/aduanas/islas-canarias/importacion-introduccion-vehiculo-canarias-expedicion.html",
  },
  aeatImports: {
    label: "Spanish Tax Agency, VAT manual 2026: intra-EU acquisitions and imports (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2026/capitulo-03-entregas-realizadas-empresarios-profesionales/adquisiciones-intracomunitarias-importaciones-bienes/conceptos-generales.html",
  },
  aeatCustoms2026: {
    label: "Spanish Tax Agency, e-commerce changes from 1 July 2026 (in Spanish)",
    url: "https://sede.agenciatributaria.gob.es/Sede/eu_es/aduanas/novedades/2026/abril/30/novedades-comercio-electronico-1-julio.html",
  },
  ecDuty3: {
    label: "European Commission, EUR 3 customs duty on low-value e-commerce consignments",
    url: "https://trade.ec.europa.eu/access-to-markets/es/news/la-ue-aplica-un-derecho-de-aduana-de-3-eur-por-articulo-los-envios-de-comercio-electronico-de-bajo",
  },
  ecIossNews: {
    label: "European Commission, Council agreement on removing the EUR 150 threshold for the IOSS (9 November 2026)",
    url: "https://taxation-customs.ec.europa.eu/news/commission-welcomes-council-agreement-removing-eur150-threshold-vat-import-one-stop-shop-2026-11-09_en",
  },
  ecOss: { label: "European Commission, the One Stop Shop (schemes, eligibility and the EUR 10,000 threshold)", url: "https://vat-one-stop-shop.ec.europa.eu/one-stop-shop_en" },
  ecOssRegister: { label: "European Commission, register for the OSS (Member State of identification, intermediaries)", url: "https://vat-one-stop-shop.ec.europa.eu/one-stop-shop/register-oss_en" },
  yourEurope: { label: "Your Europe, EU VAT One Stop Shop", url: "https://europa.eu/youreurope/business/finance-and-tax/vat/one-stop-shop/index_en.htm" },
  vies: { label: "European Commission, VIES VAT number validation", url: "https://ec.europa.eu/taxation_customs/vies/" },
  gpsr: { label: "Regulation (EU) 2023/988 on general product safety (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32023R0988" },
  consumerAct: { label: "Royal Legislative Decree 1/2007, General Consumer Protection Act, art. 18 (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2007-20555" },
  packagingDecree: { label: "Royal Decree 1055/2022 on packaging and packaging waste (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690" },
  ppwr: { label: "Regulation (EU) 2025/40 on packaging and packaging waste (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32025R0040" },
  weeeDecree: { label: "Royal Decree 110/2015 on waste electrical and electronic equipment (BOE, in Spanish)", url: "https://www.boe.es/buscar/act.php?id=BOE-A-2015-1762" },
  batteries: { label: "Regulation (EU) 2023/1542 on batteries and waste batteries (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32023R1542" },
  miteco: { label: "Producer Register, packaging section (MITECO, in Spanish)", url: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html" },
  bmukn: { label: "German Federal Environment Ministry, suspension of the authorised representative rule (4 December 2026, in German)", url: "https://www.bundesumweltministerium.de/ME12010" },
  marketSurveillance: { label: "Regulation (EU) 2019/1020 on market surveillance and compliance of products (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32019R1020" },
  textiles: { label: "Directive (EU) 2025/1892 on extended producer responsibility for textiles (EUR-Lex)", url: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32025L1892" },
} as const;

type PostInput = Omit<ContentPage, "kind" | "provider" | "quote"> & {
  provider?: ContentPage["provider"];
  quote: { services?: string[]; markets?: string[]; channel?: string };
};

const post = (p: PostInput) => ({ kind: "articulo", provider: "directo", ...p }) as const;

const raw = [
  // N1
  post({
    slug: "spanish-nif-foreign-company",
    navLabel: "Spanish NIF for a foreign company",
    metaTitle: "Spanish NIF for a foreign company: how to get one",
    metaDescription:
      "How a foreign company gets a Spanish NIF: form 036, the N prefix, translated and apostilled documents, form 030 for individuals and the link to VAT and the ROI.",
    eyebrow: "Spain · Tax ID",
    h1: "How a foreign company gets a Spanish NIF (tax ID)",
    intro:
      "The NIF is the tax identification number the Spanish Tax Agency (AEAT) gives to a company. A foreign company usually asks for one because it is about to register for Spanish VAT, and it does so with form 036. This guide explains what the number looks like, which documents the AEAT asks for, when you need a representative in Spain and how the NIF relates to your VAT number and your EORI.",
    highlights: [
      "Foreign entities receive an NIF that starts with the letter N",
      "The request is made with form 036; an individual who has no NIF first files form 030",
      "Documents issued abroad may need a Spanish translation, and must be legalised or apostilled",
      "A non-EU company registering for VAT must appoint a representative with a Spanish tax domicile",
    ],
    sections: [
      {
        h2: "What a Spanish NIF is and when a foreign company needs one",
        body: [
          "The NIF (número de identificación fiscal) is the number under which the AEAT identifies a taxpayer. The Spanish VAT Act obliges taxable persons to ask the tax authorities for one and to use it in the cases the rules set out (art. 164). In practice a foreign company asks for an NIF when it is about to carry out operations that are taxable in Spain.",
          "Selling to Spanish consumers from abroad does not always lead to an NIF. A company that declares distance sales through the Union One Stop Shop (OSS) is identified for VAT in one Member State only (Directive 2006/112/EC, art. 369d). Stock in Spain, local sales or imports cleared in your own name change that.",
        ],
        bullets: [
          "Stock held in a Spanish warehouse, including a third-party logistics provider or a marketplace fulfilment centre",
          "Goods imported into Spain with your company as the importer",
          "Local sales in Spain that no special scheme covers",
          "Moving your own stock into Spain from another EU country",
        ],
      },
      {
        h2: "What the number looks like",
        body: [
          "A company NIF has nine characters: one letter, seven digits and a control character. The letter shows the kind of entity. For foreign entities the AEAT states that the NIF starts with the letter N. A permanent establishment of a non-resident entity in Spain gets an NIF that starts with the letter W (AEAT, composition of the NIF). The AEAT also notes that when a non-resident entity operates in Spain through permanent establishments with clearly separate activities and separate management, each establishment must request an NIF different from the one assigned to the non-resident entity.",
          "Your Spanish VAT number is the NIF with the prefix ES. The AEAT ties the VIES listing to the assignment of that VAT number through the register of intra-EU operators (ROI), so a plain NIF is not yet a number you can quote to EU customers or suppliers.",
        ],
        table: {
          caption: "NIF, VAT number and EORI: three different numbers",
          head: ["Number", "What it is", "Who issues it", "Note"],
          rows: [
            ["NIF", "Spanish tax ID of the company", "AEAT, on request with form 036", "For a foreign entity: the letter N, seven digits and a control character"],
            ["VAT number (NIF-IVA)", "The number used in intra-EU VAT operations", "AEAT, when you are included in the ROI", "ES followed by the NIF; it appears in VIES"],
            ["EORI", "Number for customs declarations", "Customs authority of the Member State where a non-EU operator first lodges a declaration", "Request it before the first declaration"],
          ],
        },
      },
      {
        h2: "Step by step: from corporate documents to NIF",
        callout: { tone: "note", title: "Check the AEAT list first", text: "The AEAT lists the exact documents by type of entity. Confirm the list for your structure and whether each foreign document needs an apostille before you start." },
        body: [
          "These steps follow what the AEAT publishes. Your case may add others, for example a representative or an entry in the intra-EU register.",
        ],
        table: {
          caption: "Getting a Spanish NIF for a foreign company",
          head: ["Step", "What you do", "Source"],
          rows: [
            ["1. Confirm the trigger", "Check that you will carry out operations taxable in Spain or otherwise have a Spanish tax obligation.", "Spanish VAT Act, art. 164"],
            [
              "2. Prepare the corporate documents",
              "Gather the documents that prove the company exists and who can sign. The AEAT lists the exact documents by type of entity, so confirm the list for your structure before you start. Documents not in an official language of Spain may have to be translated into Spanish (or another official language of Spain), and a legalised or apostilled copy is required.",
              "AEAT, form 036 guide, foreign entities",
            ],
            [
              "3. Legalise or apostille",
              "A legalised copy is required: by Hague Apostille or by diplomatic legalisation. Where the country of origin is not in the Hague Convention, diplomatic or consular agents of that country certify the signature, the capacity of the signatory and the seal. Whether a document from another EU country needs an apostille is checked document by document.",
              "AEAT, form 036 guide, foreign entities",
            ],
            ["4. Give the signatory an NIF if needed", "If the individual acting for the entity has no Spanish NIF, request one first with form 030.", "AEAT, identification of non-established businesses"],
            [
              "5. Appoint a representative where required",
              "A non-EU company must appoint a representative with a Spanish tax domicile for VAT. An EU business with VAT-liable operations in mainland Spain and the Balearic Islands does not need one.",
              "Spanish VAT Act, art. 164.Uno.7; AEAT",
            ],
            ["6. File form 036", "Complete and file the census declaration electronically through the AEAT online service.", "AEAT, identification of non-established businesses"],
            [
              "7. Ask for the ROI entry if you trade intra-EU",
              "Tick box 582 and enter the expected date of your first operation in box 584. The AEAT may deny the number, and the request may be treated as denied if it is not resolved within three months.",
              "AEAT, form 036 guide, ROI",
            ],
            ["8. Check VIES", "Once the number is assigned, the operator appears in VIES. Look it up there and save the result with the date.", "AEAT; European Commission, VIES"],
          ],
        },
        cta: { text: "Not sure which of these steps your company needs? Tell us where your stock is and where you sell.", label: "Get an instant quote", href: "/en/quote/instant/" },
      },
      {
        h2: "Who has to appoint a representative in Spain",
        callout: { tone: "rule", title: "VAT representative", text: "A taxable person not established in the Community must appoint a representative for Spanish VAT, unless established in the Canary Islands, Ceuta or Melilla or in a State with mutual-assistance instruments. The AEAT says that currently means only Norway (VAT Act, art. 164.Uno.7)." },
        body: [
          "For VAT, the Spanish VAT Act requires a taxable person who is not established in the Community to appoint a representative, unless the person is established in the Canary Islands, Ceuta or Melilla, or in a State with mutual-assistance instruments similar to those of the Community. The AEAT says that exception currently covers only Norway. EU-established businesses with VAT-liable operations in mainland Spain and the Balearic Islands do not need a representative.",
        ],
      },
      {
        h2: "Example: a US company with stock in a Spanish warehouse",
        body: [
          "This is an illustration, not a real client. A US company sells garden tools through its own website. It stores stock with a logistics provider in Spain and ships from there to consumers in Spain. The goods are in Spain when dispatch begins, so under the VAT Directive (art. 32) these sales take place in Spain and carry Spanish VAT.",
          "Because the company is established outside the EU, it needs a representative with a Spanish tax domicile (VAT Act, art. 164). The file then needs translated and apostilled corporate documents, form 030 for the individual who signs if that person has no NIF, and form 036 for the company. If the company later moves stock to a warehouse in another EU country, that transfer counts as an intra-EU operation (Directive, arts. 17 and 21) and the company also needs the ROI entry.",
        ],
        cta: { text: "Stock in Spain and a company outside the EU? We set out the registrations you need.", label: "See Spanish VAT registration", href: "/en/vat-registration-spain/" },
      },
    ],
    provider: "mixto",
    faqs: [
      { q: "Is a Spanish NIF the same as a Spanish VAT number?", a: "No. The NIF is the tax ID. The VAT number used in intra-EU operations is the NIF with the prefix ES, and the AEAT assigns it through the ROI." },
      {
        q: "Do we need an NIF to sell to Spanish consumers from another EU country?",
        a: "Not for distance sales you declare through the OSS: under the Union scheme you are identified for VAT in one Member State only (Directive, art. 369d). Stock in Spain, local sales or imports in your own name change that, and so does anything outside the scheme.",
      },
      { q: "Does the person who signs for the company need a Spanish NIF?", a: "If the individual acting as the representative of the entity has no Spanish NIF, the AEAT says they must first request one with form 030." },
      { q: "In which language do the documents have to be?", a: "Documents may have to be translated into Spanish (or another official language of Spain), and they must be legalised or apostilled. The AEAT can require the translation when the document is written in a language that is not official in Spain, and an official translation can be made by a sworn translator or through consular or diplomatic representations." },
      { q: "Can ECC apply for the NIF for us?", a: "We prepare and file the application. The quote sets out what we do and what you provide. Representation mandates are accepted case by case, after we have checked the scope of the engagement." },
    ],
    sources: [src.aeatIdentification, src.aeatForeignEntityDocs, src.aeatNifLegalEntities, src.aeatRoi, src.aeatIntraAcquisitions, src.vatAct, src.directive, src.vies],
    related: ["/en/vat-registration-spain/", "/en/fiscal-representative-spain/", "/en/countries/spain/", "/en/blog/oss-vs-spanish-vat-registration/"],
    tools: ["evaluador-representante-fiscal", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["vat"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) whether documents from another EU country need an apostille (Regulation (EU) 2016/1191 and company-register documents); (2) the three-month rule for the ROI against the consolidated Royal Decree 1065/2007; (3) the AEAT list of documents by type of entity before it is shown as complete. Rules that oblige a non-resident entity to appoint a representative in Spain for other taxes are not covered here.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "fiscalidad",
      readingMinutes: 7,
      excerpt: "What the AEAT asks of a foreign company: form 036, the N prefix, apostilled documents, and how the NIF connects to your VAT number and EORI.",
      topics: ["/en/vat-registration-spain/","/en/fiscal-representative-spain/"],
    },
  }),

  // N2
  post({
    slug: "amazon-pan-eu-spanish-vat",
    navLabel: "Amazon Pan-EU and Spanish VAT",
    metaTitle: "Amazon Pan-EU and Spanish VAT: what stock in Spain triggers",
    metaDescription:
      "Where VAT is due when Amazon holds your stock in Spain or moves it between EU countries: place of supply, stock transfers, deemed supplier rules and the OSS.",
    eyebrow: "Amazon · VAT",
    h1: "Amazon Pan-EU and Spanish VAT: what changes when your stock is in Spain",
    intro:
      "If Amazon holds your stock in Spain, the orders it ships from there are generally located in Spain, and Spanish VAT follows. If your stock also moves to other countries, each of them can become a place where you must register. This guide explains the EU rules behind that and lists the questions to answer before you switch on a multi-country fulfilment programme. It covers VAT only. Packaging EPR and product-safety duties are separate.",
    highlights: [
      "The place of supply is where the goods are when dispatch begins",
      "Moving your own stock to another EU country is treated as a supply and an acquisition",
      "A marketplace is deemed the supplier of some sales made by non-EU sellers",
      "The OSS covers distance sales, not sales inside the country where the stock sits",
    ],
    sections: [
      {
        h2: "The rule behind everything: where the goods are",
        body: [
          "Under the VAT Directive, when goods are dispatched or transported to the customer, the place of supply is where the goods are located when dispatch begins (art. 32). The main exception is the intra-EU distance sale to a consumer: its place of supply is where dispatch ends (art. 33), which moves the VAT to the country of the customer.",
          "For a seller with stock in Spain this gives four common situations. The table is a simplification. The 10,000 euro threshold of art. 59c applies only to sellers established in a single Member State, for goods dispatched from that Member State, so it may not be available to you.",
        ],
        table: {
          caption: "Four common situations for stock held in or outside Spain",
          head: ["Situation", "Where the sale is taxed", "What you usually need"],
          rows: [
            ["Stock in Spain, customer in Spain", "Spain", "Spanish VAT registration and returns. A company established outside the EU also needs a representative with a Spanish tax domicile."],
            [
              "Stock in Spain, consumer in another EU country",
              "The country of the consumer, as an intra-EU distance sale",
              "Spanish registration for the stock, and the OSS if you want to declare the destination VAT in one return",
            ],
            [
              "Your own stock moved from Spain to a warehouse in another EU country",
              "Treated as a supply in Spain and an acquisition in the destination country",
              "A VAT number in the destination country and the matching reporting in Spain",
            ],
            [
              "Stock in another EU country, consumer in Spain",
              "Spain, as an intra-EU distance sale",
              "OSS registration in your Member State of identification, or a Spanish registration if you do not use the OSS",
            ],
          ],
        },
      },
      {
        h2: "Moving your own stock between countries",
        body: [
          "The Directive treats the transfer by a taxable person of goods from his business assets to another Member State as a supply of goods for consideration (art. 17). It treats the use of goods that the same person dispatched from another Member State as an intra-Community acquisition (art. 21). The practical result is that you need a VAT number in the destination country even if no customer there has bought anything yet.",
          "On the Spanish side, the AEAT lists transfers of goods dispatched from Spanish VAT territory under consignment-stock arrangements among the operations reported on form 349. In Spain a transfer of your own goods to another Member State is treated as a supply (VAT Act, art. 9.3) that is exempt as an intra-EU supply (art. 25.Tres), subject to the exclusions in art. 9.3, and is normally reported on form 349. We confirm the reporting in the other country.",
        ],
        bullets: [
          "In which countries can your inventory sit at any time?",
          "Do you hold a VAT number in each of them before stock arrives?",
          "Who files the transfer reporting in each country, and with which form?",
          "Which packaging EPR and product-safety rules apply in each country?",
        ],
      },
      {
        h2: "When the marketplace is treated as the seller",
        callout: { tone: "rule", title: "Deemed supplier, art. 14a(2)", text: "A marketplace that facilitates a supply of goods within the Community by a seller not established in the Community to a non-taxable person is deemed to have received and supplied the goods itself. A seller established in an EU country remains the supplier." },
        body: [
          "The Directive has a deemed-supplier rule (art. 14a). Where a marketplace facilitates the supply of goods within the Community by a seller who is not established in the Community to a non-taxable person, the marketplace is deemed to have received and supplied the goods itself (art. 14a(2)). The own supply of the seller to the marketplace is exempt (art. 136a). A second rule covers imported consignments of up to 150 euros (art. 14a(1)).",
          "Two points to keep in mind. First, art. 14a(2) concerns sellers established outside the EU. A seller established in Spain or any other Member State remains the supplier of its own sales on the marketplace. Second, the rule decides who reports the consumer sale. It does not by itself remove other obligations, such as stock transfers or sales you make outside the marketplace.",
        ],
      },
      {
        h2: "Where the OSS fits",
        body: [
          "The Union OSS lets you declare destination VAT on intra-EU distance sales in one quarterly return filed in one country. It also covers domestic supplies made through a marketplace under art. 14a(2), as art. 369b of the Directive provides. It does not cover a sale you make directly to a customer in the country where your stock sits. That sale is a local one.",
          "For a company without an establishment in the EU, the Member State of identification is the one where dispatch of the goods begins. If that is Spain, the AEAT says your operator number is the NIF that Spain has already assigned, you tell the AEAT you are starting under the scheme with form 035 and you file form 369 each quarter, even in a quarter without operations.",
        ],
        cta: { text: "Want to know whether the OSS is enough for your stock locations?", label: "Read: OSS vs Spanish VAT registration", href: "/en/blog/oss-vs-spanish-vat-registration/" },
      },
      {
        h2: "Checklist before you activate a multi-country programme",
        body: ["Answer these in order. If you cannot answer one, stop there before stock moves."],
        bullets: [
          "List every country where inventory can be held, now and under the settings of the programme.",
          "Check that you hold a VAT number in each country, or that the OSS covers what you sell from it.",
          "Decide who files the returns and the reporting in each country, and how the reports of the marketplace will be matched to them.",
          "Map packaging EPR and product-safety duties for each country (see the related guides).",
          "Keep the VAT reports of the marketplace and your own stock movement records for the same periods.",
        ],
        cta: { text: "Check your Amazon FBA exposure with the free tool.", label: "Open the Amazon FBA checker", href: "/en/tools/amazon-fba-spain-checker/" },
      },
      {
        h2: "Example: a UK company that also holds stock in Spain and Germany",
        body: [
          "This is an illustration, not a real client. A UK company sells kitchenware on a marketplace. It sends a pallet to Spain and later a second pallet ends up in Germany. For the Spanish stock, orders shipped to Spanish consumers are Spanish sales. Orders shipped from Spain to French consumers are intra-EU distance sales taxed in France. The German stock raises the same questions for Germany.",
          "As a non-EU seller selling through a marketplace to consumers within the EU, it may fall under the deemed-supplier rule for those sales, so the marketplace would report them. The transfer from Spain to Germany, and anything the company sells outside the marketplace, still need their own registrations. Which of these apply is a case-by-case check.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Do I need a VAT number in every country where Amazon stores my stock?",
        a: "Generally yes where sales take place from that stock (Directive, art. 32) and where your own goods are transferred into the country (arts. 17 and 21). Whether a registration is needed in a given country, and how, depends on its national rules, so we confirm it country by country.",
      },
      { q: "Does the OSS replace local VAT registrations?", a: "No. The Union scheme covers intra-EU distance sales, certain domestic supplies by marketplaces and cross-border services to consumers. It does not cover sales from stock to customers in the same country." },
      {
        q: "Is Amazon responsible for the VAT on my sales?",
        a: "Only in the cases the Directive sets out in art. 14a: a seller established outside the EU supplying consumers within the EU through the marketplace, and imported consignments of up to 150 euros. A seller established in an EU country remains the supplier.",
      },
      { q: "Where can I read about Amazon Pan-European FBA as a service?", a: "On our Amazon Pan-European FBA page, which covers registrations, packaging and product rules for a multi-country set-up." },
    ],
    sources: [src.directive, src.aeatUnionRegime, src.aeat349, src.aeat369, src.aeatIdentification, src.ecOss, src.vatAct],
    related: ["/en/marketplaces/amazon-pan-european-fba/", "/en/marketplaces/amazon-fba/", "/en/vat-registration-spain/", "/en/blog/oss-vs-spanish-vat-registration/", "/en/blog/spanish-warehouse-3pl-vat-intrastat-epr/"],
    tools: ["evaluador-amazon-fba", "evaluador-oss-ioss"],
    quote: { services: ["vat", "tax"], channel: "amazon_paneu" },
    review: review(
      "Spain / EU",
      "Confirm: (1) the reading of arts. 9.3 and 25.Tres of the VAT Act for own-goods transfers, and how they are reported in Spain and in the other country; (2) the effect of art. 14a(2) on the registration obligations of the seller; (3) the national rules in each country mentioned. Programme features of any marketplace are deliberately not described.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "marketplaces",
      readingMinutes: 6,
      excerpt: "Where VAT falls due when a marketplace holds your stock in Spain or moves it between EU countries, and what the OSS can and cannot cover.",
      topics: ["/en/selling-on-amazon-spain/","/en/marketplaces/amazon-pan-european-fba/","/en/vat-registration-spain/"],
      series: "amazon",
    },
  }),

  // N3
  post({
    slug: "oss-vs-spanish-vat-registration",
    navLabel: "OSS vs Spanish VAT registration",
    metaTitle: "OSS vs Spanish VAT registration: which one you need",
    metaDescription:
      "What the EU One Stop Shop covers, what it does not, and when a foreign company with stock in Spain still has to register for Spanish VAT. With a decision table.",
    eyebrow: "VAT · OSS",
    h1: "OSS or Spanish VAT registration? What each one covers",
    intro:
      "The One Stop Shop (OSS) and a Spanish VAT registration answer different questions. The OSS lets you declare destination VAT on certain consumer sales in one return. A Spanish registration is the way you deal with VAT on sales that take place in Spain, for example from stock held there. Many foreign sellers need both. This guide shows how to tell which, with a table and three examples.",
    highlights: [
      "The Union OSS covers intra-EU distance sales to consumers, not local sales from local stock",
      "You register for the OSS in one Member State and file one quarterly return",
      "The 10,000 euro threshold is only for sellers established in a single Member State, for goods dispatched from it",
      "Stock in Spain, a local sale or an import in your own name needs a Spanish registration",
    ],
    sections: [
      {
        h2: "What the OSS covers",
        body: [
          "The OSS has three schemes. For goods sold from an EU country, the one that matters is the Union scheme. According to the Directive (art. 369b), it covers intra-EU distance sales of goods, domestic supplies made through a marketplace under art. 14a(2), and services supplied to consumers in other Member States. The European Commission adds that a business not established in the EU can use the Union scheme for certain supplies of goods.",
          "An intra-EU distance sale is a supply of goods dispatched by or on behalf of the supplier from one Member State to a customer in another, where the customer is a consumer or another person whose acquisitions are not taxable (art. 14(4)). The sale is taxed where dispatch ends (art. 33), at the rate of that country.",
        ],
      },
      {
        h2: "What the OSS does not cover",
        body: [
          "The OSS does not deal with a sale made from stock in one country to a customer in that same country, or with imports from outside the EU, which have their own scheme (the IOSS). It also does not replace your own transfers of stock between countries.",
          "The result is that a company with a warehouse in Spain can use the OSS for the orders it ships from Spain to consumers in France or Italy, and still needs a Spanish VAT registration for the orders it ships to consumers in Spain.",
        ],
      },
      {
        h2: "Registering and filing: how the OSS works in practice",
        callout: { tone: "deadline", title: "Quarterly OSS return", text: "The Union scheme return is submitted electronically by the end of the month following the end of each quarter (Directive, art. 369f), including for a quarter without supplies. In Spain it is form 369." },
        body: [
          "A taxable person using the Union scheme is identified for VAT in one Member State only, the Member State of identification (Directive, art. 369d). The return is quarterly, submitted electronically by the end of the month after the quarter (art. 369f), and it is due whether or not there were supplies in the period.",
          "If the company is not established in the EU and has no fixed establishment there, the Member State of identification is the one where dispatch of the goods begins. If the goods leave from more than one Member State, the company chooses one and is bound by that choice for the year and the two following years (art. 369a). The Commission also explains that a non-EU business is first given a VAT number by that Member State, then registers for the scheme.",
          "Where Spain is the Member State of identification, the AEAT says you announce the start, a change or the end of your operations under the scheme with form 035, you file form 369 each quarter and you keep records of the covered operations for ten years.",
        ],
      },
      {
        h2: "The 10,000 euro threshold",
        callout: { tone: "rule", title: "Only for single-State sellers", text: "The 10,000 euro threshold (Directive, art. 59c) is available only to a supplier established in one Member State, for goods dispatched from that Member State. A company established outside the EU does not meet that condition." },
        body: [
          "The Directive lets a supplier keep taxing intra-EU distance sales in its home country until the total of its cross-border sales passes 10,000 euros. The condition is that the supplier is established, or has its permanent address or usual residence, in only one Member State, that the goods are dispatched from that Member State, and that the total does not exceed 10,000 euros (excluding VAT) in the current or the preceding calendar year (art. 59c). Once the threshold is exceeded, the general destination rule applies.",
          "A company established outside the EU does not meet the condition of being established in a single Member State, so for such a company the destination rule applies from the first sale. This follows the wording of the Directive. We confirm it with you for your structure.",
        ],
      },
      {
        h2: "Decision table: OSS, Spanish registration or both",
        body: ["Use this as a first pass. Your own structure and the products you sell can change the answer."],
        table: {
          caption: "OSS and Spanish VAT registration compared",
          head: ["Question", "Union OSS", "Spanish VAT registration"],
          rows: [
            ["What sales does it cover?", "Intra-EU distance sales to consumers, domestic supplies by marketplaces under art. 14a(2), and consumer services", "Sales that take place in Spain, for example from stock held in Spain, and operations such as imports in your own name"],
            ["Where do you register?", "One Member State of identification, which for a non-EU company is where dispatch begins", "With the Spanish Tax Agency"],
            ["What do you file?", "One quarterly OSS return (in Spain, form 369), even for a quarter without operations", "Periodic Spanish VAT returns for the sales located in Spain"],
            ["Is there a threshold?", "10,000 euros, only for a seller established in a single Member State, for goods dispatched from it", "No sales threshold for the sales that take place in Spain"],
            ["Typical trigger", "You ship from one EU country to consumers in other EU countries", "Stock in Spain, local sales, imports, or moving your own stock into Spain"],
          ],
        },
        cta: { text: "Run the free OSS and IOSS checker with your countries and stock locations.", label: "Open the OSS and IOSS checker", href: "/en/tools/oss-ioss-checker/" },
      },
      {
        h2: "Three examples",
        body: [
          "These are illustrations, not real clients.",
          "A Dutch company (EU) holds stock only in the Netherlands and sells to Spanish consumers. It sends goods from the Netherlands to Spain, which is an intra-EU distance sale. It can declare the Spanish VAT through the OSS in the Netherlands, once it is above the 10,000 euro threshold or has opted for destination taxation.",
          "A Canadian company (non-EU) uses a logistics provider in Spain. Orders to Spanish consumers are local sales from Spanish stock, so it needs a Spanish registration. Orders shipped from Spain to French consumers are intra-EU distance sales, which the Union OSS can cover with Spain as the Member State of identification.",
          "A German company (EU) holds stock in Germany and in Spain. Sales from Spain to Spanish consumers need a Spanish registration. Sales from Germany or Spain to consumers in other EU countries can go through the OSS.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Can I use the OSS and skip the Spanish registration if my stock is in Spain?",
        a: "Not for sales to customers in Spain made from that stock. The OSS covers cross-border distance sales and certain marketplace supplies. A sale from Spanish stock to a Spanish customer is local and needs a Spanish registration.",
      },
      { q: "Is the 10,000 euro threshold per country?", a: "No. Under art. 59c of the Directive it is a single threshold for the total value of your cross-border supplies, and it applies only if you are established in one Member State and the goods are dispatched from that Member State." },
      { q: "How often is the OSS return filed?", a: "Quarterly for the Union scheme, by the end of the month after the quarter. The page of the AEAT on form 369 says the return is also due when there were no operations in the period." },
      {
        q: "Does a non-EU company that only uses the OSS also need a representative?",
        a: "We confirm that case by case. The wording of the Spanish VAT Act and the guidance of the AEAT do not read the same way on this point, so we do not give a general answer here.",
      },
    ],
    sources: [src.directive, src.ecOss, src.ecOssRegister, src.aeatUnionRegime, src.aeat369, src.yourEurope, src.vatAct],
    related: ["/en/vat-registration-spain/", "/en/fiscal-representative-spain/", "/en/marketplaces/amazon-pan-european-fba/", "/en/blog/amazon-pan-eu-spanish-vat/"],
    tools: ["evaluador-oss-ioss", "calendario-fiscal-ecommerce"],
    quote: { services: ["oss", "vat"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the reading that the art. 59c threshold is unavailable to a company established outside the EU; (2) whether a non-EU company that only uses the OSS needs a representative in Spain (the Act and the AEAT guide differ); (3) the examples against the rules of each Member State; (4) the ten-year record-keeping period against the Spanish text.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "fiscalidad",
      readingMinutes: 6,
      excerpt: "A decision table and three examples to tell when the One Stop Shop is enough and when stock in Spain still needs a Spanish VAT registration.",
      topics: ["/en/vat-registration-spain/","/en/tools/oss-ioss-checker/"],
      featured: true,
    },
  }),

  // N4
  post({
    slug: "sell-to-spain-from-outside-eu",
    navLabel: "Selling to Spain from outside the EU",
    metaTitle: "Selling to Spain from outside the EU: VAT, customs, IOSS",
    metaDescription:
      "How UK, US and Asian sellers sell to Spain: import VAT, the IOSS and its 150 euro limit, the 3 euro duty, EORI and when stock in Spain changes things.",
    eyebrow: "Non-EU sellers",
    h1: "Selling to Spain from the UK, the US or Asia: VAT, customs and IOSS",
    intro:
      "A seller outside the EU has two ways to sell to Spanish customers. It can ship each order from its own country, or it can import goods in bulk and hold stock in Spain or another EU country. The first is a distance sale of imported goods, where VAT and customs duty arrive with the parcel. The second makes the sale local, which brings a Spanish VAT registration. This guide sets out the rules for both and what is changing in 2026.",
    highlights: [
      "Import VAT is settled at customs; the IOSS covers consignments of up to 150 euros",
      "From 1 July 2026 a 3 euro duty applies per declaration line on those consignments",
      "A non-EU business needs an EU intermediary for the IOSS, with one narrow exception",
      "Stock in Spain makes the sale local and brings a Spanish VAT registration",
    ],
    sections: [
      {
        h2: "Model 1: ship each order from outside the EU",
        body: [
          "Imports of goods into Spain are subject to VAT whatever their purpose and whoever the importer is (Spanish VAT Act, art. 17). The AEAT says import VAT is settled at customs. For a consumer order, the question is who collects it and when.",
          "The EU has a special regime for consignments with an intrinsic value of up to 150 euros. In the Import One Stop Shop (IOSS), the seller charges VAT at checkout and declares and pays it in a monthly IOSS return, so the customer does not pay VAT on delivery. Where the seller uses a marketplace, the Directive treats the marketplace as the supplier for distance sales of imported goods of up to 150 euros (art. 14a(1)).",
        ],
        table: {
          caption: "Distance sales of imported goods: how the VAT works",
          head: ["Consignment", "How VAT is handled", "Who must register"],
          rows: [
            ["Up to 150 euros, seller uses the IOSS", "VAT is charged at checkout and declared in a monthly IOSS return", "A non-EU seller appoints an EU-established intermediary, with one narrow exception"],
            ["Up to 150 euros, marketplace facilitates the sale", "The marketplace is deemed the supplier (Directive, art. 14a(1))", "The marketplace carries the VAT obligations for those sales"],
            ["Up to 150 euros, neither of the above", "A special arrangement or the standard import mechanism applies, and import VAT is collected under the customs rules", "Depends on the Member State and the route chosen; we confirm it"],
            ["Above 150 euros", "Normal import VAT and customs duty at customs", "The importer or its customs representative, with an EORI"],
          ],
        },
      },
      {
        h2: "The IOSS: what you need to know",
        callout: { tone: "note", title: "The 150 euro limit is still in force", text: "On 9 November 2026 the Commission welcomed a Council general approach to remove the limit from 1 July 2028. It is not law yet." },
        body: [
          "A business established outside the EU has to appoint an intermediary established in the EU to use the IOSS. The Commission makes one exception, for a business established in a third country that has a VAT mutual-assistance agreement with the EU and ships only from that country. The Commission gives Norway as its example, and the exception currently covers only Norway. Check with us before you rely on it for any other country. The intermediary registers each represented business and obtains an IOSS number for it.",
          "The 150 euro limit is under review. On 9 November 2026 the Commission reported that Member States had reached a general approach in the Council to remove it. The text still needs formal adoption, the European Parliament is to be consulted again, and the new rules would apply from 1 July 2028 with the EU Customs Data Hub. Until then, the limit stays in force.",
        ],
      },
      {
        h2: "The 3 euro customs duty from 1 July 2026",
        callout: { tone: "deadline", title: "Temporary duty, 1 July 2026 to 1 July 2028", text: "A duty of 3 euros applies per declaration line to consignments of 150 euros or less, whatever the VAT route (Regulation (EU) 2026/382)." },
        body: [
          "Council Regulation (EU) 2026/382 ends the customs-duty exemption for low-value consignments. From 1 July 2026 to 1 July 2028 a temporary duty of 3 euros applies to consignments with an intrinsic value of 150 euros or less, whatever the VAT route (IOSS, special arrangement or standard import VAT). The European Commission defines an article as the goods in a consignment that share the same tariff classification, description and, where relevant, origin, and applies the 3 euros per declaration line.",
          "The AEAT, in a note of 30 April 2026 based on draft implementing texts that were still subject to change before adoption, says the duty is 3 euros per line of the declaration, not per parcel, and that goods sharing tariff classification, description and, where relevant, origin can be grouped on one line. It applies to B2C distance sales shipped from outside the EU customs territory, including purchases by consumers in the Canary Islands. Check the final texts before you plan your declarations.",
        ],
        cta: { text: "Selling from outside the EU and unsure which route fits your parcels?", label: "Get an instant quote", href: "/en/quote/instant/" },
      },
      {
        h2: "EORI: the customs number",
        body: [
          "All economic operators carrying out customs activities in the EU must obtain an EORI number, according to the AEAT. A non-EU operator is registered by the customs authority of the Member State where it first carries out the relevant activity, for example lodging a customs declaration, and it must register before it lodges that declaration. A non-EU operator without a Spanish NIF can apply by submitting the form on the customs portal of the AEAT to the customs office, and there is an online route for operators that have a foreign NIF.",
        ],
      },
      {
        h2: "Model 2: import in bulk and hold stock in Spain",
        body: [
          "If you import goods in your own name and sell from stock held in Spain, the goods are in Spain when dispatch to the customer begins and the sale takes place in Spain (Directive, art. 32). You then register for Spanish VAT and file periodic returns. As a business established outside the EU you must appoint a representative with a Spanish tax domicile (VAT Act, art. 164.Uno.7), unless you are established in the Canary Islands, Ceuta, Melilla or a State with mutual-assistance instruments, which the AEAT says currently means only Norway.",
          "Stock in Spain also brings obligations that have nothing to do with VAT: packaging EPR, product-safety labelling and a responsible person in the EU for products covered by the General Product Safety Regulation. These are covered in the related guides.",
        ],
        bullets: [
          "Obtain an EORI and customs registration before the first import",
          "Register for Spanish VAT, with a representative if you are outside the EU",
          "Map packaging EPR, WEEE and battery duties for what you import",
          "Name an EU responsible person for product safety and put the label data in place",
        ],
      },
      {
        h2: "Example: a UK homeware brand",
        body: [
          "This is an illustration, not a real client. A UK brand sells cushions and throws on its own website. Most orders are below 150 euros and go from the UK to Spain by parcel. The brand looks at the IOSS, which needs an EU intermediary, and it plans for the 3 euro duty per declaration line from 1 July 2026. Later it wants a faster delivery promise and sends a pallet to a logistics provider in Spain. From that moment, sales from that stock are Spanish sales: it registers for Spanish VAT with a representative, and packaging and product-safety duties apply to what it stores there.",
        ],
        cta: { text: "Moving from parcel shipments to stock in Spain? We set out the registrations you need.", label: "See Spanish VAT registration", href: "/en/vat-registration-spain/" },
      },
    ],
    provider: "mixto",
    faqs: [
      {
        q: "Do I need a Spanish company to sell to Spain from outside the EU?",
        a: "The sources we read do not require a Spanish subsidiary for VAT. A non-EU business that registers for Spanish VAT has to appoint a representative with a Spanish tax domicile, except in the cases the VAT Act sets out.",
      },
      { q: "Is the 3 euro duty a fee per parcel?", a: "No. The Commission and the AEAT describe it as applied per declaration line, where an article is goods sharing the same tariff classification, description and origin. It runs from 1 July 2026 to 1 July 2028." },
      { q: "Does the IOSS remove import VAT?", a: "No. The IOSS changes how and when VAT is collected: the customer pays it at checkout and the seller declares it in a monthly return. VAT on the import still applies." },
      { q: "What happens to the 150 euro limit?", a: "On 9 November 2026 the Commission welcomed a Council general approach to remove it, to apply from 1 July 2028 once the EU Customs Data Hub is operational. It is not in force yet." },
      { q: "Does selling from the UK, the US or Asia change the rules?", a: "The EU rules above apply to any seller established outside the EU. The one point where the country can matter is the narrow IOSS exception, which currently covers only Norway." },
    ],
    sources: [src.vatAct, src.directive, src.ecOss, src.ecOssRegister, src.ecIossNews, src.ecDuty3, src.aeatCustoms2026, src.aeatEori, src.aeatImports, src.aeatIdentification],
    related: ["/en/vat-registration-spain/", "/en/fiscal-representative-spain/", "/en/countries/spain/", "/en/blog/gpsr-label-checklist-online-sellers/", "/en/blog/epr-spain-foreign-sellers/"],
    tools: ["evaluador-oss-ioss", "hoja-ruta-vender-europa"],
    quote: { services: ["vat", "oss"], markets: ["ES", "NON_EU"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the IOSS intermediary exception and which third countries qualify (not stated here); (2) the status of the Council general approach on the 150 euro limit before publication; (3) the per-line counting of the 3 euro duty against Regulation (EU) 2026/382 and the implementing acts once adopted (the AEAT note relied on draft texts); (4) the special arrangement for imports of up to 150 euros, described only in outline. ECC does not offer IOSS intermediary services; this must stay true in the text.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "fiscalidad",
      readingMinutes: 7,
      excerpt: "Import VAT, the IOSS and its 150 euro limit, the temporary 3 euro duty per declaration line and EORI for UK, US and Asian sellers shipping to Spain.",
      topics: ["/en/vat-registration-spain/","/en/countries/spain/"],
    },
  }),

  // N5
  post({
    slug: "spain-vat-rates-ecommerce",
    navLabel: "Spain VAT rates for online sellers",
    metaTitle: "Spain VAT rates for online sellers: 21%, 10% and 4%",
    metaDescription:
      "Spanish VAT rates for online sellers: 21% general, 10% and 4% reduced, what falls under each, how rates apply to cross-border sales and the Canary Islands.",
    eyebrow: "Spain · VAT rates",
    h1: "Spanish VAT rates for online sellers: what applies to your products",
    intro:
      "Spain has a general VAT rate of 21% and two reduced rates, 10% and 4%. Most consumer goods carry 21%. The reduced rates apply only to the goods the VAT Act lists. This guide shows where the main online product categories fall, how the rates apply to sales from other countries, and why the Canary Islands, Ceuta and Melilla are a separate case. It is a guide to the rates, not a ruling on a specific product.",
    highlights: [
      "General rate 21%, reduced rates 10% and 4%, and 0% for certain operations",
      "The reduced rates are limited to the lists in art. 91 of the VAT Act",
      "On distance sales to consumers in other EU countries, the rate of the destination country applies",
      "The Canary Islands, Ceuta and Melilla are outside Spanish VAT",
    ],
    sections: [
      {
        h2: "The rates at a glance",
        callout: { tone: "rule", title: "Three rates", text: "General rate 21%, reduced rates 10% and 4%, and 0% for certain operations. The reduced rates apply only to what art. 91 of the VAT Act lists." },
        body: [
          "The Spanish Tax Agency states that the general VAT rate is 21% and that the reduced rates in force are 10% and 4%, with 0% applying to certain operations. The VAT Act sets the general rate in art. 90 and the reduced rates in art. 91.",
        ],
        table: {
          caption: "Spanish VAT rates and typical goods (art. 91 of the VAT Act)",
          head: ["Rate", "Goods and examples named in the Act", "Note"],
          rows: [
            ["21%", "Anything not named in art. 91, which includes most consumer goods such as clothing, consumer electronics and furniture", "General rate (art. 90)"],
            [
              "10%",
              "Foods and drinks for human or animal nutrition, except alcoholic drinks and soft drinks or juices with added sugar or sweeteners; live ornamental plants and flowers, seeds and bulbs; pharmaceutical products of Chapter 30 for direct use by the consumer; medical equipment designed to relieve or treat the impairments of people with disabilities",
              "Reduced rate (art. 91.Uno)",
            ],
            [
              "4%",
              "Common bread and bread flour, certain milks, cheeses, eggs, natural fruit, vegetables, pulses, tubers and cereals, olive oils; books, newspapers and magazines, including electronic ones, that are not mainly advertising or video or audible music; medicines for human use; sanitary towels, tampons, condoms and other non-medical contraceptives; prostheses and implants for people with disabilities",
              "Super-reduced rate (art. 91.Dos)",
            ],
          ],
        },
      },
      {
        h2: "Reading the lists for your products",
        body: [
          "The Act applies the reduced rates to named goods and to imports and intra-EU acquisitions of them. A product that looks similar to a listed one is not covered unless the list names it. Electronic books and publications fall under the 4% rate if they meet the conditions of the Act (not mainly advertising and not predominantly video or audible music). A product that sits between two categories, such as a food supplement or a bundle of a food and another item, should be classified one product at a time before you assume a reduced rate.",
          "The rate that applies to each transaction is the one in force when the VAT becomes chargeable (art. 90.Dos). The AEAT publishes a yearly table of rates, and its page on VAT rates was last updated on 4 December 2026. The consolidated text of art. 91 also records amendments with effect from 1 December 2026 to three service and housing items. None of them is a goods item listed above. Check the current table before you set prices.",
          "This is an illustration, not a real case. An online shop sells a printed book and a scented candle to a consumer in Spain from stock held in Spain. The book falls in the books category of art. 91.Dos, so the 4% rate applies. The candle is not named in art. 91, so the general 21% rate applies. Both lines go on the same invoice, each at its own rate.",
        ],
      },
      {
        h2: "Which country rate applies to your sale",
        body: [
          "Spanish rates apply to sales that take place in Spain. For a distance sale of goods to a consumer in another EU country, the sale is located where dispatch ends (Directive 2006/112/EC, art. 33), so the country of the consumer sets the rate. The OSS return shows each Member State of consumption, the applicable rate, the base and the VAT due (art. 369g). Selling from Spain to a consumer in France means French VAT, not Spanish VAT, once the destination rule applies.",
          "A seller established in only one Member State can keep charging that State VAT on cross-border distance sales of goods dispatched from it until the total of its sales to other Member States passes 10,000 euros in the current or the preceding year (art. 59c). Imports into Spain are taxed at the same Spanish rates as domestic supplies of the goods (art. 91.Uno.1 and Dos.1 refer to imports).",
        ],
        table: {
          caption: "Price arithmetic: VAT on a net price of 100 euros and VAT contained in a gross price of 100 euros",
          head: ["Rate", "VAT on a net price of 100 euros", "Gross price", "VAT contained in a gross price of 100 euros"],
          rows: [
            ["21%", "21.00 euros", "121.00 euros", "17.36 euros"],
            ["10%", "10.00 euros", "110.00 euros", "9.09 euros"],
            ["4%", "4.00 euros", "104.00 euros", "3.85 euros"],
          ],
        },
        cta: { text: "See the VAT, OSS and customs deadlines that apply to your sales in one calendar.", label: "Open the EU VAT compliance calendar", href: "/en/tools/eu-vat-compliance-calendar/" },
      },
      {
        h2: "The Canary Islands, Ceuta and Melilla",
        body: [
          "Spanish VAT applies in the Peninsula and the Balearic Islands. The AEAT says the Canary Islands, Ceuta and Melilla are excluded from its scope, and the VAT Act excludes them from the territory of the Community for VAT purposes (art. 3). A sale to a customer there is therefore not a normal Spanish domestic sale.",
          "The Canary Islands apply their own general indirect tax, IGIC, which the customs pages of the AEAT mention in the import and introduction declarations. In Ceuta and Melilla, VAT does not apply and the production, services and import tax (IPSI) applies in its place. The AEAT adds that the two cities are not part of the Customs Territory of the Union. The customs formalities for shipping there depend on where the goods start, so we confirm them before you offer delivery to those territories.",
        ],
      },
      {
        h2: "How to check a rate before you list a product",
        body: ["A short routine avoids most mistakes."],
        bullets: [
          "Name the product precisely: what it is, what it contains, who uses it.",
          "Check whether art. 91 of the VAT Act names it. If it does not, the general rate applies.",
          "Confirm where the sale takes place: Spain, another EU country under the OSS, or an import.",
          "Look at the yearly rate table of the AEAT for the date of the sale.",
          "If the product is borderline, ask before you publish the price.",
        ],
        cta: { text: "Unsure which rate or which country applies to your catalogue?", label: "Get an instant quote", href: "/en/quote/instant/" },
      },
    ],
    provider: "directo",
    faqs: [
      { q: "What is the VAT rate in Spain?", a: "The general rate is 21%. The reduced rates are 10% and 4%, and 0% applies to certain operations. The reduced rates are limited to the goods and services listed in art. 91 of the VAT Act." },
      { q: "Do I charge Spanish VAT on sales to consumers in other EU countries?", a: "Once the destination rule applies, you charge the VAT of the country of the consumer at its rate, usually declared through the OSS. Below the 10,000 euro threshold, a seller established in only one Member State can keep charging that State VAT on goods dispatched from it." },
      { q: "Are e-books taxed at 4%?", a: "Art. 91.Dos.1.2 lists books, newspapers and magazines, including electronic ones, that are not mainly advertising and not predominantly video or audible music. Whether a specific digital product qualifies must be checked." },
      { q: "Is VAT charged on deliveries to the Canary Islands?", a: "Spanish VAT does not apply there. The Canary Islands have IGIC and customs formalities apply. Check the details for your shipment before you offer delivery." },
      { q: "Does the rate change during the year?", a: "It can. The rate that applies to a transaction is the one in force when the VAT becomes chargeable. Check the current rate table of the AEAT." },
    ],
    sources: [src.aeatRates, src.vatAct, src.directive, src.aeatTerritory, src.aeatCeutaMelilla, src.aeatCanarias],
    related: ["/en/vat-registration-spain/", "/en/countries/spain/", "/en/blog/oss-vs-spanish-vat-registration/", "/en/blog/sell-to-spain-from-outside-eu/"],
    tools: ["calendario-fiscal-ecommerce", "evaluador-obligaciones-ecommerce"],
    quote: { services: ["vat"] },
    review: review(
      "Spain",
      "Confirm the rate lists in art. 91 against the current consolidated text (it records amendments from 1 December 2026 to items outside goods), the examples classified at 21%, the treatment of digital books, and the paragraph on the Canary Islands, Ceuta and Melilla. Rates and the AEAT rate table must be re-checked at each review. Whether Royal Decree-law 29/2026 has been validated was not verified.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "fiscalidad",
      readingMinutes: 6,
      excerpt: "The 21%, 10% and 4% rates, which goods fall under each, how rates work on cross-border sales and why the Canary Islands, Ceuta and Melilla differ.",
      topics: ["/en/vat-registration-spain/","/en/countries/spain/"],
    },
  }),

  // N6
  post({
    slug: "gpsr-label-checklist-online-sellers",
    navLabel: "GPSR label checklist for online sellers",
    metaTitle: "GPSR label requirements: a checklist for online sellers",
    metaDescription:
      "What the EU General Product Safety Regulation requires on the product, the packaging and the online listing, with the article for each item and a Spanish note.",
    eyebrow: "Product compliance",
    h1: "GPSR label requirements: a checklist for online sellers",
    intro:
      "The General Product Safety Regulation (EU) 2023/988 applies from 13 December 2024. It asks for specific information in three places: on the product or its packaging, in the instructions and safety information, and in the online offer. This checklist lists each item, where it goes and the article it comes from. It covers the general rules of the Regulation. Products under other EU laws, such as CE-marked goods, can have further requirements.",
    highlights: [
      "A product needs an economic operator in the EU responsible for its safety",
      "Manufacturer and responsible person details go on the product or its packaging",
      "The online listing must show manufacturer, responsible person, a picture and safety information",
      "Spanish labelling rules require mandatory indications at least in Spanish",
    ],
    sections: [
      {
        h2: "Who is covered, and when",
        callout: { tone: "deadline", title: "Applies from 13 December 2024", text: "Regulation (EU) 2023/988 applies from 13 December 2024. An offer online that targets consumers in the Union counts as making the product available on the EU market." },
        body: [
          "The Regulation applies from 13 December 2024. It treats a product offered online or by other distance means as made available on the EU market if the offer is targeted at consumers in the Union (art. 4). A seller in the UK, the US or Asia that ships to Spain is therefore within scope.",
          "A product may not be placed on the market unless there is an economic operator established in the Union who is responsible for the tasks in art. 4(3) of Regulation (EU) 2019/1020 (art. 16(1)). Regulation (EU) 2019/1020 (art. 4(2)) lists who can be that operator: a manufacturer established in the Union, an importer, an authorised representative with a written mandate or, where none of them is established in the Union, a fulfilment service provider established there.",
        ],
      },
      {
        h2: "The checklist: product, packaging and instructions",
        body: ["Each row is a duty of the manufacturer, the importer or the responsible person. Information that does not fit on the product can go on the packaging or in an accompanying document."],
        table: {
          caption: "GPSR checklist: what to put on the product, packaging and instructions",
          head: ["Item", "What the Regulation says", "Where it goes", "Article"],
          rows: [
            ["Product identification", "A type, batch or serial number or another element that identifies the product, easily visible and legible for consumers", "On the product; packaging or document if the size or nature does not allow it", "Art. 9(5)"],
            ["Manufacturer", "Name, registered trade name or trade mark, postal and electronic address, and the single contact point if different", "On the product; packaging or document if that is not possible", "Art. 9(6)"],
            ["Responsible person in the EU", "Name, registered trade name or trade mark and contact details, including postal and electronic address", "On the product, the packaging, the parcel or an accompanying document", "Art. 16(3)"],
            ["Importer", "If you import: name, registered trade name or trade mark, postal and electronic address; an additional label must not hide the information that EU law requires on the label of the manufacturer", "On the product; packaging or document if that is not possible", "Art. 11(3)"],
            ["Instructions and safety information", "Clear instructions and safety information in a language consumers can easily understand, as determined by the Member State where the product is made available, unless the product can be used safely without them", "With the product", "Art. 9(7)"],
            ["Electronic format", "You may add the information in an electronic format, such as a code on the product. It is an addition, not a replacement for the items above", "Clearly visible on the product, packaging or document", "Art. 21"],
          ],
        },
        cta: { text: "Check your product against the GPSR with the free checker before you order labels.", label: "Open the GPSR checker", href: "/en/tools/gpsr-checker/" },
      },
      {
        h2: "The checklist: the online offer",
        body: ["Where you make products available online, the offer must clearly and visibly show at least the following (art. 19):"],
        bullets: [
          "the name, registered trade name or trade mark of the manufacturer, with a postal and an electronic address",
          "where the manufacturer is not established in the Union, the name, postal and electronic address of the responsible person",
          "information that identifies the product, including a picture of it, its type and any other product identifier",
          "any warning or safety information that goes on the product, the packaging or an accompanying document, in a language consumers can easily understand, as the Member State decides",
        ],
      },
      {
        h2: "Behind the label: records you must keep",
        body: [
          "The label is the visible part. The Regulation also asks the manufacturer for an internal risk analysis and technical documentation before the product is placed on the market (art. 9(2)). The documentation is kept for 10 years after the product is placed on the market and made available to the market surveillance authorities on request (art. 9(3)). Manufacturers also make a communication channel, such as a telephone number, an e-mail address or a section of the website, available to consumers (art. 9(11)), and they keep an internal register of complaints and recalls (art. 9(12)).",
          "The responsible person has to check regularly that the product complies with the technical documentation and with art. 9(5), (6) and (7), and to provide evidence of the checks on request (art. 16(2)).",
        ],
      },
      {
        h2: "Spain: the language of the label",
        body: [
          "The Regulation leaves the language of instructions and safety information to the Member State where the product is made available. In Spain, the General Consumer Protection Act says that mandatory labelling indications for goods marketed in Spain must appear at least in Castilian Spanish, without prejudice to exceptions in law or regulation (art. 18.3). The label of a product that you ship to Spanish consumers should therefore carry the mandatory indications and the safety information in Spanish. Other countries set their own language rules, so check each market.",
        ],
        cta: { text: "Need a responsible person in the EU for your products?", label: "See GPSR compliance in Spain", href: "/en/gpsr-compliance-spain/" },
      },
      {
        h2: "Example: the data blocks for a hypothetical desk lamp",
        body: ["This is an illustration, not a real product. A non-EU brand sells a desk lamp to Spain. The label and the listing carry the following data."],
        table: {
          caption: "Illustration of the information blocks for a hypothetical product",
          head: ["Block", "Content", "Placed on"],
          rows: [
            ["Manufacturer", "Company name or trade mark, postal address, e-mail address", "Product or packaging, and the listing"],
            ["Responsible person in the EU", "Company name, postal address, e-mail address of the operator established in the EU", "Product, packaging, parcel or document, and the listing"],
            ["Identification", "Batch or serial number or model type", "Product or packaging, and the listing"],
            ["Instructions and safety", "Instructions and warnings in Spanish for Spanish consumers", "With the product, and the warnings in the listing"],
          ],
        },
      },
    ],
    provider: "mixto",
    faqs: [
      { q: "Can I put the details of the responsible person only in the online listing?", a: "No. Art. 16(3) requires the name and contact details of the responsible person on the product, its packaging, the parcel or an accompanying document. The listing must show them as well when the manufacturer is not established in the Union (art. 19)." },
      { q: "Is a QR code enough?", a: "No. Art. 21 lets you add the information in electronic form, but without prejudice to the items required on the product, the packaging or a document (arts. 9(5), (6) and (7), 11(3) and 16(3))." },
      { q: "Does the label have to be in Spanish?", a: "For goods marketed in Spain, the mandatory indications must appear at least in Castilian Spanish (General Consumer Protection Act, art. 18.3). The GPSR leaves the language of instructions and safety information to the Member State." },
      { q: "Who can be the responsible person?", a: "An economic operator established in the Union who is responsible for the tasks in art. 4(3) of Regulation (EU) 2019/1020. Under Regulation (EU) 2019/1020, art. 4(2): a manufacturer established in the Union, an importer, an authorised representative with a written mandate or, where none of those is established in the Union, a fulfilment service provider established there." },
    ],
    sources: [src.gpsr, src.marketSurveillance, src.consumerAct],
    related: ["/en/gpsr-compliance-spain/", "/en/ecommerce-lawyer-spain/", "/en/countries/spain/", "/en/blog/sell-to-spain-from-outside-eu/", "/en/blog/epr-spain-foreign-sellers/"],
    tools: ["evaluador-gpsr", "evaluador-etiquetado-marcado-ce"],
    quote: { services: ["gpsr"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the language rule in art. 18.3 of the General Consumer Protection Act and the sectoral rules that add language requirements by product; (2) the national enforcement and penalty regime of Spain for the GPSR, which is not covered here; (3) which products fall under other EU harmonised laws and therefore need additional marking. The checklist describes the general rules of the Regulation only.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "envases-producto",
      readingMinutes: 6,
      excerpt: "What the General Product Safety Regulation puts on the product, the packaging and the online listing, article by article, with a note on Spanish labelling.",
      topics: ["/en/gpsr-compliance-spain/"],
    },
  }),

  // N8
  post({
    slug: "spanish-warehouse-3pl-vat-intrastat-epr",
    navLabel: "Shipping from a Spanish warehouse: VAT, Intrastat, EPR",
    metaTitle: "Shipping from a Spanish warehouse: VAT, Intrastat, EPR",
    metaDescription:
      "What changes when your stock sits in a Spanish 3PL: Spanish VAT, form 349, Intrastat, the OSS for other EU customers and the EPR duties that follow the stock.",
    eyebrow: "Logistics · Compliance",
    h1: "Shipping from a Spanish warehouse: VAT, Intrastat and EPR for 3PL stock",
    intro:
      "Putting stock in a Spanish warehouse or with a third-party logistics provider (3PL) makes delivery faster, and it creates tax and compliance duties that a parcel sent from abroad does not. This guide follows the stock from the moment it reaches Spain: VAT on the sales made from it, the reporting forms (349 and Intrastat), what the OSS can and cannot do, and the packaging, electronics and battery duties that attach to the goods. It is a map of the duties, not a decision on your case.",
    highlights: [
      "Sales made from stock in Spain are located in Spain when dispatch starts there",
      "Cross-border movements of goods are reported on form 349, and on Intrastat above the annual threshold",
      "Intrastat is monthly, due by the 12th, with a 400,000 euro annual threshold per flow",
      "EPR duties follow the goods: packaging, electronics and batteries each have their own register",
    ],
    sections: [
      {
        h2: "Map the flows around the warehouse",
        body: [
          "Stock in a Spanish warehouse can arrive in two ways: imported from a non-EU country, or moved from another EU country. It can leave in four: to consumers in Spain, to consumers in other EU countries, to business customers, or back out of Spain. Each combination has its own VAT treatment and its own reporting.",
        ],
        table: {
          caption: "Flows around a Spanish warehouse and the duties they raise",
          head: ["Flow", "VAT treatment (summary)", "Reporting and registers"],
          rows: [
            ["Import from outside the EU into Spain", "Import VAT is settled at customs (VAT Act, art. 17)", "EORI before the first declaration; customs declaration"],
            ["Your own stock moved from another EU country to Spain", "A supply in the country of departure and an acquisition in Spain (Directive, arts. 17 and 21)", "Spanish VAT number through the ROI; reporting in the country of departure and in Spain"],
            ["Sale from Spanish stock to a consumer in Spain", "A local sale located in Spain (Directive, art. 32)", "Spanish VAT returns; a representative if the company is outside the EU"],
            ["Sale from Spanish stock to a consumer in another EU country", "Intra-EU distance sale, taxed where dispatch ends (Directive, art. 33)", "Union OSS; for a non-EU company, Spain is the Member State of identification when dispatch begins there"],
            ["Sale from Spanish stock to a business in another EU country", "Reported as an intra-EU supply; whether the exemption applies depends on the buyer and the evidence", "Form 349; Intrastat above the threshold"],
          ],
        },
        callout: { tone: "rule", title: "The place of supply follows the stock", text: "For goods dispatched or transported to the customer, the sale is located where the goods are when dispatch begins (Directive 2006/112/EC, art. 32). Stock in Spain means Spanish VAT on the sales made from it, whoever the customer is, unless the distance-sale rule moves the VAT to the destination country." },
      },
      {
        h2: "Form 349 and Intrastat: two different reports",
        body: [
          "Form 349 is a VAT information return. The AEAT says it covers intra-EU supplies and acquisitions of goods and services, and transfers of goods dispatched from Spanish VAT territory to another Member State under consignment-stock arrangements. It is filed by any business that carries out these operations, whatever its VAT regime. In Spain a transfer of your own goods to another Member State is treated as a supply (VAT Act, art. 9.3) that is exempt as an intra-EU supply (art. 25.Tres), subject to the exclusions in art. 9.3, and is normally reported on form 349. We confirm the reporting in the other country.",
          "Intrastat is a statistical declaration for physical movements of goods with other Member States. It is due monthly when the value of operations has reached the annual exemption threshold, which the AEAT states is currently 400,000 euros. The obligation is set separately for each flow, so you may have to file for exports and not for imports, or the reverse. A month without operations still needs a nil declaration once you are obliged.",
        ],
        table: {
          caption: "Form 349 and Intrastat compared",
          head: ["", "Form 349", "Intrastat"],
          rows: [
            ["What it is", "VAT recapitulative statement of intra-EU operations", "Statistical declaration of physical movements of goods"],
            ["Who files", "Any business with these operations, whatever its VAT regime", "VAT taxable persons whose annual flow value reaches the threshold (400,000 euros, per flow)"],
            ["Frequency", "Monthly in general; quarterly if the amounts stay at or below 50,000 euros", "Monthly"],
            ["Deadline", "First 20 calendar days of the following month; quarterly returns follow the same 20-day rule", "Up to the 12th of the following month, or the next working day"],
            ["Special months", "July can be filed in August and up to 20 September; December within the first 30 days of January", "None stated on the AEAT page"],
          ],
        },
        callout: { tone: "deadline", title: "Dates to put in the calendar", text: "Form 349: the first 20 calendar days of the following month (December: the first 30 days of January). Intrastat: the 12th of the following month, or the next working day if it is a Saturday, Sunday or holiday. The AEAT also says an Intrastat declaration is due for months without operations once you are obliged." },
      },
      {
        h2: "What the OSS does and does not do for warehouse stock",
        body: [
          "The Union OSS lets you declare the VAT on intra-EU distance sales to consumers in a single quarterly return (Directive, arts. 369a to 369g). For a company outside the EU the Member State of identification is where dispatch begins, so a Spanish warehouse makes Spain that Member State, and the AEAT says you announce the start of operations with form 035 and file form 369 each quarter.",
          "The OSS does not cover sales from the Spanish warehouse to consumers in Spain, which are local sales, and it does not cover the movement of your own stock between countries. Those still need Spanish registrations and the reporting above. Our guide on OSS versus Spanish VAT registration walks through the split.",
        ],
        cta: { text: "Compare the two regimes with decision tables and examples.", label: "Read: OSS vs Spanish VAT registration", href: "/en/blog/oss-vs-spanish-vat-registration/" },
      },
      {
        h2: "EPR duties that follow the stock",
        body: [
          "Extended producer responsibility (EPR) makes the company that first places goods on a national market responsible for their end of life. In Spain three regimes matter for most warehouse stock. Each has its own register and, for a foreign producer, its own representative rule.",
        ],
        table: {
          caption: "EPR regimes that commonly follow warehouse stock in Spain",
          head: ["Goods", "Who is the producer", "Representative and register", "Source"],
          rows: [
            ["Packaged products and packaging", "Packers, and businesses importing or acquiring packaged products from other Member States for placing on the market", "A producer established in another Member State or a third country must appoint an authorised representative in Spain; register in the packaging section of the Producers Register and report each year", "Royal Decree 1055/2022, arts. 2.t, 15, 16 and 17"],
            ["Electrical and electronic equipment", "Includes a business established in another Member State or a third country that sells directly to households or professional users in Spain by distance means", "A producer established in another Member State that sells at a distance to Spain must appoint an authorised representative in Spain by written power of attorney (art. 3.j). For a producer outside the EU the decree does not spell out the representative rule, so we confirm how it registers in the Integrated Industrial Register (art. 8)", "Royal Decree 110/2015, arts. 3.h, 3.j and 8"],
            ["Batteries, including those built into appliances", "Includes a business established elsewhere that sells batteries by distance contract to end users in a Member State", "Authorised representative for EPR in each Member State where it sells batteries, by written mandate", "Regulation (EU) 2023/1542, arts. 3(47)(d) and 56(3)"],
          ],
        },
      },
      {
        h2: "Packaging: what the Spanish decree adds",
        body: [
          "Royal Decree 1055/2022 requires producers established in another Member State or in a third country that market products in Spain to appoint a natural or legal person in Spanish territory as authorised representative (art. 17.2). If they do not, the first distributor or trader of the packaged product based in Spain becomes, subsidiarily, the party responsible for the producer obligations. The registration number assigned in the Producers Register has to appear on invoices and other documents that accompany the trade in packaged products (art. 15.3), and producers send their packaging data each year before 31 March of the following year (art. 16.2).",
          "Where packaged products from outside Spain are introduced through an e-commerce platform and the producer has not appointed a representative, the decree makes the platform act subsidiarily as producer for the financial, information and organisational obligations (art. 2.t). For transport packaging used in distance sales, courier and parcel companies, or the platforms that facilitate a third party's sales, fulfil the producer obligations on the producers' behalf (art. 17.5).",
        ],
        callout: { tone: "deadline", title: "Packaging report", text: "Producers registered in the packaging section report the packaging placed on the market each calendar year to the Ministry before 31 March of the following year (Royal Decree 1055/2022, art. 16.2). Producers placing under 15 tonnes a year report in a simplified form." },
      },
      {
        h2: "Fulfilment providers now ask for your EPR data",
        body: [
          "Regulation (EU) 2025/40 on packaging (PPWR), which applies from 12 August 2026, adds a duty on both sides of a fulfilment contract. Producers offering packaging or packaged products to consumers in the Union have to give fulfilment service providers their registration information and a self-certification that they meet the EPR requirements where the consumer is located. The provider must then make best efforts to check that the information is reliable and complete, and must suspend the service if the producer does not correct inaccurate or incomplete information (art. 45(7) and (8)).",
          "Expect a 3PL to ask for these details at signing. A producer of packaging or packaged products established in another Member State, or in a third country where the Member State so provides, has to appoint an authorised representative by written mandate for EPR (art. 45(3)). In early December 2026 the Council and the European Parliament reached a provisional agreement that would suspend the authorised representative obligation for producers that place less than one tonne of packaging a year on the market of a Member State. It still needs formal adoption and publication and is not law today.",
        ],
      },
      {
        h2: "A checklist for the warehouse contract",
        body: ["Settle these points with the 3PL before the first delivery."],
        bullets: [
          "Who is the importer of record for goods arriving from outside the EU, and who holds the EORI?",
          "Which entity holds the Spanish VAT number that the stock is booked under, and who files the returns?",
          "How are stock movements between warehouses in different countries documented, so that reporting can be built from them?",
          "Which EPR registrations and numbers have to be handed to the 3PL, and who keeps them updated?",
          "Who produces the data that Intrastat and form 349 need, and in what format?",
        ],
        cta: { text: "Tell us your warehouse set-up and we will list the registrations it needs.", label: "Ask for a quote", href: "/en/quote/" },
      },
      {
        h2: "Example: a US brand opening a Spanish 3PL for Europe",
        body: [
          "This is an illustration, not a real client. A US brand sells electronic accessories with built-in batteries to consumers in Europe. It imports a pallet into a Spanish 3PL, and from there it serves customers in Spain, France and Italy.",
          "The import needs an EORI and a customs declaration. Orders to Spain are Spanish sales, so the brand registers for Spanish VAT with a representative. Orders to France and Italy are intra-EU distance sales that it can declare through the OSS with Spain as the Member State of identification. Movements and supplies to other EU countries are reported on form 349, and on Intrastat once the annual value passes the threshold. The goods bring EPR duties for packaging, electrical equipment and batteries, each with its own registration and representative.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      { q: "Do I need Spanish VAT registration if my stock is only held by a 3PL?", a: "Sales made from stock in Spain are located in Spain when dispatch begins there (Directive, art. 32), so Spanish VAT applies to them. A company established outside the EU also needs a representative with a Spanish tax domicile (VAT Act, art. 164.Uno.7), and one established in the EU needs a registration for the local sales." },
      { q: "Does the OSS cover sales from the Spanish warehouse to Spanish customers?", a: "No. The Union scheme covers intra-EU distance sales and certain other supplies, not a sale from stock to a customer in the same country." },
      { q: "What is the Intrastat threshold in Spain?", a: "The AEAT states the annual exemption threshold is currently 400,000 euros, set separately for each flow. Once reached, the declaration is monthly and due by the 12th of the following month." },
      { q: "Does my 3PL handle EPR for me?", a: "Not automatically. EPR duties belong to the producer. A 3PL has to ask for your registration data under the new packaging rules, but registering and reporting stay with you or your authorised representative unless a written mandate says otherwise." },
      { q: "Can I use one VAT number for several warehouses in different countries?", a: "Not in general. Each country where your own goods are acquired or where sales are located has its own registration rules, so we check the position country by country." },
    ],
    sources: [src.directive, src.vatAct, src.aeat349, src.aeat349Deadline, src.aeatIntrastat, src.aeatIntrastatDeadline, src.aeatUnionRegime, src.packagingDecree, src.ppwr, src.weeeDecree, src.batteries, src.bmukn],
    related: ["/en/vat-registration-spain/", "/en/epr-authorised-representative-spain/", "/en/marketplaces/amazon-pan-european-fba/", "/en/blog/oss-vs-spanish-vat-registration/", "/en/blog/epr-spain-foreign-sellers/"],
    tools: ["evaluador-epr-envases", "evaluador-oss-ioss"],
    quote: { services: ["vat", "epr"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the reading of arts. 9.3 and 25.Tres of the VAT Act for own-goods transfers, and how they are reported in the other country; (2) the intra-EU supply exemption and its evidence rules, mentioned only in outline; (3) the EPR representative rules for batteries and electronics in Spanish law (Spain's rules on batteries were not read); (4) whether the Intrastat threshold is quoted correctly each year.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "fiscalidad",
      readingMinutes: 8,
      excerpt: "Spanish VAT, form 349, Intrastat, the OSS and the EPR registrations that follow your stock into a Spanish warehouse or 3PL.",
      topics: ["/en/vat-registration-spain/","/en/packaging-registration-spain/"],
    },
  }),

  // N7
  post({
    slug: "epr-spain-foreign-sellers",
    navLabel: "EPR in Spain for foreign sellers",
    metaTitle: "EPR in Spain for foreign sellers: packaging, WEEE, batteries",
    metaDescription:
      "How extended producer responsibility works in Spain for foreign online sellers: packaging, electronics, batteries, authorised representatives and registers.",
    eyebrow: "Spain · EPR",
    h1: "EPR in Spain for foreign online sellers: what to register and who represents you",
    intro:
      "Extended producer responsibility (EPR) makes the business that places goods on a national market pay for, and report on, the waste they become. A foreign seller shipping to Spanish customers can be a producer under Spanish rules even without a company or a warehouse in Spain. This guide covers the three regimes that most often apply to online sellers, packaging, electrical and electronic equipment, and batteries, and the textile rules that are coming.",
    highlights: [
      "Each regime has its own register, and a foreign producer usually needs an authorised representative in Spain",
      "Packaging data is reported each year before 31 March",
      "Online platforms and fulfilment providers now ask producers for their registration data",
      "Textile EPR is set by an EU Directive with a transposition date of 17 June 2027",
    ],
    sections: [
      {
        h2: "Three regimes, three registers",
        body: [
          "There is no single Spanish EPR register. Packaging, electrical and electronic equipment (EEE, called AEE in Spanish) and batteries each have their own rules. A product can fall under several at once, for example a gadget with a built-in battery in a branded box.",
        ],
        table: {
          caption: "EPR regimes for online sellers shipping to Spain",
          head: ["", "Packaging", "Electrical and electronic equipment", "Batteries"],
          rows: [
            ["Main rule", "Royal Decree 1055/2022", "Royal Decree 110/2015", "Regulation (EU) 2023/1542"],
            ["Who counts as producer for a foreign seller", "Businesses importing or acquiring packaged products from other Member States for the Spanish market (art. 2.t)", "A business in another Member State or a third country that sells EEE directly to households or professional users in Spain by distance means (art. 3.h.4)", "A business that sells batteries by distance contract to end users in a Member State and is established elsewhere (art. 3(47)(d))"],
            ["Representative", "Producers from another Member State or a third country must appoint an authorised representative in Spain (art. 17.2)", "Producer in another Member State: authorised representative in Spain by written power of attorney (art. 3.j). Producer outside the EU: the decree does not spell out the representative rule, so we confirm how it registers (art. 8)", "Authorised representative in each Member State where batteries are sold, by written mandate (art. 56(3))"],
            ["Register", "Packaging section of the Producers Register (art. 15)", "Integrated Industrial Register, special EEE section (art. 8)", "Register of producers in each Member State where you first make batteries available (art. 55)"],
            ["Reporting", "Annual, before 31 March of the following year (art. 16.2)", "Quarterly to the Integrated Industrial Register (art. 8.4)", "Producer reporting is set by the Regulation and national rules; the Spanish battery rules were not verified for this guide"],
          ],
        },
      },
      {
        h2: "Do you need a company in Spain?",
        body: [
          "No Spanish company is required by the rules read for this guide. What they require is a person in Spain who acts for you: an authorised representative for packaging (Royal Decree 1055/2022, art. 17.2) and, for electrical equipment from another Member State, an authorised representative appointed by written power of attorney (Royal Decree 110/2015, art. 3.j). For electrical equipment from outside the EU the decree does not spell out the representative rule, and we confirm how the producer registers. If a producer of packaged goods names none, the first distributor or trader based in Spain becomes subsidiarily responsible for the producer obligations (art. 17.2), and an e-commerce platform that introduces the goods acts subsidiarily as producer for the financial, information and organisational obligations (art. 2.t). Relying on that fallback is a risk to your relationship with the party who ends up carrying it.",
          "The packaging representative must hold the documents that prove the representation, so that compliance can be checked (art. 17.2).",
        ],
        callout: { tone: "rule", title: "Registration number on invoices", text: "The registration number assigned in the Producers Register has to appear on invoices and other documents accompanying the trade in packaged products, from placing on the market to the point of sale (Royal Decree 1055/2022, art. 15.3)." },
      },
      {
        h2: "How platforms and fulfilment providers check you",
        body: [
          "The EU packaging Regulation (EU) 2025/40, applicable from 12 August 2026, makes online platforms that let consumers conclude distance contracts obtain two things from producers before they use the platform: their registration in the Member State where the consumer is located, with the number, and a self-certification that they only offer packaging whose EPR requirements are met there (art. 45(4)). Fulfilment service providers receive the same information when the contract is signed and have to assess it with best efforts (art. 45(7) and (8)). According to the interpretive note of the Spanish Ministry of July 2026, a manufacturer established abroad that sells directly to end users in Spain must appoint an authorised representative. In early December 2026 the Council and the European Parliament reached a provisional agreement that would suspend the authorised representative obligation for producers that place less than one tonne of packaging a year on the market of a Member State. It still needs formal adoption and publication and is not law today.",
          "Recital 104 of the battery Regulation (EU) 2023/1542 explains that online platforms must obtain producers battery registration data under the trader-traceability rules of the Digital Services Act. In practice a seller whose registration data is missing or inconsistent is likely to be asked for it by a marketplace or a logistics provider before listing or storing the goods.",
        ],
      },
      {
        h2: "Textiles: what is coming",
        body: [
          "Directive (EU) 2025/1892 sets EPR for textiles, textile-related products and footwear. Member States have to bring the necessary laws into force by 17 June 2027 at the latest, and the EPR schemes themselves have to be established by 17 April 2028. The Directive requires Member States to ensure that a producer established in another Member State appoints an authorised representative on their territory by written mandate, and lets them require the same of producers in third countries. We have not verified how Spain will transpose it, so treat this as an upcoming obligation to watch, not a current Spanish rule.",
        ],
      },
      {
        h2: "Where to start",
        body: ["A workable order for a foreign seller who ships to Spain:"],
        bullets: [
          "List the products you send, with their packaging and any battery or electrical content.",
          "Decide for each regime whether you are a producer under the Spanish definition (the table above).",
          "Appoint the authorised representative or representatives, in writing, before the first shipment.",
          "Register in each register, keep the numbers, and put them on invoices where the rules ask.",
          "Set up the reporting calendar: packaging data before 31 March, and the quarterly electronics reporting.",
          "Give your platform or logistics provider the registration data they will ask for.",
        ],
        cta: { text: "Not sure which regimes your products fall under? Run the free EPR checker.", label: "Open the EPR checker", href: "/en/tools/epr-packaging-checker-spain/" },
      },
      {
        h2: "Example: a Turkish seller of small kitchen appliances",
        body: [
          "This is an illustration, not a real client. A seller in Turkey ships small appliances in retail boxes directly to Spanish consumers through its own website and through a marketplace. The appliances are electrical equipment sold at a distance to households in Spain, so the seller is a producer under art. 3.h.4 of Royal Decree 110/2015 and has to register in the Integrated Industrial Register (art. 8). The decree names the authorised representative only for producers established in another Member State (art. 3.j); for a seller outside the EU it does not spell the rule out, so we confirm how the registration is made. The retail boxes are packaging placed on the Spanish market, which brings the packaging duties. Any built-in or bundled batteries bring the battery regime. Each has its own register, so the seller ends up with three sets of numbers to keep and to supply to the marketplace.",
        ],
      },
    ],
    provider: "mixto",
    faqs: [
      { q: "Am I a producer under Spanish EPR if I only ship parcels from abroad?", a: "Often yes. For electrical equipment, the Spanish definition includes a business in another Member State or a third country that sells directly to households or professional users in Spain by distance means. Batteries sold at a distance to end users have a similar rule, and packaged products brought into Spain bring the packaging duties." },
      { q: "Do I need a Spanish company?", a: "The rules we read ask for an authorised representative in Spain for packaging, and for electrical equipment from another Member State, not for a Spanish company of your own. For electrical equipment from outside the EU we confirm how the registration is made." },
      { q: "When is the packaging report due?", a: "Producers registered in the packaging section report the packaging placed on the market each calendar year before 31 March of the following year (Royal Decree 1055/2022, art. 16.2)." },
      { q: "What if I do nothing?", a: "For packaged products, the first distributor or trader based in Spain becomes subsidiarily responsible for the producer obligations, and a platform that introduces the goods can act subsidiarily as producer. We have not summarised the penalty regime, which sits in the national waste law." },
      { q: "Does the textile Directive apply in Spain now?", a: "Not yet. Member States have until 17 June 2027 to transpose Directive (EU) 2025/1892. We have not verified the Spanish implementing rules." },
    ],
    sources: [src.packagingDecree, src.weeeDecree, src.batteries, src.ppwr, src.textiles, src.miteco, src.bmukn],
    related: ["/en/epr-authorised-representative-spain/", "/en/gpsr-compliance-spain/", "/en/countries/spain/", "/en/blog/spanish-warehouse-3pl-vat-intrastat-epr/", "/en/blog/gpsr-label-checklist-online-sellers/"],
    tools: ["evaluador-epr-envases", "evaluador-gpsr"],
    quote: { services: ["epr"] },
    review: review(
      "Spain / EU",
      "Confirm: (1) the Spanish battery rules and the national battery register (only the EU Regulation was read); (2) the penalty regime for EPR breaches; (3) how Spain transposes Directive (EU) 2025/1892; (4) whether the PPWR changes any Spanish packaging duty from 12 August 2026 beyond the platform and fulfilment rules cited, and the status of the provisional December 2026 agreement (formal adoption, publication); the July 2026 note of the Spanish Ministry is cited from the English representative page and was not read for this guide; the Norway-only IOSS exception and Implementing Decision (EU) 2021/942 were not read either; the RD 110/2015 representative rule for producers outside the EU; (5) the producer definitions for the example product.",
    ),
    article: {
      publishedAt: PUBLISHED,
      category: "envases-producto",
      readingMinutes: 7,
      excerpt: "Packaging, electronics and batteries: who counts as a producer, which register applies, who represents you and what platforms now ask for.",
      topics: ["/en/epr-authorised-representative-spain/","/en/packaging-registration-spain/"],
    },
  }),
];

export const waveA: ContentPage[] = raw.map((p) => pageSchema.parse(p));
