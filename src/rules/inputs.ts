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
import { crossBorderOptions, fiscalRepEstablishments, fiscalRepTargets, labellingCategories, labellingRoles } from "./quick-tools";

const codes = <T extends readonly { code: string }[]>(list: T) => z.enum(list.map((i) => i.code) as [T[number]["code"], ...T[number]["code"][]]);

const dedupe = <T>(a: T[]): T[] => Array.from(new Set(a));

/** Array de códigos sin repetidos (se quitan, conservando el orden de la primera aparición) y con tamaño acotado. */
const codeList = <T extends readonly { code: string }[]>(list: T, min = 0) => z.array(codes(list)).min(min).max(list.length).transform(dedupe);

const marketList = (min = 0) => codeList(markets, min);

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

/**
 * Todas las respuestas posibles. `establishment` y `markets` son obligatorios; el resto toma el valor de `emptyAnswers`
 * (también `stockMarkets` = ["ES"]), igual que la interfaz web, para que MCP y web den el mismo resultado con las mismas respuestas.
 * Los valores por defecto son copias: nadie comparte referencia con `emptyAnswers`.
 */
const answersShape = {
  establishment: codes(establishments),
  markets: marketList(1),
  stockMarkets: marketList().default(() => [...emptyAnswers.stockMarkets]),
  channels: codeList(channels).default(() => [...emptyAnswers.channels] as (typeof channels)[number]["code"][]),
  crossBorderB2C: codes(crossBorderOptions).default(emptyAnswers.crossBorderB2C),
  importsLowValue: z.boolean().default(emptyAnswers.importsLowValue),
  products: codeList(productTypes, 1).default(() => [...emptyAnswers.products]),
  ownBrand: z.boolean().default(emptyAnswers.ownBrand),
  manufacturerOutsideEU: z.boolean().default(emptyAnswers.manufacturerOutsideEU),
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

/** Códigos y etiquetas en src/rules/quick-tools.ts (`fiscalRepEstablishments`, `fiscalRepTargets`): los mismos que pinta la interfaz. */
export const fiscalRepInput = z.strictObject({
  establishment: codes(fiscalRepEstablishments),
  targets: codeList(fiscalRepTargets, 1),
});

/* ---------- Etiquetado y marcado CE ---------- */

export const labellingInput = z.strictObject({
  role: codes(labellingRoles),
  categories: codeList(labellingCategories, 1),
});
