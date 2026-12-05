import { z } from "zod";
import { isIsoCountry, normaliseCountry } from "@/rules/countries";
import { EPR_CATEGORY_PATTERN, EPR_MAX_YEAR, EPR_MIN_YEAR, EPR_PERIODS, EPR_UNITS } from "@/rules/epr-summary";
import { EPR_STREAMS } from "@/rules/registrations";

/**
 * Validación en la frontera de las operaciones de EPR. Lo que llega del navegador (formularios, JSON) no es de fiar: cada
 * campo se comprueba aquí con las mismas reglas que los `check` de `epr_quantities` (la base las vuelve a comprobar). Los
 * errores devuelven solo nombres de campo, nunca los valores.
 */
const UUID = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

/**
 * Cantidad escrita por una persona o recibida por JSON: número o texto con coma o punto decimal, sin exponente, sin separador de
 * millares, hasta tres decimales y como mucho 1.000.000.000. `null` si no es válida.
 */
export function parseQuantity(raw: unknown): number | null {
  let n: number;
  if (typeof raw === "number") {
    n = raw;
    if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) return null;
    // Como mucho tres decimales (numeric(14,3)): el número se compara con su redondeo a tres decimales. Sin multiplicar por
    // 1000 (con 33681466.549 el producto pierde precisión y se rechazaba un valor válido).
    return Number(n.toFixed(3)) === n ? n : null;
  }
  if (typeof raw !== "string" || isAmbiguousQuantity(raw)) return null;
  // El texto ya limita a diez cifras y tres decimales con la expresión: no hace falta (ni sirve) comprobar la coma flotante.
  const s = raw.trim().replace(",", ".");
  if (!/^\d{1,10}(\.\d{1,3})?$/.test(s)) return null;
  n = Number(s);
  return n <= 1_000_000_000 ? n : null;
}

/**
 * «1,234» y «1.234» son ambiguos: en inglés son 1,234 unidades con separador de millares (= 1234) y en español, 1,234 con coma
 * decimal. No se adivina: es un error con el detalle `ambiguous_separator` y la pantalla pregunta. Solo texto (un número JSON no
 * es ambiguo) y solo cuando el grupo de la izquierda no empieza por cero («0.500» es siempre 0,5).
 */
export function isAmbiguousQuantity(raw: unknown): boolean {
  return typeof raw === "string" && /^[1-9]\d{0,2}[.,]\d{3}$/.test(raw.trim());
}

const country = z.string().transform((v) => normaliseCountry(v.trim().toUpperCase())).refine(isIsoCountry);
const category = z.string().transform((v) => v.trim()).refine((v) => EPR_CATEGORY_PATTERN.test(v));

const keyShape = {
  entityId: UUID,
  country,
  stream: z.enum(EPR_STREAMS),
  category,
  year: z.number().int().min(EPR_MIN_YEAR).max(EPR_MAX_YEAR),
  period: z.enum(EPR_PERIODS),
};

export const saveQuantitySchema = z
  .object({ ...keyShape, unit: z.enum(EPR_UNITS), quantity: z.unknown() })
  .strict();

export const deleteQuantitySchema = z.object({ entityId: UUID, id: UUID }).strict();

export const listQuantitiesSchema = z.object({ entityId: UUID, year: z.number().int().min(EPR_MIN_YEAR).max(EPR_MAX_YEAR).optional() }).strict();

export const summarySchema = z
  .object({
    entityId: UUID,
    lang: z.enum(["en", "es"]).optional(),
    years: z.array(z.number().int().min(EPR_MIN_YEAR).max(EPR_MAX_YEAR)).max(10).optional(),
    periodicity: z.record(z.string().regex(/^[A-Z]{2}\|(packaging|weee|batteries|textiles|other)$/), z.enum(["annual", "quarterly", "monthly"])).optional(),
  })
  .strict();

export type SaveQuantityInput = {
  entityId: string;
  country: string;
  stream: (typeof EPR_STREAMS)[number];
  category: string;
  year: number;
  period: (typeof EPR_PERIODS)[number];
  unit: (typeof EPR_UNITS)[number];
  quantity: number;
};

/** Nombres de los campos que fallan (un `ZodError` puede traer varios caminos). */
export const failedFields = (e: z.ZodError): string[] => [...new Set(e.issues.map((i) => String(i.path[0] ?? "input")))];

/**
 * Valida y normaliza la entrada de `saveQuantity`: país en mayúsculas (Grecia como GR), cantidad parseada, unidades enteras y
 * envase siempre en kilos (igual que los `check` de la base).
 */
export function parseSaveQuantity(raw: unknown): { ok: true; value: SaveQuantityInput } | { ok: false; fields: string[]; detail?: string } {
  const parsed = saveQuantitySchema.safeParse(raw);
  if (!parsed.success) {
    const fields = failedFields(parsed.error);
    // `quantity` es `unknown` en el esquema: también se informa si la cantidad es el segundo error.
    const q = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>).quantity : undefined;
    if (q !== undefined && parseQuantity(q) === null && !fields.includes("quantity")) fields.push("quantity");
    return { ok: false, fields };
  }
  const quantity = parseQuantity(parsed.data.quantity);
  if (quantity === null && isAmbiguousQuantity(parsed.data.quantity)) return { ok: false, fields: ["quantity"], detail: "ambiguous_separator" };
  const fields: string[] = [];
  if (quantity === null) fields.push("quantity");
  if (quantity !== null && parsed.data.unit === "units" && !Number.isInteger(quantity)) fields.push("quantity");
  if (parsed.data.stream === "packaging" && parsed.data.unit !== "kg") fields.push("unit");
  if (fields.length) return { ok: false, fields: [...new Set(fields)] };
  return { ok: true, value: { ...parsed.data, quantity: quantity as number } };
}
