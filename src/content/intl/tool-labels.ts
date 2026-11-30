/**
 * Textos de interfaz de las herramientas gratuitas por idioma (U2). El español repite, palabra por palabra, lo que
 * antes estaba escrito en los componentes: la versión española no cambia. Los textos de los resultados (hallazgos,
 * opciones, plazos, fuentes y aviso) no están aquí sino en el catálogo de reglas (src/rules/i18n/en.ts).
 * Etiquetas de país estáticas, no `Intl.DisplayNames` (D-025). Revisión lingüística pendiente (docs/LEGAL-REVIEW.md).
 */
import type { Tool } from "@/content/tools";
import { areaLabel, levelLabel, type Area, type Level } from "@/rules/engine";
import type { QuickLevel } from "@/rules/quick-tools";

export type ToolLocale = "es" | "en";
export const toolLocales: readonly ToolLocale[] = ["es", "en"];

type Step = Tool["steps"][number];
type Opt = { code: string; label: string };

export type ToolLabels = {
  htmlLocale: string;
  level: Record<Level, string>;
  area: Record<Area, string>;
  quickTone: Record<QuickLevel, string>;
  runner: {
    noSignup: (min: number) => string;
    question: (i: number, n: number) => string;
    back: string;
    next: string;
    seeResult: string;
    resultEyebrow: string;
    resultTitle: string;
    quoteCta: string;
    save: string;
    seeService: string;
    restart: string;
    stepTitle: Record<Step, string>;
    legend: Record<"establishment" | "markets" | "stock" | "channels" | "volume" | "imports" | "products" | "program" | "ownBrand" | "outside", string>;
    yesNo: Opt[];
    brandOptions: Opt[];
    outsideOptions: Opt[];
    planTitle: string;
  };
  expansion: {
    eyebrow: string;
    title: string;
    countries: string;
    setups: string;
    returns: string;
    cost: string;
    costLine: (setup: string, perYear: string) => string;
    quoteCta: string;
    save: string;
    tableCaption: string;
    country: string;
    ossName: string;
    ossSetup: string;
    ossReturns: string;
    empty: string;
    footnote: (version: string) => string;
    restart: string;
  };
  calendar: {
    flags: Opt[];
    legend: string;
    year: string;
    eyebrow: (year: number) => string;
    count: (n: number) => string;
    empty: string;
    next: string;
    until: string;
    add: string;
    save: string;
    footnote: (version: string) => string;
    quoteCta: string;
    file: (year: number) => string;
    model: (m: string) => string;
    modelInline: (m: string) => string;
  };
  quick: {
    disclaimer: string;
    seeService: string;
    quoteCta: string;
    fiscalRep: { establishment: string; targets: string };
    labelling: { role: string; product: string; rules: string; ce: string };
  };
};

const es: ToolLabels = {
  htmlLocale: "es-ES",
  level: levelLabel,
  area: areaLabel,
  quickTone: { identified: "Te afecta", possible: "Probable", review: "Revisar", not_applicable: "No aplica" },
  runner: {
    noSignup: (min) => `Sin registro · ${min} min`,
    question: (i, n) => `Pregunta ${i} de ${n}`,
    back: "Atrás",
    next: "Siguiente",
    seeResult: "Ver resultado",
    resultEyebrow: "Resultado orientativo",
    resultTitle: "Tu mapa de obligaciones",
    quoteCta: "Pedir presupuesto con este diagnóstico",
    save: "Guardar o imprimir",
    seeService: "Ver el servicio",
    restart: "Empezar de nuevo",
    stepTitle: {
      establishment: "¿Dónde está establecida tu empresa?",
      markets: "¿A qué países vendes o quieres vender?",
      stock: "¿Dónde tienes o tendrás stock almacenado?",
      channels: "¿Por qué canales vendes?",
      volume: "¿Cuánto vendes a consumidores de otros países de la UE?",
      products: "¿Qué tipo de productos vendes?",
      brand: "¿Quién fabrica tus productos?",
      amazon: "¿Cómo trabajas con la logística de Amazon?",
    },
    legend: {
      establishment: "Establecimiento",
      markets: "Países de venta",
      stock: "Países con stock (tuyo, de Amazon u otro operador)",
      channels: "Canales",
      volume: "Ventas a distancia a consumidores de otros países de la UE (año actual o anterior)",
      imports: "¿Envías a clientes de la UE productos importados de fuera, de hasta 150 € por envío?",
      products: "Tipos de producto",
      program: "Programa logístico",
      ownBrand: "¿Vendes con tu propia marca?",
      outside: "¿El fabricante está fuera de la UE?",
    },
    yesNo: [
      { code: "yes", label: "Sí" },
      { code: "no", label: "No" },
    ],
    brandOptions: [
      { code: "yes", label: "Sí, con mi marca" },
      { code: "no", label: "No, revendo marcas de otros" },
    ],
    outsideOptions: [
      { code: "yes", label: "Sí (China, EE. UU., Turquía…)" },
      { code: "no", label: "No, está en la UE" },
    ],
    planTitle: "",
  },
  expansion: {
    eyebrow: "Resultado orientativo",
    title: "Tu expansión en trámites",
    countries: "Países con trámites",
    setups: "Altas iniciales",
    returns: "Declaraciones al año",
    cost: "El coste depende de tus volúmenes: te lo presupuestamos cerrado con estos mismos datos.",
    costLine: (setup, perYear) => `Coste orientativo: ${setup} de puesta en marcha y hasta ${perYear} al año.`,
    quoteCta: "Pedir presupuesto con este cálculo",
    save: "Guardar o imprimir",
    tableCaption: "Trámites por país",
    country: "País",
    ossName: "Ventanilla única (OSS)",
    ossSetup: "Alta en el régimen de la Unión",
    ossReturns: "Modelo 369: 4",
    empty: "Con tus respuestas no aparecen trámites fuera de tu país.",
    footnote: (v) =>
      `Cálculo automático con reglas generales (versión ${v}). La periodicidad real depende de cada país y de tu volumen de ventas. No incluye obligaciones de producto ni aparatos eléctricos, pilas o textiles.`,
    restart: "Empezar de nuevo",
  },
  calendar: {
    flags: [
      { code: "oss", label: "Vendo a consumidores de otros países de la UE (OSS)" },
      { code: "ioss", label: "Importo envíos de hasta 150 € (IOSS)" },
      { code: "intraEu", label: "Compro, vendo o muevo stock entre países de la UE" },
      { code: "intrastat", label: "Estoy obligado a Intrastat" },
      { code: "esVatNonResident", label: "Mi empresa está fuera de España y tiene NIF de IVA español (303 y 390)" },
    ],
    legend: "¿Qué te aplica?",
    year: "Año",
    eyebrow: (y) => `Calendario orientativo ${y}`,
    count: (n) => (n === 1 ? "1 plazo este año" : `${n} plazos este año`),
    empty: "Marca arriba qué obligaciones internacionales te aplican.",
    next: "El próximo:",
    until: "hasta el",
    add: "Añadir a mi calendario (.ics)",
    save: "Guardar o imprimir",
    footnote: (v) =>
      `Último día de cada plazo en régimen general y ejercicio natural, trasladado si cae en fin de semana o festivo nacional, salvo el modelo 369 de la OSS y el IOSS, que vence ese día aunque sea inhábil. No incluye festivos autonómicos ni locales, ni el IVA mensual de grandes empresas o del SII. Si domicilias el pago, el plazo acaba unos días antes. Reglas ${v}.`,
    quoteCta: "Que nos encarguemos nosotros de estos plazos",
    file: (y) => `calendario-fiscal-${y}.ics`,
    model: (m) => (m === "Intrastat" ? "Intrastat" : `Modelo ${m}`),
    modelInline: (m) => (m === "Intrastat" ? "Intrastat" : `modelo ${m}`),
  },
  quick: {
    disclaimer: "Resultado orientativo y sujeto a estudio. No sustituye el análisis de tu caso. Nada de lo que marcas sale de tu navegador.",
    seeService: "Ver el servicio",
    quoteCta: "Pedir presupuesto con este resultado",
    fiscalRep: {
      establishment: "¿Dónde está establecida tu empresa?",
      targets: "¿En qué países necesitas número de IVA?",
    },
    labelling: {
      role: "Tu papel",
      product: "¿Qué es tu producto?",
      rules: "Normas que se aplican",
      ce: "· marcado CE",
    },
  },
};

const en: ToolLabels = {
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
    quoteCta: "Request a quote with this result",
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
  },
  expansion: {
    eyebrow: "Indicative result",
    title: "Your expansion in filings",
    countries: "Countries with filings",
    setups: "Initial registrations",
    returns: "Returns per year",
    cost: "The cost depends on your volumes: we quote a fixed fee based on these same answers.",
    costLine: (setup, perYear) => `Indicative cost: ${setup} to get set up and up to ${perYear} a year.`,
    quoteCta: "Request a quote with this calculation",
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
    quoteCta: "Request a quote with this result",
    fiscalRep: {
      establishment: "Where is your company established?",
      targets: "In which countries do you need a VAT number?",
    },
    labelling: {
      role: "Your role",
      product: "What is your product?",
      rules: "Rules that apply",
      ce: "· CE marking",
    },
  },
};

export const toolLabels: Record<ToolLocale, ToolLabels> = { es, en };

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

export const expansionText = (text: string, lang: ToolLocale): string => (lang === "en" ? (expansionTextEn[text] ?? text) : text);
