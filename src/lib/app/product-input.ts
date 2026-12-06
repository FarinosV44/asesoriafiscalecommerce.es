import { EU27, OTHER_COUNTRIES, compareCountries, countryLabel } from "@/rules/countries";
import type { PlatformLang } from "@/lib/platform-lang";
import type { GpsrChecklist, ProductCategory } from "@/rules/gpsr-checklist";

/**
 * Entradas y formatos de `/app/productos/` (unidad GPSR, interfaz). Puro y sin imports de servidor ni del motor de reglas: lo usan el
 * formulario (cliente), las acciones de servidor y las pruebas. La validación definitiva la hace `src/server/products/validate.ts` (y la
 * base de datos); aquí solo está lo que el formulario necesita para avisar antes de enviar. Ningún campo es de «estado» ni de
 * «conformidad»: la ficha son datos que declara la empresa.
 */
export const PRODUCT_CATEGORY_CODES = ["general", "electronics", "batteries", "textiles", "toys", "cosmetics", "food"] as const satisfies readonly ProductCategory[];

/** Tres valores: sí consta, no consta o sin responder (en la base, `true`, `false` y `null`). */
export type Tri = "yes" | "no" | "unknown";
export const TRI_VALUES: readonly Tri[] = ["yes", "no", "unknown"];
export const isTri = (v: unknown): v is Tri => typeof v === "string" && (TRI_VALUES as readonly string[]).includes(v);

/** Las preguntas de sí, no o sin responder, en el orden del formulario. */
export const TRI_FIELDS = ["own_brand", "manufacturer_in_eu", "has_eu_responsible_person", "manufacturer_identified", "safety_information", "traceability", "technical_documentation", "listing_information"] as const;
export type TriField = (typeof TRI_FIELDS)[number];

export const NAME_MAX = 160;
export const SKU_MAX = 64;
export const NOTES_MAX = 1000;
export const COUNTRIES_MAX = 40;

export interface ProductFormValues extends Record<TriField, Tri> {
  name: string;
  sku: string;
  category: string;
  /** Códigos ISO de los países de venta. */
  countries: string[];
  /** Id del registro «persona responsable (GPSR)» enlazado, o vacío. */
  rp_registration: string;
  notes: string;
}

export type ProductField = "name" | "sku" | "category" | "countries" | "rp_registration" | "notes" | TriField;

export const emptyProductForm = (): ProductFormValues => ({
  name: "",
  sku: "",
  category: "",
  countries: [],
  own_brand: "unknown",
  manufacturer_in_eu: "unknown",
  has_eu_responsible_person: "unknown",
  manufacturer_identified: "unknown",
  safety_information: "unknown",
  traceability: "unknown",
  technical_documentation: "unknown",
  listing_information: "unknown",
  rp_registration: "",
  notes: "",
});

/** Fila de `products` tal como la devuelve el servicio (tres valores como `boolean | null`). */
export interface ProductFormSource extends Record<TriField, boolean | null | undefined> {
  name: string;
  sku?: string | null;
  category: string;
  countries_sold: readonly string[];
  responsible_person_registration_id?: string | null;
  notes?: string | null;
}

const triOf = (v: boolean | null | undefined): Tri => (v === true ? "yes" : v === false ? "no" : "unknown");

export function formFromProduct(p: ProductFormSource): ProductFormValues {
  return {
    name: p.name,
    sku: p.sku ?? "",
    category: p.category,
    countries: [...p.countries_sold],
    own_brand: triOf(p.own_brand),
    manufacturer_in_eu: triOf(p.manufacturer_in_eu),
    has_eu_responsible_person: triOf(p.has_eu_responsible_person),
    manufacturer_identified: triOf(p.manufacturer_identified),
    safety_information: triOf(p.safety_information),
    traceability: triOf(p.traceability),
    technical_documentation: triOf(p.technical_documentation),
    listing_information: triOf(p.listing_information),
    rp_registration: p.responsible_person_registration_id ?? "",
    notes: p.notes ?? "",
  };
}

/** Lo que se envía al servidor (los nombres de columna de `products`; el servidor los valida de nuevo). */
export function productPayload(v: ProductFormValues): Record<string, unknown> {
  return {
    name: v.name,
    sku: v.sku,
    category: v.category,
    countries_sold: v.countries,
    own_brand: v.own_brand,
    manufacturer_in_eu: v.manufacturer_in_eu,
    has_eu_responsible_person: v.has_eu_responsible_person,
    // El registro enlazado exige «sí hay persona responsable» (también lo exige la base de datos): sin ello no se envía.
    responsible_person_registration_id: v.has_eu_responsible_person === "yes" && v.rp_registration ? v.rp_registration : null,
    manufacturer_identified: v.manufacturer_identified,
    safety_information: v.safety_information,
    traceability: v.traceability,
    technical_documentation: v.technical_documentation,
    listing_information: v.listing_information,
    notes: v.notes,
  };
}

export type ProductErrorCode = "name_required" | "name_long" | "name_chars" | "sku_long" | "sku_chars" | "category_required" | "countries_max" | "notes_long" | "notes_chars";
export type ProductValidation = { ok: true } | { ok: false; field: ProductField; code: ProductErrorCode };

const CONTROL = /[\u0000-\u001F\u007F]/;
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const fail = (field: ProductField, code: ProductErrorCode): ProductValidation => ({ ok: false, field, code });

/** Mismas reglas de forma que el servidor, en el orden del formulario (el primer fallo es el que se enfoca). */
export function validateProductForm(v: ProductFormValues): ProductValidation {
  const name = v.name.trim();
  if (name.length === 0) return fail("name", "name_required");
  if (name.length > NAME_MAX) return fail("name", "name_long");
  if (CONTROL.test(name)) return fail("name", "name_chars");
  const sku = v.sku.trim();
  if (sku.length > SKU_MAX) return fail("sku", "sku_long");
  if (CONTROL.test(sku)) return fail("sku", "sku_chars");
  if (!(PRODUCT_CATEGORY_CODES as readonly string[]).includes(v.category)) return fail("category", "category_required");
  if (v.countries.length > COUNTRIES_MAX) return fail("countries", "countries_max");
  const notes = v.notes.trim();
  if (notes.length > NOTES_MAX) return fail("notes", "notes_long");
  if (CONTROL_EXCEPT_NEWLINE.test(notes)) return fail("notes", "notes_chars");
  return { ok: true };
}

/** Países que se pueden elegir como país de venta: los 27 de la UE y los demás con etiqueta, ordenados por nombre en el idioma. */
export const SALE_COUNTRIES: readonly string[] = [...EU27, ...OTHER_COUNTRIES].map((c) => c.code);

export function countryOptions(lang: PlatformLang, taken: readonly string[]): Array<{ value: string; label: string }> {
  const used = new Set(taken);
  return SALE_COUNTRIES.filter((c) => !used.has(c))
    .sort((a, b) => compareCountries(a, b, lang))
    .map((value) => ({ value, label: countryLabel(value, lang) }));
}

/** Los países elegidos, con nombre y por orden alfabético del idioma. */
export function countryChips(codes: readonly string[], lang: PlatformLang): Array<{ code: string; label: string }> {
  return [...codes].sort((a, b) => compareCountries(a, b, lang)).map((code) => ({ code, label: countryLabel(code, lang) }));
}

/* ---------- Estado de cada producto y resumen ---------- */

/**
 * `complete`: todos los puntos marcados como presentes por la empresa (no es una valoración). `pending`: algún punto falta o sin responder.
 * `no_countries`: aún no hay países de venta, así que no se sabe si aplica. `out_of_scope`: ningún país de venta es de la UE.
 */
export type ProductStatus = "complete" | "pending" | "no_countries" | "out_of_scope";

export function productStatus(c: Pick<GpsrChecklist, "scope" | "items" | "counts">): ProductStatus {
  if (c.scope === "unknown_market") return "no_countries";
  if (c.scope === "no_eu_market") return "out_of_scope";
  return c.counts.present === c.items.length ? "complete" : "pending";
}

export interface ProductsSummary {
  total: number;
  complete: number;
  /** Con algún punto por revisar o sin países de venta. */
  pending: number;
  outOfScope: number;
}

export function summariseProducts(checklists: ReadonlyArray<Pick<GpsrChecklist, "scope" | "items" | "counts">>): ProductsSummary {
  const out: ProductsSummary = { total: checklists.length, complete: 0, pending: 0, outOfScope: 0 };
  for (const c of checklists) {
    const s = productStatus(c);
    if (s === "complete") out.complete += 1;
    else if (s === "out_of_scope") out.outOfScope += 1;
    else out.pending += 1;
  }
  return out;
}

export const PRODUCTS_PAGE_SIZE = 10;

/** Página pedida en `?pagina=` (1 por defecto; fuera de rango se lleva a la última). */
export function pageOf(raw: string | string[] | undefined, total: number): { page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(total / PRODUCTS_PAGE_SIZE));
  const first = Array.isArray(raw) ? raw[0] : raw;
  const n = typeof first === "string" && /^[1-9]\d{0,5}$/.test(first) ? Number(first) : 1;
  return { page: Math.min(n, pages), pages };
}

/** Destinos de las páginas públicas de GPSR (asesoramiento y persona responsable), por idioma. */
export const PRODUCTS_SERVICE_LINKS: Record<PlatformLang, { advice: string }> = {
  en: { advice: "/en/gpsr-compliance-spain/" },
  es: { advice: "/servicios/gpsr-seguridad-productos/" },
};

/** Pedir el estudio de la persona responsable en la UE: pasa por la solicitud de servicio (sujeta a aceptación del encargo). */
export const RESPONSIBLE_PERSON_REQUEST = "/app/servicios/solicitar/?servicio=gpsr-responsible-person";

/** Alta de un registro «persona responsable» en Países y registros (misma dirección que usa EPR para sus registros). */
export const ADD_RP_REGISTRATION = "/app/paises/?add=1&kind=gpsr_rp#registro";
