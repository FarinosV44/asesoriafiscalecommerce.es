/**
 * Textos de interfaz de las herramientas gratuitas (U2): tipo y mitad española. La inglesa está en tool-labels-en.ts, para que las páginas
 * españolas no la carguen (se trae solo con `locale === "en"`, ver tool-switch-en.tsx). El español repite, palabra por palabra, lo que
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
  /** Texto de `expansionPlan()` (que sale en español del motor) en el idioma de la herramienta. */
  expansionText: (spanish: string) => string;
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
    /** Aviso cuando se intenta avanzar sin haber elegido el establecimiento (solo en inglés, donde no hay opción marcada de antemano). */
    chooseEstablishment: string;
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
    fiscalRep: { establishment: string; targets: string; choose: string };
    labelling: { role: string; product: string; rules: string; ce: string };
  };
};

export const toolLabelsEs: ToolLabels = {
  expansionText: (t) => t,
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
    chooseEstablishment: "Elige dónde está establecida tu empresa.",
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
      choose: "Elige dónde está establecida tu empresa para ver el resultado.",
    },
    labelling: {
      role: "Tu papel",
      product: "¿Qué es tu producto?",
      rules: "Normas que se aplican",
      ce: "· marcado CE",
    },
  },
};
