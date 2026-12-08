/**
 * Hoja de ruta de lanzamiento de la venta online transfronteriza (herramienta gratuita, D-088). Reglas puras y versionadas:
 * ninguna interfaz, ningún texto visible (los textos viven en `src/content/roadmap-es.ts` y `src/content/intl/roadmap-en.ts`, que
 * se piden por `StepId`). Este módulo decide QUÉ pasos tiene una empresa y en qué orden; los textos dicen por qué, qué formulario,
 * qué plazo y, si está verificado, cuánto cuesta.
 *
 * Mismo patrón que `quick-tools.ts` y `calendar.ts`: versión propia (`ROADMAP_RULES_VERSION`) y estado de revisión «pending» hasta
 * que un revisor real lo apruebe (docs/LEGAL-REVIEW.md). No cambia ningún criterio de `engine.ts`, así que `RULES_VERSION` no sube.
 * Cualquier cambio de criterio de este archivo sube `ROADMAP_RULES_VERSION` y se anota en docs/LEGAL-REVIEW.md.
 *
 * Los hechos que dependen de una norma aún no vigente o de una decisión pendiente son BANDERAS con fecha de revisión
 * (`ROADMAP_FLAGS`): se cambian aquí, en un único sitio, y la prueba de la herramienta cubre las dos ramas.
 */
import { buildCalendar, type Deadline } from "./calendar";
import type { Level } from "./engine";

export const ROADMAP_RULES_VERSION = "2026.12-l1";
export const ROADMAP_REVIEW_STATUS: "pending" | "approved" = "pending";
/** Fecha en que se consultaron las fuentes de los pasos (se enseña en el bloque de fuentes). */
export const ROADMAP_CHECKED_AT = "2026-12-08";

/* ---------- banderas y parámetros que cambian con la norma ---------- */

export const ROADMAP_FLAGS = {
  /**
   * Régimen de franquicia transfronteriza de la UE (Directiva (UE) 2020/285). España no lo ha puesto en marcha: el proyecto de orden de
   * los modelos 041 y 350 (13/11/2025) depende de una ley que no está aprobada. Se pone `available: true` solo cuando la Agencia
   * Tributaria lo habilite; entonces hay que revisar también el texto del paso `sme-scheme`.
   */
  spainSmeCrossBorder: { available: false, checkedAt: "2026-12-08", reviewBy: "2027-03-08" },
  /**
   * Acuerdo provisional del 01/12/2026 (Consejo y Parlamento): suspende hasta el 01/01/2032 la obligación de representante autorizado de
   * envases para productores establecidos en la UE que colocan menos de 1 t al año en otro Estado. Sin publicación en el Diario Oficial
   * de la UE no es derecho vigente: `inForce` pasa a true solo con la publicación.
   */
  ppwrRepSuspension: { inForce: false, agreedAt: "2026-12-01", thresholdTonnes: 1, until: "2032-01-01", checkedAt: "2026-12-08", reviewBy: "2027-01-31" },
} as const;

/** Umbral Intrastat de expediciones de España por flujo (euros). El de 2027 es un proyecto, no norma vigente: se muestra como pendiente. */
export const INTRASTAT_ES = [
  { year: 2026, amount: 400000, status: "in-force" },
  { year: 2027, amount: 800000, status: "draft" },
] as const;

/** Umbral único de la UE de ventas a distancia a consumidores y servicios de telecomunicaciones, radiodifusión y electrónicos (euros). */
export const DISTANCE_SALES_THRESHOLD = 10000;
/** Modelo 349: límite trimestral (euros, IVA excluido, trimestre en curso y cuatro anteriores). */
export const FORM_349_QUARTERLY_LIMIT = 50000;

/* ---------- entradas ---------- */

export const establishments = ["ES", "EU", "NON_EU"] as const;
export type RoadmapEstablishment = (typeof establishments)[number];

export const products = ["general", "electronics", "batteries", "textiles", "specialist"] as const;
export type RoadmapProduct = (typeof products)[number];

/** Quién fabrica: marca propia o fabricante en la UE, producto que se importa de fuera de la UE, o reventa de un fabricante de la UE. */
export const supplies = ["own-eu", "import", "resell"] as const;
export type RoadmapSupply = (typeof supplies)[number];

export const channelCodes = ["own_b2c", "b2b_eu", "marketplace", "amazon_paneu"] as const;
export type RoadmapChannel = (typeof channelCodes)[number];

export const countries = ["ES", "DE", "FR", "IT", "NL", "PT", "PL", "BE", "AT", "OTHER_EU"] as const;
export type RoadmapCountry = (typeof countries)[number];

export const stockCodes = [...countries, "OUTSIDE_EU"] as const;
export type RoadmapStock = (typeof stockCodes)[number];

export const distances = ["none", "lt10k", "gt10k", "unknown"] as const;
export type RoadmapDistance = (typeof distances)[number];

export type RoadmapInput = {
  establishment: RoadmapEstablishment;
  product: RoadmapProduct;
  supply: RoadmapSupply;
  /** El producto contiene madera, papel, cartón, cuero, caucho, cacao, café, soja o aceite de palma, o es alguno de ellos. */
  eudr: boolean;
  channels: RoadmapChannel[];
  targets: RoadmapCountry[];
  /** Ventas a distancia B2C previstas a consumidores de otros países de la UE, en un año. */
  distance: RoadmapDistance;
  stock: RoadmapStock[];
};

export const emptyRoadmapInput: RoadmapInput = {
  establishment: "ES",
  product: "general",
  supply: "own-eu",
  eudr: false,
  channels: ["own_b2c"],
  targets: ["DE"],
  distance: "unknown",
  stock: ["ES"],
};

/* ---------- salidas ---------- */

export type Phase = "setup" | "first" | "recurring" | "watch";
export const phaseOrder: readonly Phase[] = ["setup", "first", "recurring", "watch"];

export const stepIds = [
  "fnmt",
  "vat-es-registration",
  "roi-vies",
  "vat-foreign-registration",
  "nonEu-import",
  "nonEu-marketplace",
  "vat-b2c-regime",
  "sme-scheme",
  "oss-register",
  "oss-return",
  "b2b-supply",
  "form-349",
  "intrastat",
  "amazon-paneu",
  "pack-de-b2c",
  "pack-de-rep",
  "pack-de-b2b",
  "pack-es",
  "pack-es-na",
  "pack-other",
  "weee",
  "batt",
  "textile",
  "specialist",
  "gpsr",
  "ce-electronics",
  "eudr",
] as const;
export type StepId = (typeof stepIds)[number];

export const laterIds = ["later-vat-stock", "later-threshold", "later-transfers", "later-packaging", "later-listing"] as const;
export type LaterId = (typeof laterIds)[number];

/** Páginas de servicio de ECC a las que enlaza un paso. La ruta inglesa falta cuando no hay página inglesa equivalente. */
export const ROADMAP_SERVICES = {
  vat: { es: "/servicios/iva-internacional/", en: "/en/vat-registration-spain/" },
  oss: { es: "/servicios/oss-ioss/", en: "/en/vat-registration-spain/" },
  roi: { es: "/servicios/intrastat-roi-vies/", en: "/en/vat-registration-spain/" },
  "fiscal-rep": { es: "/servicios/representacion-fiscal/", en: "/en/fiscal-representative-spain/" },
  eori: { es: "/servicios/importaciones-eori/" },
  lucid: { es: "/soluciones/registro-lucid-alemania/", en: "/en/solutions/lucid-registration-germany/" },
  packaging: { es: "/servicios/epr-registro-envases/", en: "/en/packaging-registration-spain/" },
  "epr-rep": { es: "/servicios/representante-autorizado-epr/", en: "/en/epr-authorised-representative-spain/" },
  weee: { es: "/servicios/raee-aparatos-electricos/", en: "/en/packaging-registration-spain/" },
  batteries: { es: "/servicios/pilas-baterias/", en: "/en/packaging-registration-spain/" },
  textiles: { es: "/servicios/epr-textil/", en: "/en/packaging-registration-spain/" },
  gpsr: { es: "/servicios/gpsr-seguridad-productos/", en: "/en/gpsr-compliance-spain/" },
  labelling: { es: "/servicios/etiquetado-marcado-ce/", en: "/en/gpsr-compliance-spain/" },
  amazon: { es: "/marketplaces/amazon-paneuropeo/", en: "/en/marketplaces/amazon-pan-european-fba/" },
  germany: { es: "/paises/alemania/", en: "/en/countries/germany/" },
} as const satisfies Record<string, { es: string; en?: string }>;
export type ServiceKey = keyof typeof ROADMAP_SERVICES;

/** Fuentes citables (por id). Las etiquetas están en los textos de cada idioma; la URL, aquí. */
export const ROADMAP_SOURCES = {
  vatDirective: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32006L0112",
  aeatOss: "https://sede.agenciatributaria.gob.es/Sede/iva/regimenes-especiales-ventanilla-unica.html",
  aeat369: "https://sede.agenciatributaria.gob.es/Sede/iva/iva-comercio-electronico/presentacion-autoliquidaciones-periodicas-modelo-369/regimen-union.html",
  aeat349: "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-practicos/manual-iva-2025/capitulo-09-declaraciones-informativas-iva-379/declaracion-recapitulativa-operac-intracomunitarias-modelo-349/plazo-presentacion.html",
  aeatIntrastat: "https://sede.agenciatributaria.gob.es/Sede/aduanas/gestiones-aduaneras/intrastat.html",
  hacienda041: "https://www.hacienda.gob.es/sgt/normativadoctrina/proyectos/12112025-proyecto-om-modelos-041-350.pdf",
  ihkSme: "https://www.ihk.de/rhein-neckar/recht/steuerrecht/umsatzsteuer-international/eu-kleinunternehmerregelung-6676918",
  lucid: "https://www.verpackungsregister.org/",
  lucidMailOrder: "https://verpackungsregister.org/fileadmin/files/Themenpapiere/nicht_eingebunden/Themenpapier_Information-fuer-Versand-und-Onlinehandel.pdf",
  lucidRep: "https://www.verpackungsregister.org/ppwr/bevollmaechtigung",
  ppwr: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32025R0040",
  ppwrDeal: "https://www.packagingeurope.com/eu-council-and-parliament-simplify-ppwrs-authorized-representative-rules/",
  rd1055: "https://www.boe.es/buscar/act.php?id=BOE-A-2022-22690",
  mitecoRpp: "https://www.miteco.gob.es/es/calidad-y-evaluacion-ambiental/temas/prevencion-y-gestion-residuos/prevencion-y-gestion-residuos/registro-productores-producto-seccion-envases.html",
  gpsr: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32023R0988",
  eudr: "https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:32025R2650",
  fnmt: "https://www.sede.fnmt.gob.es/es/certificados/certificado-de-representante/lista-de-precios-politica-de-devolucion",
} as const;
export type SourceId = keyof typeof ROADMAP_SOURCES;

export type StepFlag = "not-available" | "pending-publication" | "draft" | "pending-review";

export type RoadmapStep = {
  id: StepId;
  phase: Phase;
  level: Level;
  area: "fiscal" | "epr" | "producto" | "juridico";
  /** Código de servicio del catálogo de presupuestos (`serviceOptions`), si el paso lo cubre un servicio. */
  quote?: "vat" | "oss" | "tax" | "epr" | "gpsr" | "rep";
  services: ServiceKey[];
  sources: SourceId[];
  flags: StepFlag[];
};

/** Datos derivados de la entrada: los textos los usan para elegir variante. */
export type RoadmapContext = {
  input: RoadmapInput;
  euEstablished: boolean;
  home: boolean;
  b2c: boolean;
  b2b: boolean;
  amazonPaneu: boolean;
  /** Estados de la UE con stock (sin «fuera de la UE»). */
  stockEu: RoadmapStock[];
  /** Estados de la UE con stock distintos del de establecimiento (España si estás en España). */
  stockAbroad: RoadmapStock[];
  outsideStock: boolean;
  /** Destinos de la UE distintos del país de establecimiento. */
  foreignTargets: RoadmapCountry[];
  /** Régimen del IVA de las ventas B2C a otros Estados. */
  regime: "none" | "home" | "destination" | "stock" | "unknown";
  intrastat: readonly { year: number; amount: number; status: "in-force" | "draft" }[];
  flags: typeof ROADMAP_FLAGS;
};

export type RoadmapResult = {
  steps: RoadmapStep[];
  later: LaterId[];
  /** Plazos con fecha (formato del calendario fiscal): los periódicos salen de `buildCalendar`. */
  deadlines: Deadline[];
  /** Fuera del alcance de ECC (alta de autónomo, cuota, contabilidad…): una sola línea de derivación para quien se establece en España. */
  domesticReferral: boolean;
  ctx: RoadmapContext;
};

const uniq = <T>(a: readonly T[]): T[] => [...new Set(a)];

export function roadmapContext(input: RoadmapInput): RoadmapContext {
  const home = input.establishment === "ES";
  const euEstablished = input.establishment !== "NON_EU";
  const b2c = input.channels.includes("own_b2c") || input.channels.includes("marketplace") || input.channels.includes("amazon_paneu");
  const b2b = input.channels.includes("b2b_eu");
  const amazonPaneu = input.channels.includes("amazon_paneu");
  const stockEu = uniq(input.stock.filter((s) => s !== "OUTSIDE_EU"));
  // Establecido en otro Estado de la UE: «Otro país de la UE» como stock es el suyo; solo los países concretos cuentan como stock en el extranjero.
  const stockAbroad = home ? stockEu.filter((s) => s !== "ES") : input.establishment === "EU" ? stockEu.filter((s) => s !== "OTHER_EU") : stockEu;
  const foreignTargets = uniq(input.targets.filter((t) => !(home && t === "ES")));
  const outsideStock = input.stock.includes("OUTSIDE_EU");
  let regime: RoadmapContext["regime"] = "none";
  if (euEstablished && b2c && foreignTargets.length) {
    if (amazonPaneu || stockAbroad.length > 0) regime = "stock";
    else if (input.distance === "gt10k") regime = "destination";
    else if (input.distance === "unknown") regime = "unknown";
    else regime = "home";
  }
  return { input, euEstablished, home, b2c, b2b, amazonPaneu, stockEu, stockAbroad, outsideStock, foreignTargets, regime, intrastat: INTRASTAT_ES, flags: ROADMAP_FLAGS };
}

/** Siguiente 1 de junio (o la fecha anual dada) en o después de `today`. */
function nextAnnual(today: string, month: number, day: number): string {
  const y = Number(today.slice(0, 4));
  const pad = (n: number) => String(n).padStart(2, "0");
  const this_ = `${y}-${pad(month)}-${pad(day)}`;
  return this_ >= today ? this_ : `${y + 1}-${pad(month)}-${pad(day)}`;
}

const step = (
  id: StepId,
  phase: Phase,
  level: Level,
  area: RoadmapStep["area"],
  o: { quote?: RoadmapStep["quote"]; services?: ServiceKey[]; sources?: SourceId[]; flags?: StepFlag[] } = {},
): RoadmapStep => ({ id, phase, level, area, quote: o.quote, services: o.services ?? [], sources: o.sources ?? [], flags: o.flags ?? [] });

/**
 * Pasos de la hoja de ruta para una entrada. `today` (AAAA-MM-DD) fija los plazos con fecha: sin él, las pruebas no serían reproducibles.
 * Orden: primero lo que hay que hacer antes de vender, después antes del primer envío, lo periódico y lo que se vigila.
 */
export function evaluateRoadmap(input: RoadmapInput, today: string): RoadmapResult {
  const ctx = roadmapContext(input);
  const { home, euEstablished, b2c, b2b, regime, stockAbroad, foreignTargets, amazonPaneu } = ctx;
  const t = (c: RoadmapCountry) => input.targets.includes(c);
  const out: RoadmapStep[] = [];

  /* Antes de vender */
  if (home) out.push(step("fnmt", "setup", "identified", "fiscal", { sources: ["fnmt"] }));
  if (!euEstablished && (ctx.stockEu.includes("ES") || t("ES")))
    out.push(step("vat-es-registration", "setup", "identified", "fiscal", { quote: "rep", services: ["fiscal-rep"], sources: ["vatDirective"] }));
  if (!euEstablished && (ctx.stockEu.length > 0 || ctx.outsideStock)) out.push(step("nonEu-import", "setup", ctx.stockEu.length > 0 ? "identified" : "review", "fiscal", { quote: "tax", services: ["eori"], sources: ["vatDirective"] }));
  if (!euEstablished && input.channels.some((c) => c === "marketplace" || c === "amazon_paneu") && (ctx.stockEu.includes("ES") || t("ES")))
    out.push(step("nonEu-marketplace", "setup", "review", "fiscal", { quote: "rep", services: ["fiscal-rep"], sources: ["vatDirective"] }));
  if (euEstablished && stockAbroad.length > 0) out.push(step("vat-foreign-registration", "setup", "identified", "fiscal", { quote: "vat", services: ["vat"], sources: ["vatDirective"] }));
  if (home && b2b) out.push(step("roi-vies", "setup", "identified", "fiscal", { quote: "tax", services: ["roi"], sources: ["aeat349"] }));
  if (euEstablished && b2c && foreignTargets.length > 0) out.push(step("vat-b2c-regime", "setup", regime === "unknown" ? "review" : "identified", "fiscal", { quote: "oss", services: ["oss"], sources: ["vatDirective", "aeatOss"] }));
  if (home && b2c && foreignTargets.length > 0) {
    const f = ROADMAP_FLAGS.spainSmeCrossBorder;
    out.push(step("sme-scheme", "watch", "review", "fiscal", { sources: ["hacienda041", "ihkSme"], flags: f.available ? [] : ["not-available"] }));
  }

  /* Antes del primer envío o venta */
  if (!euEstablished && b2c && ctx.stockEu.length > 0 && input.targets.some((c) => !ctx.stockEu.includes(c)))
    out.push(step("oss-register", "first", "review", "fiscal", { quote: "oss", services: ["oss"], sources: ["aeatOss", "vatDirective"] }));
  else if (euEstablished && b2c && foreignTargets.length > 0 && regime !== "home")
    out.push(step("oss-register", "first", regime === "unknown" ? "review" : "identified", "fiscal", { quote: "oss", services: ["oss"], sources: ["aeatOss", "aeat369"] }));
  if (euEstablished && b2b && foreignTargets.length > 0) out.push(step("b2b-supply", "first", "identified", "fiscal", { quote: "tax", services: ["roi"], sources: ["vatDirective", "aeat349"] }));
  if (amazonPaneu) out.push(step("amazon-paneu", "first", "identified", "fiscal", { quote: "vat", services: ["amazon", "vat"], sources: ["vatDirective"] }));

  if (t("DE") && b2c) out.push(step("pack-de-b2c", "first", "identified", "epr", { quote: "epr", services: ["lucid", "germany"], sources: ["lucid", "lucidMailOrder", "ppwr"], flags: ["pending-review"] }));
  if (t("DE") && b2c) {
    const susp = ROADMAP_FLAGS.ppwrRepSuspension;
    out.push(
      step("pack-de-rep", "first", euEstablished ? "review" : "identified", "epr", {
        quote: "epr",
        services: ["epr-rep"],
        sources: ["lucidRep", "ppwr", "ppwrDeal"],
        flags: euEstablished && !susp.inForce ? ["pending-publication"] : [],
      }),
    );
  }
  if (t("DE") && b2b) out.push(step("pack-de-b2b", "first", "possible", "epr", { quote: "epr", services: ["lucid"], sources: ["lucidMailOrder", "lucid"], flags: ["pending-review"] }));
  if (t("ES")) out.push(step("pack-es", "first", "identified", "epr", { quote: "epr", services: ["packaging"], sources: ["rd1055", "mitecoRpp"] }));
  else if (home) out.push(step("pack-es-na", "watch", "not_applicable", "epr", { sources: ["rd1055", "mitecoRpp"] }));
  const other = input.targets.filter((c) => c !== "ES" && c !== "DE");
  if (other.length > 0) out.push(step("pack-other", "first", "review", "epr", { quote: "epr", services: ["packaging"], sources: ["ppwr"] }));
  if (input.product === "electronics") out.push(step("weee", "first", "identified", "epr", { quote: "epr", services: ["weee"], sources: ["ppwr"], flags: ["pending-review"] }));
  if (input.product === "batteries" || input.product === "electronics") out.push(step("batt", "first", input.product === "batteries" ? "identified" : "possible", "epr", { quote: "epr", services: ["batteries"], flags: ["pending-review"] }));
  if (input.product === "textiles") out.push(step("textile", "first", "review", "epr", { quote: "epr", services: ["textiles"], flags: ["pending-review"] }));
  if (input.product === "specialist") out.push(step("specialist", "setup", "review", "producto", { quote: "gpsr", services: ["gpsr"], flags: ["pending-review"] }));
  out.push(step("gpsr", "first", "identified", "producto", { quote: "gpsr", services: ["gpsr", "labelling"], sources: ["gpsr"], flags: ["pending-review"] }));
  if (input.product === "electronics") out.push(step("ce-electronics", "first", "possible", "producto", { quote: "gpsr", services: ["labelling"], sources: ["gpsr"], flags: ["pending-review"] }));
  if (input.eudr) out.push(step("eudr", "first", "review", "producto", { sources: ["eudr"], flags: ["pending-review"] }));

  /* Cada periodo */
  if (euEstablished && b2c && foreignTargets.length > 0 && (regime === "destination" || regime === "stock"))
    out.push(step("oss-return", "recurring", "identified", "fiscal", { quote: "oss", services: ["oss"], sources: ["aeat369"] }));
  else if (!euEstablished && out.some((s) => s.id === "oss-register")) out.push(step("oss-return", "recurring", "review", "fiscal", { quote: "oss", services: ["oss"], sources: ["aeat369"] }));
  if (euEstablished && (b2b || stockAbroad.length > 0)) out.push(step("form-349", "recurring", home ? "identified" : "review", "fiscal", { quote: "tax", services: ["roi"], sources: ["aeat349"] }));

  /* Vigilar */
  if (home && (b2b || stockAbroad.length > 0)) out.push(step("intrastat", "watch", "possible", "fiscal", { sources: ["aeatIntrastat"], flags: INTRASTAT_ES.some((x) => x.status === "draft") ? ["draft"] : [] }));

  const steps = phaseOrder.flatMap((p) => out.filter((s) => s.phase === p));

  /* Plazos con fecha */
  const deadlines: Deadline[] = [];
  const end = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  const years = [Number(today.slice(0, 4)), Number(today.slice(0, 4)) + 1];
  const periodic = {
    esVatNonResident: false,
    oss: home && steps.some((s) => s.id === "oss-return"),
    ioss: false,
    intraEu: home && steps.some((s) => s.id === "form-349"),
    intrastat: false,
  };
  if (periodic.oss || periodic.intraEu) for (const y of years) deadlines.push(...buildCalendar(y, periodic).filter((d) => d.date >= today && d.date <= end));
  if (steps.some((s) => s.id === "pack-de-b2c")) deadlines.push({ key: `rm-lucid-${nextAnnual(today, 6, 1).slice(0, 4)}`, date: nextAnnual(today, 6, 1), model: "LUCID", title: "Informe anual de envases (Alemania)", period: "" });
  if (steps.some((s) => s.id === "pack-es")) deadlines.push({ key: `rm-rpp-${nextAnnual(today, 3, 31).slice(0, 4)}`, date: nextAnnual(today, 3, 31), model: "RPP", title: "Declaración anual de envases simplificada", period: "" });
  if (input.eudr) {
    for (const [key, d] of [["rm-eudr-large", "2026-12-30"], ["rm-eudr-small", "2027-06-30"]] as const) if (d >= today) deadlines.push({ key, date: d, model: "EUDR", title: "Inicio de aplicación", period: "" });
  }
  deadlines.sort((a, b) => a.date.localeCompare(b.date) || a.model.localeCompare(b.model));

  const later: LaterId[] = amazonPaneu ? [] : [...laterIds];
  return { steps, later, deadlines, domesticReferral: home, ctx };
}

/* ---------- tipos de los textos (los implementan roadmap-es.ts y roadmap-en.ts) ---------- */

export type StepText = {
  title: string;
  why: string;
  /** Formulario, registro o trámite oficial. */
  form?: string;
  deadline?: string;
  /** Coste de terceros, solo si está verificado. */
  cost?: string;
  note?: string;
};

export type RoadmapText = {
  lang: "es" | "en";
  htmlLocale: string;
  steps: Record<StepId, (c: RoadmapContext) => StepText>;
  later: Record<LaterId, (c: RoadmapContext) => { title: string; text: string }>;
  /** Título y periodo de un plazo propio de la hoja de ruta (clave `rm-…`); los periódicos salen del calendario fiscal. */
  deadline: (key: string) => { title: string; period: string };
  services: Record<ServiceKey, string>;
  sources: Record<SourceId, string>;
  phases: Record<Phase, string>;
  levels: Record<Level, string>;
  flags: Record<StepFlag, string>;
  options: {
    establishment: { code: RoadmapEstablishment; label: string }[];
    product: { code: RoadmapProduct; label: string }[];
    supply: { code: RoadmapSupply; label: string }[];
    channels: { code: RoadmapChannel; label: string }[];
    targets: { code: RoadmapCountry; label: string }[];
    stock: { code: RoadmapStock; label: string }[];
    distance: { code: RoadmapDistance; label: string }[];
    eudr: { code: "no" | "yes"; label: string }[];
  };
  ui: {
    legends: { establishment: string; product: string; supply: string; channels: string; targets: string; distance: string; stock: string; eudr: string };
    multipleHint: string;
    choose: string;
    resultTitle: (n: number) => string;
    resultIntro: string;
    why: string;
    form: string;
    deadline: string;
    cost: string;
    service: string;
    seeService: string;
    laterTitle: string;
    laterIntro: string;
    sourcesTitle: string;
    sourcesIntro: (date: string) => string;
    scope: string;
    scopeDomestic: string;
    disclaimer: (version: string) => string;
    print: string;
    ics: string;
    icsFile: string;
    icsNote: string;
    icsEmpty: string;
    quoteCta: string;
    nextDeadlines: string;
    smeFlagNote: (reviewBy: string) => string;
    referral: { title: string; text: string; linkLabel: string; newTab: string };
    noSteps: string;
  };
};
