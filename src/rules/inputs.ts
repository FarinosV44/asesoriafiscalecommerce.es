/**
 * Esquemas de entrada de las reglas. Una sola fuente para el servidor MCP (U1), el enlace prellenado (src/lib/prefill.ts)
 * y cualquier otro consumidor que reciba respuestas desde fuera. Todos son estrictos (`additionalProperties: false`),
 * con arrays acotados y solo códigos del catálogo: ningún esquema admite nombre, correo, teléfono ni texto libre.
 *
 * Los campos de cada herramienta web salen de `steps` en src/content/tools.ts, igual que en la interfaz; lo que la web
 * no pregunta toma el valor de `emptyAnswers`.
 */
import { z } from "zod";
import { channels, establishments, markets } from "@/content/catalog";
import { getTool, type Tool } from "@/content/tools";
import { amazonPrograms, emptyAnswers, productTypes, type Answers } from "./engine";
import { labellingCategories, type Role } from "./quick-tools";

const codes = <T extends readonly { code: string }[]>(list: T) => z.enum(list.map((i) => i.code) as [T[number]["code"], ...T[number]["code"][]]);

const marketCode = codes(markets);
const marketList = z.array(marketCode).max(markets.length);

type Step = Tool["steps"][number];

/** Qué campos de `Answers` rellena cada paso del formulario web. */
export const stepFields: Record<Step, readonly (keyof Answers)[]> = {
  establishment: ["establishment"],
  markets: ["markets"],
  stock: ["stockMarkets"],
  channels: ["channels"],
  volume: ["crossBorderB2C", "importsLowValue"],
  products: ["products"],
  brand: ["ownBrand", "manufacturerOutsideEU"],
  amazon: ["amazonProgram"],
};

/** Todas las respuestas posibles. `establishment` y `markets` son obligatorios; el resto toma el valor de `emptyAnswers`. */
const answersShape = {
  establishment: codes(establishments),
  markets: marketList.min(1),
  stockMarkets: marketList.default([]),
  channels: z.array(codes(channels)).max(channels.length).default([]),
  crossBorderB2C: z.enum(["none", "lt10k", "gt10k", "unknown"]).default("unknown"),
  importsLowValue: z.boolean().default(false),
  products: z.array(codes(productTypes)).min(1).max(productTypes.length).default(["general"]),
  ownBrand: z.boolean().default(false),
  manufacturerOutsideEU: z.boolean().default(false),
  amazonProgram: codes(amazonPrograms).optional(),
};

export const answersInput = z.strictObject(answersShape);

/** Campos de `Answers` que pregunta una herramienta web (por `steps`). Vacío si la herramienta no existe o no usa `Answers`. */
export function answersFieldsFor(toolSlug: string): (keyof Answers)[] {
  const tool = getTool(toolSlug);
  if (!tool) return [];
  return Array.from(new Set(tool.steps.flatMap((s) => stepFields[s])));
}

/** Esquema de entrada de una herramienta: solo los campos de sus `steps`. Lanza si la herramienta no existe o no tiene pasos. */
export function answersInputFor(toolSlug: string): z.ZodObject {
  const fields = answersFieldsFor(toolSlug);
  if (!fields.length) throw new Error(`La herramienta «${toolSlug}» no usa respuestas de reglas`);
  return z.strictObject(Object.fromEntries(fields.map((f) => [f, answersShape[f]])));
}

/** Respuestas completas: las de la herramienta sobre `emptyAnswers`, como hace la interfaz. */
export function answersFromInput(input: Partial<Answers>): Answers {
  const merged: Answers = { ...emptyAnswers };
  for (const [k, v] of Object.entries(input)) if (v !== undefined) (merged as Record<string, unknown>)[k] = v;
  return merged;
}

/** Deja en `a` solo los campos que pregunta la herramienta (para llevarlos en un enlace sin arrastrar valores por defecto). */
export function pickAnswers(toolSlug: string, a: Answers): Partial<Answers> {
  const out: Partial<Answers> = {};
  for (const f of answersFieldsFor(toolSlug)) if (a[f] !== undefined) (out as Record<string, unknown>)[f] = a[f];
  return out;
}

/* ---------- Calendario ---------- */

export const CALENDAR_YEAR_MIN = 2024;
export const CALENDAR_YEAR_MAX = 2100;

/** `CalendarInput` + año. El rango práctico (año actual ±1) lo comprueba quien llama con su reloj inyectado. */
export const calendarInput = z.strictObject({
  esVatNonResident: z.boolean().default(false),
  oss: z.boolean().default(false),
  ioss: z.boolean().default(false),
  intraEu: z.boolean().default(false),
  intrastat: z.boolean().default(false),
  year: z.number().int().min(CALENDAR_YEAR_MIN).max(CALENDAR_YEAR_MAX),
});

/* ---------- Representante fiscal ---------- */

/** Países de la herramienta web (FiscalRepTool): España, UE principales, Reino Unido, Suiza y Noruega. */
export const fiscalRepTargets = ["ES", "DE", "FR", "IT", "NL", "PL", "BE", "PT", "GB", "CH", "NO"] as const;

export const fiscalRepInput = z.strictObject({
  establishment: z.enum(["ES", "EU", "AGREEMENT", "NON_EU"]),
  targets: z.array(z.enum(fiscalRepTargets)).min(1).max(fiscalRepTargets.length),
});

/* ---------- Etiquetado y marcado CE ---------- */

export const labellingRoles = ["manufacturer", "importer", "distributor"] as const satisfies readonly Role[];

export const labellingInput = z.strictObject({
  role: z.enum(labellingRoles),
  categories: z.array(codes(labellingCategories)).min(1).max(labellingCategories.length),
});
