import { formatFee, type Fee } from "./fees";
import { pricesByEsSlug } from "./prices";

/**
 * Planes de la plataforma (D-063, D-065; docs/APP-DESIGN.md §3). Fuente única de nombres, precios y resumen de funciones
 * para las páginas públicas (portada española, portada inglesa /en/ y, cuando exista, /planes/). Cada texto lleva su versión
 * inglesa al lado (`en`) para que las dos portadas no se separen. Los derechos y límites reales los resuelve el módulo de
 * facturación (U7); esto es lo que se enseña al visitante.
 *
 * - Identificadores de plan en código y SQL: `free`, `control`, `empresa` (D-063). «Gestión» NO es una suscripción: es el
 *   nivel de servicio con asesor, con los honorarios de `fees.ts`/`prices.ts`, y se muestra como una columna más.
 * - Honestidad (D-065): cada función lleva la fase en la que llega. Con la plataforma cerrada todo lo de la plataforma sale
 *   «En preparación»; abierta, lo de la Fase 1 sale incluido y lo demás «Próximamente». Nada lleva tic antes de existir.
 * - Importes: Control 19 €/mes o 190 €/año sin IVA (D-063). El de Gestión es la cuota «Gestión recurrente por país» de
 *   `prices.ts` (la misma de /tarifas/), elegida por su nombre y comprobada como mensual.
 */
export type PlanId = "free" | "control" | "empresa";
export type PlanTierId = PlanId | "gestion";

export const PLAN_IDS: readonly PlanId[] = ["free", "control", "empresa"];
export const PLAN_TIER_ORDER: readonly PlanTierId[] = ["free", "control", "gestion", "empresa"];

/**
 * Fase de la plataforma en la que llega cada función (docs/APP-DESIGN.md §1.2–1.4 y §3.5). `0` = servicio que ya se presta
 * hoy fuera de la plataforma (con hoja de encargo), así que no depende de que abra.
 */
export type Phase = 0 | 1 | 2 | 3;

export type PlanLocale = "es" | "en";

export type PlanFeature = { label: string; en: string; phase: Phase };

export type PlanPrice =
  | { kind: "free" }
  | { kind: "subscription"; monthly: number; yearly: number; currency: "EUR"; vatIncluded: false }
  | { kind: "fees"; fee: Fee; feeLabel: string }
  | { kind: "quote" };

export type PlanTier = {
  id: PlanTierId;
  name: string;
  /** Para quién es, en una línea. */
  audience: string;
  en: { name: string; audience: string };
  price: PlanPrice;
  /** Resumen para la portada (la tabla completa irá en /planes/). */
  features: PlanFeature[];
  /** Plan de la plataforma (Gratis, Control, Empresa: se contrata cuando abra) o servicio con asesor (Gestión: hoja de encargo). */
  mode: "platform" | "service";
};

/** Precio de Control (D-063). Único sitio donde se escriben estos importes. */
export const CONTROL_PRICE = { monthly: 19, yearly: 190 } as const;

/** Cuota de gestión recurrente por país: la misma entrada que usa /tarifas/ (prices.ts, «Gestión recurrente por país»). */
export const MANAGEMENT_FEE_LABEL = "Gestión recurrente por país";
const managementFee = pricesByEsSlug["iva-internacional"]?.find((i) => i.label === MANAGEMENT_FEE_LABEL)?.fee;
if (!managementFee || managementFee.unit !== "month") throw new Error(`prices.ts: falta «${MANAGEMENT_FEE_LABEL}» con cuota mensual en iva-internacional`);

export const plans: readonly PlanTier[] = [
  {
    id: "free",
    name: "Gratis",
    audience: "Para ver qué te toca en cada país y no perder un plazo.",
    en: { name: "Free", audience: "See what applies to you in each country and never miss a deadline." },
    price: { kind: "free" },
    mode: "platform",
    features: [
      { label: "Estado por país según tus datos", en: "Status in each country, from your own data", phase: 1 },
      { label: "Países y registros", en: "Countries and registrations", phase: 1 },
      { label: "Calendario de plazos con descarga .ics", en: "Deadline calendar with .ics download", phase: 1 },
      { label: "Contador del umbral OSS", en: "OSS threshold tracker", phase: 1 },
      { label: "Documentos con fecha de caducidad", en: "Documents with expiry dates", phase: 1 },
    ],
  },
  {
    id: "control",
    name: "Control",
    audience: "Para quien lleva su cumplimiento o trabaja con otro proveedor.",
    en: { name: "Control", audience: "For teams that run their own compliance or work with another provider." },
    price: { kind: "subscription", monthly: CONTROL_PRICE.monthly, yearly: CONTROL_PRICE.yearly, currency: "EUR", vatIncluded: false },
    mode: "platform",
    features: [
      { label: "Todo lo del plan Gratis", en: "Everything in Free", phase: 1 },
      { label: "Ficha de cumplimiento exportable", en: "Exportable compliance sheet", phase: 1 },
      { label: "Importación de ventas en CSV", en: "Sales import from CSV", phase: 1 },
      { label: "Hasta 2 empresas", en: "Up to 2 companies", phase: 1 },
      { label: "Hasta 3 usuarios", en: "Up to 3 users", phase: 2 },
      { label: "CSV de Amazon y Shopify", en: "Amazon and Shopify CSV files", phase: 2 },
      { label: "Estimación de IVA por país", en: "VAT estimate per country", phase: 2 },
      { label: "Fichas EPR y GPSR de producto", en: "EPR and GPSR product sheets", phase: 2 },
      { label: "Avisos por correo", en: "Email reminders", phase: 2 },
    ],
  },
  {
    id: "gestion",
    name: "Gestión",
    audience: "Con asesor: altas, declaraciones y representación.",
    en: { name: "Managed", audience: "With an adviser: registrations, returns and representation." },
    price: { kind: "fees", fee: managementFee, feeLabel: MANAGEMENT_FEE_LABEL.toLowerCase() },
    mode: "service",
    features: [
      { label: "Altas, declaraciones y representación con hoja de encargo", en: "Registrations, returns and representation under a signed engagement letter", phase: 0 },
      { label: "Plan Control incluido mientras dure el encargo", en: "Control plan included for as long as the engagement lasts", phase: 1 },
      { label: "Encargos, expedientes y persona de contacto en tu cuenta", en: "Engagements, case files and your named contact in your account", phase: 1 },
      { label: "Declaraciones con tu aprobación", en: "Returns filed after your approval", phase: 2 },
      { label: "Cartas de la Administración, resumidas", en: "Letters from the tax authorities, summarised", phase: 2 },
    ],
  },
  {
    id: "empresa",
    name: "Empresa",
    audience: "Para grupos, agencias y empresas con varias sociedades.",
    en: { name: "Enterprise", audience: "For groups, agencies and businesses with several companies." },
    price: { kind: "quote" },
    mode: "platform",
    features: [
      { label: "Empresas y usuarios a medida", en: "Companies and users to suit you", phase: 2 },
      { label: "API o MCP privado", en: "Private API or MCP server", phase: 3 },
    ],
  },
];

export function getPlan(id: PlanTierId): PlanTier {
  const p = plans.find((x) => x.id === id);
  if (!p) throw new Error(`Plan desconocido: ${id}`);
  return p;
}

const eur = (n: number, l: PlanLocale) =>
  new Intl.NumberFormat(l === "en" ? "en-IE" : "es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

/** Nombre, público y funciones del plan en el idioma de la página. */
export function planText(p: PlanTier, l: PlanLocale = "es") {
  return l === "en" ? { name: p.en.name, audience: p.en.audience, features: p.features.map((f) => f.en) } : { name: p.name, audience: p.audience, features: p.features.map((f) => f.label) };
}

/** Precio en una línea («19 €/mes», «0 €», «desde 119 €/mes», «A medida») y su detalle; todo sin IVA. */
export function planPriceText(p: PlanTier, l: PlanLocale = "es"): { amount: string; detail: string } {
  const en = l === "en";
  switch (p.price.kind) {
    case "free":
      return { amount: eur(0, l), detail: en ? "The platform's entry plan" : "Plan de entrada de la plataforma" };
    case "subscription":
      return en
        ? { amount: `${eur(p.price.monthly, l)}/month`, detail: `or ${eur(p.price.yearly, l)}/year. Prices exclude VAT.` }
        : { amount: `${eur(p.price.monthly, l)}/mes`, detail: `o ${eur(p.price.yearly, l)}/año. Precios sin IVA.` };
    case "fees":
      // «desde 119 €/mes + IVA» → «desde 119 €/mes»: el detalle ya dice «sin IVA».
      return {
        amount: formatFee(p.price.fee, l).replace(/\s*\+ (IVA|VAT)$/, ""),
        detail: en
          ? "Excluding VAT. Monthly management fee per country; registrations and returns at published fees."
          : `Sin IVA. Cuota de ${p.price.feeLabel}; altas y declaraciones, según tarifas.`,
      };
    case "quote":
      return en ? { amount: "Tailored", detail: "Quoted on companies, countries and users" } : { amount: "A medida", detail: "Presupuesto según empresas, países y usuarios" };
  }
}

export type FeatureStatus = "now" | "available" | "preparing" | "soon";

/**
 * Estado que se enseña de una función. Los servicios con encargo (fase 0) se prestan ya. De la plataforma, con el
 * interruptor apagado nada está disponible; encendido, solo lo de la Fase 1 (lo que se construye para la apertura) y lo
 * demás sale «Próximamente».
 */
export function featureStatus(f: { phase: Phase }, open: boolean): FeatureStatus {
  if (f.phase === 0) return "now";
  if (f.phase > 1) return "soon";
  return open ? "available" : "preparing";
}

/** Módulos del área privada que se presentan en la portada (pestañas de la Fase 1, docs/APP-DESIGN.md §1.1). */
export type PlatformModule = { id: string; name: string; text: string; icon: "globe" | "calendar" | "chart" | "folder" | "briefcase"; phase: Phase };

export const platformModules: readonly PlatformModule[] = [
  {
    id: "paises",
    name: "Países y registros",
    text: "NIF-IVA, OSS e IOSS, EORI, números EPR y persona responsable GPSR de cada país, con su estado y quién lo lleva. La ficha se exporta para el marketplace o para tu equipo.",
    icon: "globe",
    phase: 1,
  },
  {
    id: "calendario",
    name: "Calendario",
    text: "Plazos de OSS, IOSS, 349, Intrastat y del IVA español de empresas no establecidas, según tus registros. Se descarga en .ics.",
    icon: "calendar",
    phase: 1,
  },
  {
    id: "umbral",
    name: "Umbral OSS",
    text: "Tus ventas a distancia en la UE frente al umbral de 10.000 €, mes a mes y por país de destino.",
    icon: "chart",
    phase: 1,
  },
  {
    id: "documentos",
    name: "Documentos",
    text: "Certificados de alta, mandatos y justificantes en un solo sitio, con la fecha de caducidad a la vista.",
    icon: "folder",
    phase: 1,
  },
  {
    id: "servicios",
    name: "Servicios y encargos",
    text: "Pide presupuesto, sigue tus expedientes y escribe a tu contacto en ECC sin cambiar de herramienta.",
    icon: "briefcase",
    phase: 1,
  },
];

export const featureStatusLabel: Record<FeatureStatus, string> = {
  now: "Disponible",
  available: "Incluido",
  preparing: "En preparación",
  soon: "Próximamente",
};

export const featureStatusLabelEn: Record<FeatureStatus, string> = {
  now: "Available",
  available: "Included",
  preparing: "In preparation",
  soon: "Coming later",
};
