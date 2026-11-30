/**
 * Reglas de las herramientas rápidas de #21, #22 y #23 (D-041). Orientativas y sin conclusión jurídica definitiva.
 * Versión propia; cualquier cambio de criterio sube QUICK_RULES_VERSION y se anota en docs/LEGAL-REVIEW.md.
 */
import type { Answers } from "./engine";

export const QUICK_RULES_VERSION = "2026.11-q1";

export type QuickLevel = "identified" | "possible" | "not_applicable" | "review";
/** Parámetros de un hallazgo cuyo texto lleva un número (hoy solo `frep-per-country`). Los pasa el catálogo de traducción. */
export type QuickParams = { count?: number };

export type QuickFinding = {
  /**
   * Identificador estable del hallazgo (no es criterio: no sube QUICK_RULES_VERSION). Clave de las traducciones:
   * cada variante de texto tiene su propio id (`frep-required-es` / `frep-required-other`, `dac7-reconcile-individual` / `-company`).
   */
  id: string;
  /** Valores que aparecen dentro del título o del texto. */
  params?: QuickParams;
  level: QuickLevel;
  title: string;
  text: string;
  link?: string;
};

/* ---------- DAC7 (Directiva (UE) 2021/514) ---------- */

export type Dac7Input = {
  /** Tipo de vendedor. Las entidades públicas y las cotizadas quedan fuera de la comunicación. */
  seller: "individual" | "company" | "listed" | "public";
  /** Qué vende en la plataforma. */
  activity: "goods" | "services" | "rental" | "transport";
  sales: number;
  amount: number;
  platforms: number;
};

export function evaluateDac7(a: Dac7Input): QuickFinding[] {
  const out: QuickFinding[] = [];
  if (a.seller === "listed" || a.seller === "public") {
    out.push({ id: "dac7-excluded", level: "not_applicable", title: "La plataforma no tiene que comunicarte", text: "Las entidades públicas y las sociedades cotizadas (y sus filiales) están excluidas de la comunicación DAC7." });
    return out;
  }
  const goodsBelow = a.activity === "goods" && a.sales < 30 && a.amount <= 2000;
  if (goodsBelow) {
    out.push({
      id: "dac7-below-threshold",
      level: "not_applicable",
      title: "Por debajo del umbral de la DAC7",
      text: "Con menos de 30 ventas de bienes y no más de 2.000 € en el año, cada plataforma no está obligada a comunicar tus datos. El umbral se cuenta plataforma por plataforma. Hacienda puede conocer tus ingresos por otras vías.",
    });
  } else {
    out.push({
      id: "dac7-reported",
      level: "identified",
      title: "La plataforma comunicará tus datos a Hacienda",
      text: "Identificación, NIF, cuenta bancaria, número de operaciones, importes por trimestre y comisiones. La comunicación se hace en enero por el año anterior y llega a la Administración de tu país de residencia.",
    });
    if (a.activity !== "goods")
      out.push({ id: "dac7-no-minimum", level: "review", title: "Servicios, alquileres o transporte", text: "Para estas actividades no hay umbral mínimo de 30 operaciones: se comunican desde la primera, salvo excepciones concretas en alquileres de gran volumen." });
  }
  out.push({
    id: a.seller === "individual" ? "dac7-reconcile-individual" : "dac7-reconcile-company",
    level: a.seller === "individual" && !goodsBelow ? "possible" : "review",
    title: "Comprueba que lo que declaras cuadra",
    text:
      a.seller === "individual"
        ? "Si vendes con habitualidad, es actividad económica: alta en Hacienda y, como regla general, en autónomos. Los datos de la plataforma se cruzan con tu IRPF y tu IVA."
        : "Los ingresos que comunica la plataforma se cruzarán con tu contabilidad, tu IVA y el impuesto sobre sociedades.",
    link: "/servicios/asesoria-fiscal-ecommerce/",
  });
  if (a.platforms > 1) out.push({ id: "dac7-multi-platform", level: "review", title: "Vendes en varias plataformas", text: "Cada una comunica por separado. Revisa que la suma de todas cuadre con tus declaraciones." });
  return out;
}

/* ---------- Representante fiscal ---------- */

export type FiscalRepInput = {
  /** Dónde está establecida la empresa que vende. */
  establishment: "ES" | "EU" | "AGREEMENT" | "NON_EU";
  /** Países donde necesita número de IVA. */
  targets: string[];
};

/**
 * Códigos y etiquetas de las opciones de estas herramientas: una sola fuente para la interfaz (quick-tools.tsx, tool-runner.tsx)
 * y para los esquemas de entrada (inputs.ts). Una prueba comprueba que cubren todos los valores de los tipos.
 */
export const fiscalRepEstablishments = [
  { code: "ES", label: "España" },
  { code: "EU", label: "Otro país de la UE" },
  { code: "AGREEMENT", label: "Fuera de la UE con acuerdo (p. ej. Reino Unido, Noruega)" },
  { code: "NON_EU", label: "Fuera de la UE (China, EE. UU., otros)" },
] as const satisfies readonly { code: FiscalRepInput["establishment"]; label: string }[];

/** Países en los que la herramienta pregunta por número de IVA (España, UE principales, Reino Unido, Suiza y Noruega). */
export const fiscalRepTargets = [
  { code: "ES", label: "España" },
  { code: "DE", label: "Alemania" },
  { code: "FR", label: "Francia" },
  { code: "IT", label: "Italia" },
  { code: "NL", label: "Países Bajos" },
  { code: "PL", label: "Polonia" },
  { code: "BE", label: "Bélgica" },
  { code: "PT", label: "Portugal" },
  { code: "GB", label: "Reino Unido" },
  { code: "CH", label: "Suiza" },
  { code: "NO", label: "Noruega" },
] as const;

/** Tramos de venta a distancia en la UE de `Answers.crossBorderB2C`. */
export const crossBorderOptions = [
  { code: "none", label: "No vendo a otros países" },
  { code: "lt10k", label: "Hasta 10.000 €" },
  { code: "gt10k", label: "Más de 10.000 €" },
  { code: "unknown", label: "No lo sé" },
] as const satisfies readonly { code: Answers["crossBorderB2C"]; label: string }[];

export function evaluateFiscalRep(a: FiscalRepInput): QuickFinding[] {
  const out: QuickFinding[] = [];
  if (!a.targets.length) return [{ id: "frep-pick-country", level: "review", title: "Elige al menos un país", text: "Marca los países donde tienes stock, haces ventas locales o te ha pedido el alta un marketplace." }];
  if (a.establishment === "ES" || a.establishment === "EU") {
    out.push({
      id: "frep-eu-no-rep",
      level: "not_applicable",
      title: "Como empresa de la UE, por regla general no necesitas representante fiscal",
      text: "La Directiva del IVA solo permite exigirlo a empresas establecidas fuera de la UE. Te registras directamente en cada país, aunque en la práctica suele hacer falta un gestor local o un agente que presente por ti.",
    });
    if (a.establishment === "ES" && a.targets.includes("ES"))
      out.push({ id: "frep-home-es", level: "not_applicable", title: "España es tu país", text: "Tus obligaciones en España las cumples con tu NIF español." });
    const special = a.targets.filter((t) => t === "GB" || t === "NO" || t === "CH");
    if (special.length)
      out.push({ id: "frep-non-eu-targets", level: "possible", title: "Países fuera de la UE", text: "En Reino Unido, Noruega o Suiza rigen sus propias normas. Algunos exigen representante o agente a las empresas no establecidas. Hay que revisarlo país por país." });
    return out;
  }
  const euTargets = a.targets.filter((t) => !["GB", "NO", "CH"].includes(t));
  if (a.establishment === "AGREEMENT") {
    out.push({
      id: "frep-agreement",
      level: "review",
      title: "Depende del acuerdo de asistencia mutua",
      text: "Varios Estados, entre ellos España, no exigen representante a empresas de países con instrumentos de asistencia mutua equivalentes a los de la UE. Hay que comprobar el acuerdo de tu país con cada Estado donde te registras.",
      link: "/servicios/representacion-fiscal/",
    });
  } else {
    out.push({
      id: euTargets.includes("ES") ? "frep-required-es" : "frep-required-other",
      level: "identified",
      title: euTargets.includes("ES") ? "En España necesitas representante fiscal" : "Lo más probable es que necesites representante fiscal",
      text: "La empresa no está establecida en la UE ni en un país con asistencia mutua. España y la mayoría de Estados exigen nombrar un representante que responde ante Hacienda del IVA.",
      link: "/servicios/representacion-fiscal/",
    });
  }
  if (euTargets.length > 1)
    out.push({ id: "frep-per-country", params: { count: euTargets.length }, level: "review", title: `Revisión por país (${euTargets.length})`, text: "Cada Estado decide si exige representante y si responde solidariamente. Algunos piden además una garantía." });
  out.push({ id: "frep-oss-ioss", level: "possible", title: "IOSS y OSS de no establecidos", text: "Para el IOSS, una empresa de fuera de la UE necesita un intermediario establecido en la UE, salvo excepciones por acuerdo." });
  return out;
}

/* ---------- Margen en marketplace ---------- */

export type MarginInput = {
  gross: number;
  vatRate: number;
  cost: number;
  commissionPct: number;
  fixedFee: number;
  shipping: number;
  ads: number;
  /** La comisión se calcula sobre el precio con IVA (lo habitual en Amazon) o sin IVA. */
  commissionOnGross: boolean;
};

export type MarginResult = { net: number; vat: number; commission: number; costs: number; profit: number; marginPct: number; roiPct: number | null };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function marginCalc(a: MarginInput): MarginResult | null {
  const nums = [a.gross, a.vatRate, a.cost, a.commissionPct, a.fixedFee, a.shipping, a.ads];
  if (nums.some((n) => !Number.isFinite(n) || n < 0) || a.gross <= 0 || a.vatRate > 30 || a.commissionPct > 100) return null;
  const net = a.gross / (1 + a.vatRate / 100);
  const vat = a.gross - net;
  const commission = ((a.commissionOnGross ? a.gross : net) * a.commissionPct) / 100;
  const costs = a.cost + commission + a.fixedFee + a.shipping + a.ads;
  const profit = net - costs;
  return { net: r2(net), vat: r2(vat), commission: r2(commission), costs: r2(costs), profit: r2(profit), marginPct: r2((profit / net) * 100), roiPct: a.cost > 0 ? r2((profit / a.cost) * 100) : null };
}

/* ---------- Etiquetado y marcado CE ---------- */

export const labellingCategories = [
  { code: "electric", label: "Aparatos eléctricos o electrónicos" },
  { code: "radio", label: "Con wifi, Bluetooth u otra radio" },
  { code: "battery", label: "Llevan pilas o baterías" },
  { code: "toy", label: "Juguetes (menores de 14 años)" },
  { code: "cosmetic", label: "Cosméticos" },
  { code: "textile", label: "Textil y calzado" },
  { code: "ppe", label: "Equipos de protección individual" },
  { code: "machine", label: "Máquinas y herramientas eléctricas" },
  { code: "other", label: "Otro producto de consumo" },
] as const;
export type LabellingCategory = (typeof labellingCategories)[number]["code"];
export type Role = "manufacturer" | "importer" | "distributor";

export const labellingRoles = [
  { code: "manufacturer", label: "Fabricante o marca propia" },
  { code: "importer", label: "Importo de fuera de la UE" },
  { code: "distributor", label: "Revendo producto de la UE" },
] as const satisfies readonly { code: Role; label: string }[];

const eurlex = (celex: string) => `https://eur-lex.europa.eu/legal-content/ES/TXT/?uri=CELEX:${celex}`;

export type LabellingRule = { id: string; title: string; ce: boolean; text: string; source: { label: string; url: string } };

const rules: Record<LabellingCategory, LabellingRule[]> = {
  electric: [
    { id: "rule-lvd", title: "Baja tensión (Directiva 2014/35/UE)", ce: true, text: "Aparatos entre 50 y 1.000 V en alterna. Exige evaluación de conformidad, declaración UE y marcado CE.", source: { label: "Directiva 2014/35/UE (EUR-Lex)", url: eurlex("32014L0035") } },
    { id: "rule-emc", title: "Compatibilidad electromagnética (Directiva 2014/30/UE)", ce: true, text: "Casi todos los aparatos electrónicos.", source: { label: "Directiva 2014/30/UE (EUR-Lex)", url: eurlex("32014L0030") } },
    { id: "rule-rohs", title: "Sustancias peligrosas RoHS (Directiva 2011/65/UE)", ce: true, text: "Límites de plomo, mercurio, cadmio y otras sustancias. Forma parte del marcado CE.", source: { label: "Directiva 2011/65/UE (EUR-Lex)", url: eurlex("32011L0065") } },
    { id: "rule-weee", title: "Contenedor tachado y registro RAEE", ce: false, text: "Símbolo del contenedor tachado y registro como productor de aparatos en cada país donde vendes.", source: { label: "Directiva 2012/19/UE (EUR-Lex)", url: eurlex("32012L0019") } },
  ],
  radio: [{ id: "rule-red", title: "Equipos radioeléctricos (Directiva 2014/53/UE)", ce: true, text: "Sustituye a baja tensión y compatibilidad electromagnética para estos equipos. Desde 2025 incluye requisitos de ciberseguridad para muchos aparatos conectados.", source: { label: "Directiva 2014/53/UE (EUR-Lex)", url: eurlex("32014L0053") } }],
  battery: [{ id: "rule-battery", title: "Pilas y baterías (Reglamento (UE) 2023/1542)", ce: false, text: "Etiquetado con el contenedor tachado, composición y capacidad; registro de productor de pilas. El marcado CE de baterías se va aplicando por fases.", source: { label: "Reglamento (UE) 2023/1542 (EUR-Lex)", url: eurlex("32023R1542") } }],
  toy: [{ id: "rule-toy-safety", title: "Seguridad de los juguetes", ce: true, text: "Marcado CE, advertencias en la lengua del país y trazabilidad. El nuevo reglamento de juguetes sustituirá a la Directiva 2009/48/CE con un pasaporte digital del producto.", source: { label: "Directiva 2009/48/CE (EUR-Lex)", url: eurlex("32009L0048") } }],
  cosmetic: [{ id: "rule-cosmetics", title: "Cosméticos (Reglamento (CE) 1223/2009)", ce: false, text: "Sin marcado CE. Exige persona responsable en la UE, notificación en el portal CPNP, expediente de información y etiquetado en español.", source: { label: "Reglamento (CE) 1223/2009 (EUR-Lex)", url: eurlex("32009R1223") } }],
  textile: [{ id: "rule-textile", title: "Etiquetado textil (Reglamento (UE) 1007/2011)", ce: false, text: "Sin marcado CE. Composición de fibras con los nombres del reglamento y en la lengua del país. El calzado tiene su propio etiquetado de materiales.", source: { label: "Reglamento (UE) 1007/2011 (EUR-Lex)", url: eurlex("32011R1007") } }],
  ppe: [{ id: "rule-ppe", title: "Equipos de protección individual (Reglamento (UE) 2016/425)", ce: true, text: "Marcado CE y, según la categoría, intervención de un organismo notificado.", source: { label: "Reglamento (UE) 2016/425 (EUR-Lex)", url: eurlex("32016R0425") } }],
  machine: [{ id: "rule-machinery", title: "Máquinas (Reglamento (UE) 2023/1230)", ce: true, text: "Sustituye a la Directiva de máquinas a partir del 20 de enero de 2027. Hasta entonces se aplica la Directiva 2006/42/CE.", source: { label: "Reglamento (UE) 2023/1230 (EUR-Lex)", url: eurlex("32023R1230") } }],
  other: [],
};

export function evaluateLabelling(role: Role, cats: LabellingCategory[]): { findings: QuickFinding[]; rules: LabellingRule[] } {
  const selected = [...new Set(cats)];
  const list = selected.flatMap((c) => rules[c]);
  const findings: QuickFinding[] = [];
  const ce = list.some((r) => r.ce);
  findings.push(
    ce
      ? { id: "lab-ce", level: "identified", title: "Tu producto necesita marcado CE", text: "Antes de venderlo tiene que haber evaluación de conformidad, expediente técnico y declaración UE de conformidad firmada por el fabricante." }
      : { id: "lab-no-ce", level: "not_applicable", title: "En principio no lleva marcado CE", text: "No por eso queda libre de requisitos: tiene que ser seguro (GPSR) y cumplir su normativa de etiquetado." },
  );
  findings.push({
    id: "lab-gpsr",
    level: "identified",
    title: "Seguridad general del producto (GPSR)",
    text: "Nombre y dirección postal del fabricante y, si está fuera de la UE, del operador responsable en la UE; identificación del producto, advertencias en español y ficha online con esos datos.",
    link: "/servicios/gpsr-seguridad-productos/",
  });
  if (role === "importer")
    findings.push({ id: "lab-importer", level: "identified", title: "Como importador", text: "Compruebas que el fabricante hizo la evaluación, conservas la declaración UE 10 años y pones tu nombre y dirección en el producto o en el envase." });
  if (role === "distributor")
    findings.push({ id: "lab-distributor", level: "possible", title: "Como distribuidor", text: "Verificas que el producto lleva el marcado y la documentación exigidos antes de venderlo. Si lo vendes con tu marca, pasas a ser fabricante." });
  if (role === "manufacturer")
    findings.push({ id: "lab-manufacturer", level: "identified", title: "Como fabricante", text: "Haces o encargas la evaluación de conformidad, preparas el expediente técnico y firmas la declaración UE. Si vendes con tu marca un producto fabricado por otro, el fabricante a efectos legales eres tú." });
  findings.push({ id: "lab-spanish", level: "review", title: "Etiquetado en español", text: "Los datos obligatorios, instrucciones y advertencias tienen que ir al menos en castellano para venderse en España (Real Decreto 1468/1988)." });
  return { findings, rules: list };
}
