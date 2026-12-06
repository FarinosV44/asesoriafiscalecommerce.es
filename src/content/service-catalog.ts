import type { ServiceCode } from "@/content/intl/needs";
import { feesByEsSlug, feesByIntent, formatFee, type Fee } from "./fees";
import type { IntentKey } from "./intl/types";
import { pricesByEsSlug } from "./prices";

/**
 * Catálogo de servicios que se piden desde `/app/servicios/` (unidad D9, D-045, D-062). NO guarda importes: cada servicio apunta a una
 * entrada de `fees.ts` o `prices.ts` (fuente única, D-037, D-040, D-047) y el importe se lee de ahí. Un servicio es de «precio cerrado»
 * (D-045) solo si su honorario es una cifra sin «desde» ni rango; el resto es «presupuesto» y se enseña con su texto publicado.
 * Pedir un servicio abre un expediente; no cobra nada ni lo da por aceptado: el cobro llega con una oferta del equipo (unidad OFFERS).
 *
 * `mode` repite el campo `provider` de la página pública del servicio (una prueba lo comprueba) y `prior` marca los servicios que la
 * matriz jurídica (docs/LEGAL-MATRIX.md, columna A) sujeta a aceptación previa del encargo: estudio del caso, identificación, mandato
 * escrito y cobertura de seguro. Nunca se promete representar ni se ofrece lo que la matriz descarta (intermediario IOSS, representación
 * RAEE o de pilas): esos alcances no aparecen aquí a propósito (una prueba lo fija).
 * Los `id` son contrato: van en `cases.service_id` y serán el `item_id` del cobro (`^[a-z0-9-]{1,60}$`).
 */
export type PlatformText = { en: string; es: string };
export type ServiceMode = "direct" | "collaborator" | "mixed";
export type PriceRef =
  | { source: "prices"; key: string; index: number }
  | { source: "fees-intent"; key: IntentKey; index: number }
  | { source: "fees-es"; key: string; index: number };

export type ServiceArea = "vat" | "oss" | "customs" | "epr" | "product" | "legal" | "refund";

/** Restricción por país de establecimiento de la empresa (`entities.country_of_establishment`). */
export interface Eligibility {
  /** `ES`: solo empresas establecidas en España. `EU`: España u otro Estado de la UE. */
  establishedIn: "ES" | "EU";
  reason: PlatformText;
}

export interface CatalogService {
  id: string;
  area: ServiceArea;
  /** Código del catálogo común (`serviceOptions`): el mismo que `Finding.service` y `?servicio=` de los enlaces (D-051). */
  code: ServiceCode;
  /** Página pública que respalda el servicio (modo y precios). */
  pageSlug: string;
  price: PriceRef;
  title: PlatformText;
  mode: ServiceMode;
  prior: boolean;
  eligibility?: Eligibility;
}

const ONLY_SPAIN: Eligibility = {
  establishedIn: "ES",
  reason: {
    en: "Registration is offered for companies established in Spain. For other companies, ask about it in a general request.",
    es: "La inscripción se ofrece a empresas establecidas en España. Si no es tu caso, consúltalo en una solicitud general.",
  },
};
const EU_ONLY: Eligibility = {
  establishedIn: "EU",
  reason: {
    en: "IOSS registration is offered for companies established in Spain or another EU country. We do not act as an IOSS intermediary.",
    es: "El alta en IOSS se ofrece a empresas establecidas en España o en otro país de la UE. No actuamos como intermediario IOSS.",
  },
};

export const SERVICE_CATALOG: readonly CatalogService[] = [
  { id: "vat-registration", area: "vat", code: "vat", pageSlug: "iva-internacional", price: { source: "prices", key: "iva-internacional", index: 0 }, mode: "mixed", prior: false, title: { en: "VAT number and registration in another EU country", es: "NIF y alta en IVA en otro país de la UE" } },
  { id: "vat-returns", area: "vat", code: "vat", pageSlug: "iva-internacional", price: { source: "prices", key: "iva-internacional", index: 1 }, mode: "mixed", prior: false, title: { en: "Periodic VAT returns in that country", es: "Declaraciones periódicas de IVA en ese país" } },
  { id: "fiscal-representation", area: "vat", code: "rep", pageSlug: "representacion-fiscal", price: { source: "fees-es", key: "representacion-fiscal", index: 0 }, mode: "mixed", prior: true, title: { en: "Tax representation in Spain: VAT number and registration", es: "Representación fiscal en España: NIF y alta" } },
  { id: "oss-registration", area: "oss", code: "oss", pageSlug: "oss-ioss", price: { source: "prices", key: "oss-ioss", index: 0 }, mode: "direct", prior: false, title: { en: "One-Stop Shop (OSS) registration", es: "Alta en la ventanilla única OSS" } },
  { id: "oss-returns", area: "oss", code: "oss", pageSlug: "oss-ioss", price: { source: "prices", key: "oss-ioss", index: 1 }, mode: "direct", prior: false, title: { en: "Quarterly OSS return (form 369)", es: "Declaración OSS trimestral (modelo 369)" } },
  { id: "ioss-registration", area: "oss", code: "oss", pageSlug: "oss-ioss", price: { source: "prices", key: "oss-ioss", index: 2 }, mode: "direct", prior: false, eligibility: EU_ONLY, title: { en: "IOSS registration", es: "Alta en IOSS" } },
  { id: "roi-registration", area: "customs", code: "tax", pageSlug: "intrastat-roi-vies", price: { source: "prices", key: "intrastat-roi-vies", index: 0 }, mode: "direct", prior: false, title: { en: "Registration as an intra-EU operator (ROI)", es: "Alta en el ROI (operador intracomunitario)" } },
  { id: "ec-sales-list", area: "customs", code: "tax", pageSlug: "intrastat-roi-vies", price: { source: "prices", key: "intrastat-roi-vies", index: 1 }, mode: "direct", prior: false, title: { en: "Recapitulative statement (form 349)", es: "Modelo 349" } },
  { id: "intrastat-returns", area: "customs", code: "tax", pageSlug: "intrastat-roi-vies", price: { source: "prices", key: "intrastat-roi-vies", index: 2 }, mode: "direct", prior: false, title: { en: "Monthly Intrastat return", es: "Declaración Intrastat mensual" } },
  { id: "eori-registration", area: "customs", code: "tax", pageSlug: "importaciones-eori", price: { source: "prices", key: "importaciones-eori", index: 0 }, mode: "mixed", prior: false, title: { en: "EORI registration", es: "Alta en el EORI" } },
  { id: "epr-packaging-registration", area: "epr", code: "epr", pageSlug: "epr-registro-envases", price: { source: "prices", key: "epr-registro-envases", index: 0 }, mode: "mixed", prior: true, title: { en: "Packaging producer registration (EPR)", es: "Registro de productor de envases" } },
  { id: "epr-packaging-returns", area: "epr", code: "epr", pageSlug: "epr-registro-envases", price: { source: "prices", key: "epr-registro-envases", index: 2 }, mode: "mixed", prior: true, title: { en: "Packaging returns", es: "Declaraciones de envases" } },
  { id: "epr-authorised-rep", area: "epr", code: "epr", pageSlug: "representante-autorizado-epr", price: { source: "fees-intent", key: "epr-rep", index: 0 }, mode: "direct", prior: true, title: { en: "Authorised representative for packaging EPR: registration", es: "Representante autorizado EPR de envases: alta y registro" } },
  { id: "weee-registration", area: "epr", code: "epr", pageSlug: "raee-aparatos-electricos", price: { source: "prices", key: "raee-aparatos-electricos", index: 0 }, mode: "mixed", prior: false, eligibility: ONLY_SPAIN, title: { en: "Electrical equipment (WEEE) producer registration", es: "Inscripción en el Registro de aparatos eléctricos (RII-AEE)" } },
  { id: "batteries-registration", area: "epr", code: "epr", pageSlug: "pilas-baterias", price: { source: "prices", key: "pilas-baterias", index: 0 }, mode: "mixed", prior: false, eligibility: ONLY_SPAIN, title: { en: "Battery producer registration", es: "Inscripción como productor de pilas y baterías" } },
  { id: "textiles-registration", area: "epr", code: "epr", pageSlug: "epr-textil", price: { source: "prices", key: "epr-textil", index: 0 }, mode: "collaborator", prior: false, title: { en: "Textile producer analysis and registration", es: "Análisis y registro como productor textil" } },
  { id: "gpsr-responsible-person", area: "product", code: "gpsr", pageSlug: "gpsr-seguridad-productos", price: { source: "fees-es", key: "gpsr-seguridad-productos", index: 3 }, mode: "mixed", prior: true, title: { en: "Product safety (GPSR): responsible person in the EU", es: "Seguridad de productos (GPSR): persona responsable en la UE" } },
  { id: "labelling-review", area: "product", code: "gpsr", pageSlug: "etiquetado-marcado-ce", price: { source: "prices", key: "etiquetado-marcado-ce", index: 0 }, mode: "mixed", prior: false, title: { en: "Labelling and CE marking review per product line", es: "Revisión de etiquetado y marcado CE por línea de producto" } },
  { id: "legal-consultation", area: "legal", code: "legal", pageSlug: "abogados-ecommerce", price: { source: "prices", key: "abogados-ecommerce", index: 0 }, mode: "direct", prior: false, title: { en: "Legal consultation with a lawyer (video call)", es: "Consulta jurídica con abogado (videollamada)" } },
  { id: "legal-texts", area: "legal", code: "legal", pageSlug: "abogados-ecommerce", price: { source: "prices", key: "abogados-ecommerce", index: 1 }, mode: "direct", prior: false, title: { en: "Legal texts for an online shop", es: "Textos legales de tienda online" } },
  { id: "contract-review", area: "legal", code: "legal", pageSlug: "abogados-ecommerce", price: { source: "prices", key: "abogados-ecommerce", index: 2 }, mode: "direct", prior: false, title: { en: "Review of a supplier, agency or marketplace contract", es: "Revisión de un contrato con proveedor, agencia o marketplace" } },
  { id: "vat-refund-360", area: "refund", code: "refund", pageSlug: "recuperacion-iva-extranjero", price: { source: "prices", key: "recuperacion-iva-extranjero", index: 0 }, mode: "direct", prior: false, title: { en: "Foreign VAT refund claim (form 360)", es: "Solicitud de devolución de IVA extranjero (modelo 360)" } },
];

/** Petición sin servicio concreto: «Otro / no lo tengo claro». Sin precio. */
export const GENERAL_REQUEST_ID = "general";

export const SERVICE_IDS: readonly string[] = [...SERVICE_CATALOG.map((s) => s.id), GENERAL_REQUEST_ID];

export const AREA_ORDER: readonly ServiceArea[] = ["vat", "oss", "customs", "epr", "product", "legal", "refund"];

export const isServiceId = (v: unknown): v is string => typeof v === "string" && SERVICE_IDS.includes(v);
export const serviceById = (id: unknown): CatalogService | undefined => SERVICE_CATALOG.find((s) => s.id === id);

/** Honorario de la fuente única al que apunta un servicio; null si el índice ya no existe (una prueba lo evita). */
export function feeOf(ref: PriceRef): Fee | null | undefined {
  if (ref.source === "prices") return pricesByEsSlug[ref.key]?.[ref.index]?.fee;
  if (ref.source === "fees-intent") return feesByIntent[ref.key]?.[ref.index];
  return feesByEsSlug[ref.key]?.[ref.index];
}

/** Precio cerrado (D-045): una cifra, sin «desde» ni rango. */
export const isClosedPrice = (fee: Fee | null | undefined): fee is Fee => !!fee && !fee.startingAt && fee.to === undefined;

export type PriceView = { kind: "fixed" | "quote"; text: string };

/**
 * Periodicidad con palabras en el área privada («… al año», «… per year»), igual que la cuota de los encargos
 * (`services-copy.ts`, feeValue), en lugar del «/año» de las páginas públicas. El importe no cambia.
 */
export function perUnitWords(text: string, lang: "en" | "es"): string {
  return lang === "es" ? text.replace(/\/(año|mes)\b/g, " al $1") : text.replace(/\/(year|month)\b/g, " per $1");
}

/** Texto del honorario, sin IVA («+ IVA» / «+ VAT» lo añade `formatFee`), y si es de precio cerrado o a presupuesto. */
export function priceView(s: CatalogService, lang: "en" | "es"): PriceView {
  const fee = feeOf(s.price);
  return { kind: isClosedPrice(fee) ? "fixed" : "quote", text: perUnitWords(formatFee(fee ?? null, lang), lang) };
}

/** ¿Puede pedir este servicio una empresa establecida en `country` (ISO-2)? `eu27` lo decide quien llama (evita arrastrar las reglas aquí). */
export function eligibleFor(s: CatalogService, country: string, isEu: boolean): boolean {
  if (!s.eligibility) return true;
  return s.eligibility.establishedIn === "ES" ? country === "ES" : country === "ES" || isEu;
}

/** Servicio del catálogo común (`?servicio=`, `Finding.service`) → primer servicio concreto de ese código, para preseleccionar. */
export function firstServiceForCode(code: string): CatalogService | undefined {
  return SERVICE_CATALOG.find((s) => s.code === code);
}

/** Resuelve `?servicio=`: un id del catálogo, o un código del catálogo común (D-051). Desconocido: undefined. */
export function resolveServiceParam(raw: unknown): string | undefined {
  const v = Array.isArray(raw) ? raw[0] : raw;
  if (typeof v !== "string") return undefined;
  if (isServiceId(v)) return v;
  return firstServiceForCode(v)?.id;
}
