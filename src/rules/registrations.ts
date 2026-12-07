/**
 * Catálogo de registros del área privada (D2, docs/APP-DESIGN.md §2.3 y §4.3). Los códigos son los de los `check` de
 * `public.country_registrations` (migración 20261203230000_app_domain.sql): si cambian allí, cambian aquí y en la prueba.
 *
 * Etiquetas en inglés (idioma por defecto de la plataforma) y en español de España. Las locales solo usan nombres que ya
 * aparecen en los textos del motor (`engine.ts` y su catálogo inglés): no se añade ningún organismo ni registro sin revisar.
 * Lo demás lleva la etiqueta genérica del tipo.
 *
 * Puro: sin React, Next ni E/S.
 */
import type { Lang } from "./i18n/core";

export const REGISTRATION_KINDS = ["vat", "oss_union", "oss_non_union", "ioss", "eori", "epr", "gpsr_rp"] as const;
export type RegistrationKind = (typeof REGISTRATION_KINDS)[number];

export const EPR_STREAMS = ["packaging", "weee", "batteries", "textiles", "other"] as const;
export type EprStream = (typeof EPR_STREAMS)[number];

export const REGISTRATION_STATUSES = ["planned", "requested", "in_progress", "granted", "suspended", "deregistered", "not_required"] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const MANAGED_BY = ["client", "third_party", "ecc", "ecc_collaborator"] as const;
export type ManagedBy = (typeof MANAGED_BY)[number];

export const REPRESENTATIVES = ["none", "ecc", "ecc_collaborator", "third_party"] as const;
export type Representative = (typeof REPRESENTATIVES)[number];

export const DOCUMENT_CATEGORIES = [
  "registration_certificate",
  "vat_certificate",
  "tax_residence_certificate",
  "power_of_attorney",
  "mandate",
  "engagement_letter",
  "filing_receipt",
  "payment_receipt",
  "authority_letter",
  "product_technical",
  "declaration_of_conformity",
  "contract",
  "other",
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];

export const DEADLINE_MARK_STATES = ["filed", "not_applicable"] as const;
export type DeadlineMarkState = (typeof DEADLINE_MARK_STATES)[number];

export const OSS_SALE_SOURCES = ["manual", "csv_generic", "amazon_vtr", "shopify_orders"] as const;
export type OssSaleSource = (typeof OSS_SALE_SOURCES)[number];

export const kindLabel: Record<Lang, Record<RegistrationKind, string>> = {
  en: {
    vat: "VAT number",
    oss_union: "One-Stop Shop (OSS), Union scheme",
    oss_non_union: "One-Stop Shop (OSS), non-Union scheme",
    ioss: "Import One-Stop Shop (IOSS)",
    eori: "EORI number",
    epr: "Producer registration (EPR)",
    gpsr_rp: "Responsible person in the EU (GPSR)",
  },
  es: {
    vat: "Número de IVA",
    oss_union: "Ventanilla única OSS (régimen de la Unión)",
    oss_non_union: "Ventanilla única OSS (régimen exterior de la Unión)",
    ioss: "Ventanilla única de importación (IOSS)",
    eori: "Número EORI",
    epr: "Registro de productor (EPR)",
    gpsr_rp: "Persona responsable en la UE (GPSR)",
  },
};

export const streamLabel: Record<Lang, Record<EprStream, string>> = {
  en: {
    packaging: "Packaging",
    weee: "Electrical and electronic equipment (WEEE)",
    batteries: "Batteries",
    textiles: "Textiles and footwear",
    other: "Other stream",
  },
  es: {
    packaging: "Envases",
    weee: "Aparatos eléctricos y electrónicos (RAEE)",
    batteries: "Pilas y baterías",
    textiles: "Textiles y calzado",
    other: "Otro flujo",
  },
};

export const registrationStatusLabel: Record<Lang, Record<RegistrationStatus, string>> = {
  en: {
    planned: "Planned",
    requested: "Applied for",
    in_progress: "In progress",
    granted: "Granted",
    suspended: "Suspended",
    deregistered: "Deregistered",
    not_required: "Marked by you as not required",
  },
  es: {
    planned: "Previsto",
    requested: "Solicitado",
    in_progress: "En trámite",
    granted: "Concedido",
    suspended: "Suspendido",
    deregistered: "Dado de baja",
    not_required: "Marcado por ti como no necesario",
  },
};

const eprLabel: Record<Lang, Record<EprStream, string>> = {
  en: {
    packaging: "Packaging producer registration",
    weee: "Electrical and electronic equipment (WEEE) producer registration",
    batteries: "Batteries producer registration",
    textiles: "Textiles and footwear producer registration",
    other: "Producer registration (other stream)",
  },
  es: {
    packaging: "Registro de productor de envases",
    weee: "Registro de productor de aparatos eléctricos y electrónicos (RAEE)",
    batteries: "Registro de productor de pilas y baterías",
    textiles: "Registro de productor de textiles y calzado",
    other: "Registro de productor (otro flujo)",
  },
};

/** Nombres locales tomados de los textos del motor (`pack-es`, `pack-de`, `pack-fr`, `pack-it`, `pack-nl`, `textile`, `vat-gb`). */
const LOCAL: Record<Lang, Readonly<Record<string, string>>> = {
  en: {
    "ES|epr|packaging": "Producer Register (Registro de Productores de Producto), packaging section",
    "DE|epr|packaging": "LUCID and dual system",
    "FR|epr|packaging": "Unique identifier (IDU) for packaging",
    "IT|epr|packaging": "Packaging: CONAI",
    "NL|epr|packaging": "Packaging: Afvalfonds Verpakkingen",
    "FR|epr|textiles": "Unique identifier (IDU) for textiles",
    "GB|vat|": "VAT registration with HMRC",
  },
  es: {
    "ES|epr|packaging": "Registro de Productores de Producto, sección de envases",
    "DE|epr|packaging": "LUCID y sistema dual",
    "FR|epr|packaging": "Identificador único (IDU) de envases",
    "IT|epr|packaging": "Envases: CONAI",
    "NL|epr|packaging": "Envases: Afvalfonds Verpakkingen",
    "FR|epr|textiles": "Identificador único (IDU) de textiles",
    "GB|vat|": "Registro de IVA en HMRC",
  },
};

/** Etiqueta del registro (inglés por defecto): la local si existe; si no, la del tipo y, en EPR, la del flujo. */
export function registrationLabel(country: string, kind: RegistrationKind, stream?: EprStream | null, lang: Lang = "en"): string {
  const local = LOCAL[lang][`${country}|${kind}|${stream ?? ""}`];
  if (local) return local;
  return kind === "epr" && stream ? eprLabel[lang][stream] : kindLabel[lang][kind];
}

/** Claves locales (para la prueba de huella y la de paridad de idiomas). */
export const localRegistrationKeys = (lang: Lang): string[] => Object.keys(LOCAL[lang]);
