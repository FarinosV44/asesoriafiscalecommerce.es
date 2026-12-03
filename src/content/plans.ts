import { feesByIntent, formatFee, type Fee } from "./fees";

/**
 * Planes de la plataforma (D-055, D-057; docs/APP-DESIGN.md §3). Fuente única de nombres, precios y resumen de funciones
 * para las páginas públicas (portada y, cuando exista, /planes/). Los derechos y límites reales los resuelve el módulo de
 * facturación (U7); esto es lo que se enseña al visitante.
 *
 * - Identificadores de plan en código y SQL: `free`, `control`, `empresa` (D-055). «Gestión» NO es una suscripción: es el
 *   nivel de servicio con asesor, con los honorarios de `fees.ts`/`prices.ts`, y se muestra como una columna más.
 * - Honestidad (D-057, regla `built`): cada función lleva la fase en la que llega. Con la plataforma cerrada todo sale «En
 *   preparación»; abierta, las de la Fase 1 salen como incluidas y las demás como «Próximamente». Nada se marca incluido
 *   antes de existir.
 * - Importes: Control 19 €/mes o 190 €/año sin IVA (D-055). El de Gestión se lee de `fees.ts`; aquí no se escribe ninguno.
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

export type PlanFeature = { label: string; phase: Phase };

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
  price: PlanPrice;
  /** Resumen para la portada (la tabla completa irá en /planes/). */
  features: PlanFeature[];
  /** Plan de autoservicio (se contrata en la plataforma) o servicio con asesor (se contrata con hoja de encargo). */
  mode: "self-service" | "service";
};

/** Precio de Control (D-055). Único sitio donde se escriben estos importes. */
export const CONTROL_PRICE = { monthly: 19, yearly: 190 } as const;

/** Cuota de gestión recurrente por país: la misma entrada que usa /tarifas/ (prices.ts, «Gestión recurrente por país»). */
const managementFee = feesByIntent.vat?.[2];
if (!managementFee) throw new Error("fees.ts: falta la cuota de gestión recurrente de IVA (vat[2])");

export const plans: readonly PlanTier[] = [
  {
    id: "free",
    name: "Gratis",
    audience: "Para ver qué te toca en cada país y no perder un plazo.",
    price: { kind: "free" },
    mode: "self-service",
    features: [
      { label: "Estado por país según tus datos", phase: 1 },
      { label: "Países y registros", phase: 1 },
      { label: "Calendario de plazos con descarga .ics", phase: 1 },
      { label: "Contador del umbral OSS", phase: 1 },
      { label: "Documentos con fecha de caducidad", phase: 1 },
    ],
  },
  {
    id: "control",
    name: "Control",
    audience: "Para quien lleva su cumplimiento o trabaja con otro proveedor.",
    price: { kind: "subscription", monthly: CONTROL_PRICE.monthly, yearly: CONTROL_PRICE.yearly, currency: "EUR", vatIncluded: false },
    mode: "self-service",
    features: [
      { label: "Todo lo del plan Gratis", phase: 1 },
      { label: "Ficha de cumplimiento exportable", phase: 1 },
      { label: "Importación de ventas en CSV", phase: 1 },
      { label: "Hasta 2 empresas", phase: 1 },
      { label: "Hasta 3 usuarios", phase: 2 },
      { label: "CSV de Amazon y Shopify", phase: 2 },
      { label: "Estimación de IVA por país", phase: 2 },
      { label: "Fichas EPR y GPSR de producto", phase: 2 },
      { label: "Avisos por correo", phase: 2 },
    ],
  },
  {
    id: "gestion",
    name: "Gestión",
    audience: "Con asesor: altas, declaraciones y representación.",
    price: { kind: "fees", fee: managementFee, feeLabel: "gestión recurrente por país" },
    mode: "service",
    features: [
      { label: "Altas, declaraciones y representación con hoja de encargo", phase: 0 },
      { label: "Plan Control incluido mientras dure el encargo", phase: 1 },
      { label: "Encargos, expedientes y persona de contacto en tu cuenta", phase: 1 },
      { label: "Declaraciones con tu aprobación", phase: 2 },
      { label: "Cartas de la Administración, resumidas", phase: 2 },
    ],
  },
  {
    id: "empresa",
    name: "Empresa",
    audience: "Para grupos, agencias y empresas con varias sociedades.",
    price: { kind: "quote" },
    mode: "service",
    features: [
      { label: "Empresas y usuarios a medida", phase: 2 },
      { label: "API o MCP privado", phase: 3 },
    ],
  },
];

export function getPlan(id: PlanTierId): PlanTier {
  const p = plans.find((x) => x.id === id);
  if (!p) throw new Error(`Plan desconocido: ${id}`);
  return p;
}

const eur = (n: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n);

/** Precio en una línea («19 €/mes», «0 €», «desde 119 €/mes + IVA», «A medida») y su detalle. */
export function planPriceText(p: PlanTier): { amount: string; detail: string } {
  switch (p.price.kind) {
    case "free":
      return { amount: eur(0), detail: "Plan de entrada de la plataforma" };
    case "subscription":
      return { amount: `${eur(p.price.monthly)}/mes`, detail: `o ${eur(p.price.yearly)}/año. Precios sin IVA.` };
    case "fees":
      // «desde 119 €/mes + IVA» → «desde 119 €/mes»: la tarjeta ya dice «sin IVA» en el detalle.
      return { amount: formatFee(p.price.fee, "es").replace(/\s*\+ IVA$/, ""), detail: `Sin IVA. Cuota de ${p.price.feeLabel}; altas y declaraciones, según tarifas.` };
    case "quote":
      return { amount: "A medida", detail: "Presupuesto según empresas, países y usuarios" };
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
