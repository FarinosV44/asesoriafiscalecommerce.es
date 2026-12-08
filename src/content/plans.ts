import { formatFee, type Fee } from "./fees";
import { FEATURE_BUILT } from "./feature-build";
import { pricesByEsSlug } from "./prices";

/**
 * Planes de la plataforma (D-063, D-065; docs/APP-DESIGN.md §3). Fuente única de nombres, precios y resumen de funciones
 * para las páginas públicas (portada española, portada inglesa /en/ y, cuando exista, /planes/). Cada texto lleva su versión
 * inglesa al lado (`en`) para que las dos portadas no se separen. Los derechos y límites reales los resuelve el módulo de
 * facturación (U7); esto es lo que se enseña al visitante.
 *
 * - Identificadores de plan en código y SQL: `free`, `control`, `empresa` (D-063). «Gestión» NO es una suscripción: es el
 *   nivel de servicio con asesor, con los honorarios de `fees.ts`/`prices.ts`, y se muestra como una columna más.
 * - Sin marcas por función (D-069): el visitante no ve «Próximamente» en ningún sitio. Todo lo que se anuncia estará construido
 *   antes del lanzamiento y lo garantiza la puerta de lanzamiento (`npm run release:gate`, `feature-build.ts`). Lo que sí
 *   se dice es el estado de TODA la plataforma: cerrada, los planes de la plataforma salen «En preparación».
 * - Importes: Control 29 €/mes o 290 €/año sin IVA (D-070). El de Gestión es la cuota «Gestión recurrente por país» de
 *   `prices.ts` (la misma de /tarifas/), elegida por su nombre y comprobada como mensual.
 */
export type PlanId = "free" | "control" | "empresa";
export type PlanTierId = PlanId | "gestion";

export const PLAN_IDS: readonly PlanId[] = ["free", "control", "empresa"];
export const PLAN_TIER_ORDER: readonly PlanTierId[] = ["free", "control", "gestion", "empresa"];

export type PlanLocale = "es" | "en";

/**
 * Función anunciada en una tarjeta. `id` (plan.función) enlaza con `FEATURE_BUILT`: `built` solo alimenta la puerta de
 * lanzamiento, no se enseña (D-069).
 */
export type PlanFeature = { id: string; label: string; en: string; built: boolean };

const feature = (id: string, label: string, en: string): PlanFeature => ({ id, label, en, built: FEATURE_BUILT[id] === true });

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

/** Precio de Control (D-063, D-070: 29 €/mes o 290 €/año sin IVA). Único sitio donde se escriben estos importes. */
export const CONTROL_PRICE = { monthly: 29, yearly: 290 } as const;

/** Cuota de gestión recurrente por país: la misma entrada que usa /tarifas/ (prices.ts, «Gestión recurrente por país»). */
export const MANAGEMENT_FEE_LABEL = "Gestión recurrente por país";
const managementFee = pricesByEsSlug["iva-internacional"]?.find((i) => i.label === MANAGEMENT_FEE_LABEL)?.fee;
if (!managementFee || managementFee.unit !== "month") throw new Error(`prices.ts: falta «${MANAGEMENT_FEE_LABEL}» con cuota mensual en iva-internacional`);

/**
 * Contenido de las tarjetas fijado por el propietario (D-068): nombres, importes, subtítulos y funciones de los cuatro planes.
 * Cada función lleva su estado de construcción (`FEATURE_BUILT`) solo para la puerta de lanzamiento (D-069).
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
      feature("free.diagnosis", "Diagnóstico de cumplimiento", "Compliance check"),
      feature("free.calendar", "Calendario de obligaciones", "Compliance calendar"),
      feature("free.registrations", "Países y registros fiscales", "Countries and tax registrations"),
      feature("free.oss-counter", "Contador OSS manual", "OSS threshold tracker (manual)"),
    ],
  },
  {
    id: "control",
    name: "Control",
    audience: "Cumplimiento autogestionado",
    en: { name: "Control", audience: "Self-managed compliance" },
    price: { kind: "subscription", monthly: CONTROL_PRICE.monthly, yearly: CONTROL_PRICE.yearly, currency: "EUR", vatIncluded: false },
    mode: "platform",
    features: [
      feature("control.everything-in-free", "Todo lo incluido en Gratis", "Everything in Free"),
      feature("control.import", "Importación Amazon y Shopify", "Amazon and Shopify import"),
      feature("control.vat-estimate", "Estimación de IVA por país", "VAT estimate by country"),
      feature("control.epr-gpsr", "Control EPR y GPSR", "EPR and GPSR tracking"),
      feature("control.reports", "Informes exportables", "Exportable reports"),
      feature("control.vies-watch", "Vigilancia de números de IVA en VIES", "VIES monitoring of VAT numbers"),
      feature("control.seats", "Hasta 3 usuarios", "Up to 3 users"),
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
      feature("gestion.control-included", "Plan Control incluido en los encargos con app", "Control plan included when your engagement covers the app"),
      feature("gestion.adviser", "Asesor especializado", "Specialist adviser"),
      feature("gestion.obligations", "Gestión de obligaciones contratadas", "Filings and obligations you engage us for"),
      feature("gestion.registrations", "Registros y declaraciones contratados", "Registrations and returns you engage us for"),
      feature("gestion.registration-tracker", "Seguimiento del alta fase a fase", "Step-by-step registration tracker"),
      feature("gestion.representation", "Representación fiscal según encargo", "Fiscal representation, where engaged"),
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
      feature("empresa.multinational", "Gestión multinacional", "Multi-country management"),
      feature("empresa.multi-company", "Múltiples sociedades", "Multiple companies"),
      // Servicio a presupuesto: se presta ya, sin depender de que abra la plataforma.
      feature("empresa.integrations", "Integraciones personalizadas", "Custom integrations"),
      feature("empresa.contact", "Interlocutor dedicado", "Dedicated account manager"),
      feature("empresa.quote", "Presupuesto individualizado", "Custom quote"),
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

/** Precio en una línea («29 €/mes», «0 €», «desde 119 €/mes», «A medida») y su detalle; todo sin IVA. */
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
        amount: en ? "Priced per country" : "Según país",
        detail: en
          ? `Management fee ${fee} per country. Excluding VAT; registrations and returns at published fees.`
          : `Cuota de gestión ${fee} por país. Sin IVA; altas y declaraciones, según tarifas.`,
      };
    }
    case "quote":
      return en ? { amount: "Tailored", detail: "Quoted on companies, countries and users" } : { amount: "A medida", detail: "Presupuesto según empresas, países y usuarios" };
  }
}

/** Módulos del área privada que se presentan en la portada (pestañas de la Fase 1, docs/APP-DESIGN.md §1.1). `built`: solo para la puerta de lanzamiento (D-069). */
export type PlatformModule = { id: string; name: string; text: string; icon: "globe" | "calendar" | "chart" | "folder" | "briefcase"; built: boolean };

const built = (id: string): boolean => FEATURE_BUILT[`module.${id}`] === true;

export const platformModules: readonly PlatformModule[] = [
  {
    id: "paises",
    name: "Países y registros",
    text: "NIF-IVA, OSS e IOSS, EORI, números EPR y persona responsable GPSR de cada país, con su estado y quién lo lleva. La ficha se exporta para el marketplace o para tu equipo.",
    icon: "globe",
    built: built("paises"),
  },
  {
    id: "calendario",
    name: "Calendario",
    text: "Plazos de OSS, IOSS, 349, Intrastat y del IVA español de empresas no establecidas, según tus registros. Se descarga en .ics.",
    icon: "calendar",
    built: built("calendario"),
  },
  {
    id: "umbral",
    name: "Umbral OSS",
    text: "Tus ventas a distancia en la UE frente al umbral de 10.000 €, mes a mes y por país de destino.",
    icon: "chart",
    built: built("umbral"),
  },
  {
    id: "documentos",
    name: "Documentos",
    text: "Certificados de alta, mandatos y justificantes en un solo sitio, con la fecha de caducidad a la vista.",
    icon: "folder",
    built: built("documentos"),
  },
  {
    id: "servicios",
    name: "Servicios y encargos",
    text: "Pide presupuesto, sigue tus expedientes y escribe a tu contacto en ECC sin cambiar de herramienta.",
    icon: "briefcase",
    built: built("servicios"),
  },
];
