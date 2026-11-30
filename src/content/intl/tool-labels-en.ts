/**
 * Textos de interfaz en inglés de las herramientas gratuitas (U2). Módulo aparte de tool-labels.ts: solo lo cargan las páginas
 * /en/tools/ (tool-switch-en.tsx). Los textos de los resultados están en el catálogo de reglas (src/rules/i18n/en.ts).
 * Revisión lingüística pendiente (docs/LEGAL-REVIEW.md).
 */
import type { ToolLabels } from "./tool-labels";

/**
 * Textos de `expansionPlan()` (engine.ts) por su valor español. La tabla de expansión muestra el plan en inglés con esto; una
 * prueba comprueba que cubre todo lo que produce el motor.
 */
export const expansionTextEn: Record<string, string> = {
  "Registro de IVA en HMRC": "VAT registration with HMRC",
  "Alta de IVA": "VAT registration",
  "LUCID y contrato con sistema dual": "LUCID and dual-system contract",
  "Adhesión a eco-organismo e IDU de envases": "Eco-organisation membership and packaging IDU",
  "Registro EPR de envases (según país)": "Packaging EPR registration (depends on the country)",
  "EORI británico y operativa aduanera": "UK EORI number and customs set-up",
  "Declaraciones de IVA (mensuales o trimestrales)": "VAT returns (monthly or quarterly)",
  "Resumen o declaración anual de IVA": "Annual VAT summary or return",
  "Declaración de envases": "Packaging declaration",
};

export const toolLabelsEn: ToolLabels = {
  expansionText: (t) => expansionTextEn[t] ?? t,
  htmlLocale: "en-GB",
  level: { identified: "Obligation identified", possible: "Possible obligation", review: "Needs professional review", not_applicable: "Not applicable based on your answers" },
  area: { fiscal: "VAT and tax", epr: "EPR and environment", producto: "Product safety", juridico: "Legal and consumer" },
  quickTone: { identified: "Applies to you", possible: "Likely", review: "Review", not_applicable: "Does not apply" },
  runner: {
    noSignup: (min) => `No sign-up · ${min} min`,
    question: (i, n) => `Question ${i} of ${n}`,
    back: "Back",
    next: "Next",
    seeResult: "See result",
    resultEyebrow: "Indicative result",
    resultTitle: "Your obligations map",
    quoteCta: "Request a quote",
    save: "Save or print",
    seeService: "See the service",
    restart: "Start again",
    stepTitle: {
      establishment: "Where is your company established?",
      markets: "Which countries do you sell to, or plan to sell to?",
      stock: "Where do you hold, or will you hold, stock?",
      channels: "Which channels do you sell through?",
      volume: "How much do you sell to consumers in other EU countries?",
      products: "What kind of products do you sell?",
      brand: "Who makes your products?",
      amazon: "How do you work with Amazon fulfilment?",
    },
    legend: {
      establishment: "Establishment",
      markets: "Countries you sell to",
      stock: "Countries with stock (yours, Amazon's or another operator's)",
      channels: "Channels",
      volume: "Distance sales to consumers in other EU countries (current or previous year)",
      imports: "Do you ship goods imported from outside the EU to EU customers, up to €150 per shipment?",
      products: "Product types",
      program: "Fulfilment programme",
      ownBrand: "Do you sell under your own brand?",
      outside: "Is the manufacturer outside the EU?",
    },
    yesNo: [
      { code: "yes", label: "Yes" },
      { code: "no", label: "No" },
    ],
    brandOptions: [
      { code: "yes", label: "Yes, under my own brand" },
      { code: "no", label: "No, I resell other brands" },
    ],
    outsideOptions: [
      { code: "yes", label: "Yes (China, USA, Turkey…)" },
      { code: "no", label: "No, it is in the EU" },
    ],
    planTitle: "Registrations and returns by country",
    chooseEstablishment: "Choose where your company is established.",
  },
  expansion: {
    eyebrow: "Indicative result",
    title: "What your expansion involves",
    countries: "Countries with filings",
    setups: "Initial registrations",
    returns: "Returns per year",
    cost: "The cost depends on your volumes: we quote a fixed fee based on these same answers.",
    costLine: (setup, perYear) => `Indicative cost: ${setup} to get set up and up to ${perYear} a year.`,
    quoteCta: "Request a quote",
    save: "Save or print",
    tableCaption: "Filings by country",
    country: "Country",
    ossName: "One-Stop Shop (OSS)",
    ossSetup: "Registration in the Union scheme",
    ossReturns: "Form 369: 4",
    empty: "Based on your answers, no filings outside your own country appear.",
    footnote: (v) =>
      `Automatic calculation with general rules (version ${v}). The actual frequency depends on each country and on your sales volume. It does not include product obligations or electrical equipment, batteries or textiles.`,
    restart: "Start again",
  },
  calendar: {
    flags: [
      { code: "oss", label: "I sell to consumers in other EU countries (OSS)" },
      { code: "ioss", label: "I import consignments of up to €150 (IOSS)" },
      { code: "intraEu", label: "I buy, sell or move stock between EU countries" },
      { code: "intrastat", label: "I am required to file Intrastat" },
      { code: "esVatNonResident", label: "My company is outside Spain and has a Spanish VAT number (Forms 303 and 390)" },
    ],
    legend: "What applies to you?",
    year: "Year",
    eyebrow: (y) => `Indicative calendar ${y}`,
    count: (n) => (n === 1 ? "1 deadline this year" : `${n} deadlines this year`),
    empty: "Tick above which cross-border obligations apply to you.",
    next: "Next:",
    until: "by",
    add: "Add to my calendar (.ics)",
    save: "Save or print",
    footnote: (v) =>
      `Last day of each deadline for the general regime and a calendar-year period. Spanish deadlines move to the next business day when they fall on a weekend or a Spanish national holiday; Form 369 for the OSS and the IOSS does not move and is due on that day even if it is not a business day. Regional and local holidays are not included, nor the monthly VAT of large companies or the SII. If you pay by direct debit, the deadline ends a few days earlier. Rules ${v}.`,
    quoteCta: "Have us handle these deadlines",
    file: (y) => `eu-compliance-calendar-${y}.ics`,
    model: (m) => (m === "Intrastat" ? "Intrastat" : `Form ${m}`),
    modelInline: (m) => (m === "Intrastat" ? "Intrastat" : `Form ${m}`),
  },
  quick: {
    disclaimer: "Indicative result, subject to review. It does not replace an analysis of your case. Nothing you tick leaves your browser.",
    seeService: "See the service",
    quoteCta: "Request a quote",
    fiscalRep: {
      establishment: "Where is your company established?",
      targets: "In which countries do you need a VAT number?",
      choose: "Choose where your company is established to see the result.",
    },
    labelling: {
      role: "Your role",
      product: "What is your product?",
      rules: "Rules that apply",
      ce: "· CE marking",
    },
  },
};
