/**
 * Documentos contractuales de la plataforma (unidad LEGAL, docs/LAUNCH-PLAN.md): condiciones de uso y contratación y
 * contrato de encargo de tratamiento (art. 28 RGPD). Misma estructura en español e inglés para que las dos versiones no
 * se separen (los tests comparan los identificadores de sección). Revisados por letrado el 06/12/2026 y aprobados por el
 * propietario el 07/12/2026 (D-082, docs/LEGAL-REVIEW.md). Las notas `lawyer` quedan como historial interno: no se muestran.
 */
export type LegalLocale = "es" | "en";

/** Sección de un documento. `lawyer` es la razón por la que necesita al letrado; si falta, la cláusula no la necesita. */
export type LegalSection = {
  id: string;
  h2: string;
  p?: string[];
  bullets?: string[];
  /** Tarjetas de subencargados (solo en el contrato de encargo). */
  processors?: LegalProcessor[];
  lawyer?: string;
};

export type LegalProcessor = {
  name: string;
  purpose: string;
  data: string;
  region: string;
  /** Estado de la comprobación (siempre «a verificar» mientras no conste en el repositorio o en el contrato del proveedor). */
  status: string;
};

export type LegalDoc = {
  title: string;
  /** Texto de apertura bajo el título. */
  lead: string;
  sections: LegalSection[];
};

export type LegalDocKey = "terms" | "dpa";

/** Estado de revisión de las dos páginas. Con `pending` cada cláusula marcada lo muestra al lector; con `approved` no sale ningún aviso. */
export const LEGAL_DOCS_REVIEW_STATUS: "pending" | "approved" = "approved";

type LegalUi = {
  home: string;
  crumbs: string;
  version: string;
  contents: string;
  pendingNotice: string;
  chip: string;
  /** Marca corta junto a cada sección pendiente en el índice. */
  tocPending: string;
  processorFields: { purpose: string; data: string; region: string; status: string };
  otherLanguage: string;
};

/** Textos de la interfaz común a los dos documentos. */
export const legalUi: Record<LegalLocale, LegalUi> = {
  es: {
    home: "Inicio",
    crumbs: "Migas de pan",
    version: "Versión",
    contents: "Contenido",
    pendingNotice: "Documento pendiente de revisión jurídica. Las cláusulas marcadas están pendientes del letrado y pueden cambiar antes de que la plataforma abra al público.",
    chip: "Pendiente de revisión jurídica",
    tocPending: "pendiente de revisión",
    processorFields: { purpose: "Finalidad", data: "Datos", region: "Región", status: "Estado" },
    otherLanguage: "English version",
  },
  en: {
    home: "Home",
    crumbs: "Breadcrumb",
    version: "Version",
    contents: "Contents",
    pendingNotice: "This document is awaiting legal review. Marked clauses are with our lawyer and may change before the platform opens to the public.",
    chip: "Awaiting legal review",
    tocPending: "awaiting review",
    processorFields: { purpose: "Purpose", data: "Data", region: "Region", status: "Status" },
    otherLanguage: "Versión en español",
  },
};
