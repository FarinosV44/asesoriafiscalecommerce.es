import { z } from "zod";
import { isIsoCountry, normaliseCountry } from "@/rules/countries";
import { PRODUCT_CATEGORIES } from "@/rules/gpsr-checklist";

/**
 * Validación en la frontera de las operaciones de productos. Mismas reglas que los `check` de `public.products` (la base las
 * vuelve a comprobar). Los errores devuelven solo nombres de campo, nunca los valores. Ningún campo admite «estado»,
 * «conforme» ni «revisado»: la tabla no los tiene y el esquema es estricto (un campo desconocido se rechaza).
 */
const UUID = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
const CONTROL = /[\u0000-\u001F\u007F]/;
const CONTROL_EXCEPT_NEWLINE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

/** Sí, no o sin responder. Acepta booleanos, null y los textos de un formulario (`yes`, `no`, `unknown`, vacío). */
const tri = z
  .union([z.boolean(), z.null(), z.enum(["yes", "no", "unknown", ""])])
  .transform((v): boolean | null => (v === true || v === "yes" ? true : v === false || v === "no" ? false : null))
  .default(null);

const name = z.string().transform((v) => v.trim()).refine((v) => v.length >= 1 && v.length <= 160 && !CONTROL.test(v));
const sku = z
  .union([z.string(), z.null()])
  .transform((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null))
  .refine((v) => v === null || (v.length <= 64 && !CONTROL.test(v)))
  .default(null);
const notes = z
  .union([z.string(), z.null()])
  .transform((v) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null))
  .refine((v) => v === null || (v.length <= 1000 && !CONTROL_EXCEPT_NEWLINE.test(v)))
  .default(null);
const countries = z
  .array(z.string())
  .max(40)
  .transform((a) => [...new Set(a.map((c) => normaliseCountry(c.trim().toUpperCase())))])
  .refine((a) => a.length <= 40 && a.every(isIsoCountry));

const fields = {
  name,
  sku,
  category: z.enum(PRODUCT_CATEGORIES),
  countries_sold: countries.default([]),
  own_brand: tri,
  manufacturer_in_eu: tri,
  has_eu_responsible_person: tri,
  responsible_person_registration_id: z.union([UUID, z.null()]).default(null),
  manufacturer_identified: tri,
  safety_information: tri,
  traceability: tri,
  technical_documentation: tri,
  listing_information: tri,
  notes,
};

export const createProductSchema = z.object({ entityId: UUID, ...fields }).strict();
export const updateProductSchema = z.object({ entityId: UUID, id: UUID, ...fields }).strict();
export const deleteProductSchema = z.object({ entityId: UUID, id: UUID }).strict();
export const listProductsSchema = z.object({ entityId: UUID }).strict();
export const checklistSchema = z.object({ entityId: UUID, productId: UUID.optional(), lang: z.enum(["en", "es"]).optional() }).strict();

export type ProductFields = {
  name: string;
  sku: string | null;
  category: (typeof PRODUCT_CATEGORIES)[number];
  countries_sold: string[];
  own_brand: boolean | null;
  manufacturer_in_eu: boolean | null;
  has_eu_responsible_person: boolean | null;
  responsible_person_registration_id: string | null;
  manufacturer_identified: boolean | null;
  safety_information: boolean | null;
  traceability: boolean | null;
  technical_documentation: boolean | null;
  listing_information: boolean | null;
  notes: string | null;
};

export const failedFields = (e: z.ZodError): string[] => [...new Set(e.issues.map((i) => String(i.path[0] ?? "input")))];

/** Regla entre campos (también la impone un check de la base): el registro enlazado exige «sí tiene persona responsable». */
export function crossFieldErrors(v: Pick<ProductFields, "has_eu_responsible_person" | "responsible_person_registration_id">): string[] {
  return v.responsible_person_registration_id !== null && v.has_eu_responsible_person !== true ? ["responsible_person_registration_id"] : [];
}
