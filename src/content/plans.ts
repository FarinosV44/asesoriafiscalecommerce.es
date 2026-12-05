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

/** Límites de plan que enseña la tabla de /planes/ (los de src/content/plan-limits.ts salvo `apiPrivate`). */
export type LimitRowId = "entities" | "seats" | "storageMb" | "importsPerMonth";

/**
 * `limit`: la función del plan es la que da ese límite. La tabla de límites de /planes/ toma de aquí la fase (`limitPhase`): si la
 * función no existe aún, la fila no enseña ninguna cifra (docs/APP-DESIGN.md §3.5).
 */
export type PlanFeature = { label: string; en: string; phase: Phase; limit?: LimitRowId };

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

/**
 * Contenido de las tarjetas fijado por el propietario (D-067): nombres, importes, subtítulos y funciones de los cuatro planes.
 * La fase de cada función sigue mandando: lo que no existe sale «Próximamente», nunca con tic (D-065).
 */
export const plans: readonly PlanTier[] = [
  {
    id: "free",
    name: "Gratis",
    audience: "Para empezar",
    en: { name: "Free", audience: "To get started" },
    price: { kind: "free" },
    mode: "platform",
    features: [
      { label: "Diagnóstico de cumplimiento", en: "Compliance diagnosis", phase: 1 },
      { label: "Calendario de obligaciones", en: "Calendar of obligations", phase: 1 },
      { label: "Países y registros fiscales", en: "Countries and tax registrations", phase: 1 },
      { label: "Contador OSS manual", en: "Manual OSS counter", phase: 1 },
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
      { label: "Todo lo incluido en Gratis", en: "Everything included in Free", phase: 1 },
      { label: "Importación Amazon y Shopify", en: "Amazon and Shopify import", phase: 2, limit: "importsPerMonth" },
      { label: "Estimación de IVA por país", en: "VAT estimate by country", phase: 2 },
      { label: "Control EPR y GPSR", en: "EPR and GPSR control", phase: 2 },
      { label: "Informes exportables", en: "Exportable reports", phase: 2 },
      { label: "Hasta 3 usuarios", en: "Up to 3 users", phase: 2, limit: "seats" },
    ],
  },
  {
    id: "gestion",
    name: "Gestión",
    audience: "Software + servicios profesionales",
    en: { name: "Managed", audience: "Software + professional services" },
    price: { kind: "fees", fee: managementFee, feeLabel: MANAGEMENT_FEE_LABEL.toLowerCase() },
    mode: "service",
    features: [
      { label: "Plan Control incluido en los encargos que incluyen la app", en: "Control plan included in engagements that include the app", phase: 1 },
      { label: "Asesor especializado", en: "Specialist adviser", phase: 0 },
      { label: "Gestión de obligaciones contratadas", en: "Management of the obligations you hire us for", phase: 0 },
      { label: "Registros y declaraciones contratados", en: "Registrations and returns you hire us for", phase: 0 },
      { label: "Representación fiscal según encargo", en: "Tax representation, subject to the engagement", phase: 0 },
    ],
  },
  {
    id: "empresa",
    name: "Empresa",
    audience: "Soluciones corporativas",
    en: { name: "Enterprise", audience: "Corporate solutions" },
    price: { kind: "quote" },
    mode: "platform",
    features: [
      { label: "Gestión multinacional", en: "Multinational management", phase: 1 },
      { label: "Múltiples sociedades", en: "Multiple companies", phase: 1, limit: "entities" },
      { label: "Integraciones personalizadas", en: "Custom integrations", phase: 3 },
      { label: "Interlocutor dedicado", en: "Dedicated contact", phase: 1 },
      { label: "Presupuesto individualizado", en: "Individual quote", phase: 0 },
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
      return { amount: eur(0, l), detail: en ? "Forever" : "Para siempre" };
    case "subscription":
      return en
        ? { amount: `${eur(p.price.monthly, l)}/month`, detail: `or ${eur(p.price.yearly, l)}/year. Prices exclude VAT.` }
        : { amount: `${eur(p.price.monthly, l)}/mes`, detail: `o ${eur(p.price.yearly, l)}/año. Precios sin IVA.` };
    case "fees": {
      // El importe de la tarjeta es «Según país»; la cuota mensual, de prices.ts («desde 119 €/mes + IVA» → sin el IVA: el detalle ya lo dice).
      const fee = formatFee(p.price.fee, l).replace(/\s*\+ (IVA|VAT)$/, "");
      return {
        amount: en ? "Depends on country" : "Según país",
        detail: en
          ? `Management fee ${fee} per country. Excluding VAT; registrations and returns at published fees.`
          : `Cuota de gestión ${fee} por país. Sin IVA; altas y declaraciones, según tarifas.`,
      };
    }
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

/**
 * Fase en la que existe la función que da un límite: la mayor de las funciones marcadas con él (la fila entera de la tabla
 * de límites depende de que exista). Sin función marcada, error: un límite nuevo no debe enseñarse sin decir qué lo respalda.
 */
export function limitPhase(key: LimitRowId): Phase {
  const phases = [...plans.flatMap((p) => p.features), ...platformModules].filter((f) => f.limit === key).map((f) => f.phase);
  if (phases.length === 0) throw new Error(`plans.ts: ninguna función de plan ni módulo marca el límite «${key}»`);
  return Math.max(...phases) as Phase;
}

/** Módulos del área privada que se presentan en la portada (pestañas de la Fase 1, docs/APP-DESIGN.md §1.1). */
export type PlatformModule = { id: string; name: string; text: string; icon: "globe" | "calendar" | "chart" | "folder" | "briefcase"; phase: Phase; limit?: LimitRowId };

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
    limit: "storageMb",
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
  soon: "Coming soon",
};
