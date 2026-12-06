import { eprCopy } from "@/content/platform/epr-copy";
import type { PlatformLang } from "@/lib/platform-lang";
import { EPR_MAX_YEAR, EPR_MIN_YEAR, EPR_PACKAGING_CATEGORIES, EPR_PERIODS, type EprPeriod, type EprPeriodicity } from "@/rules/epr-summary";
import { EPR_STREAMS, type EprStream } from "@/rules/registrations";

/**
 * Entradas y formatos de `/app/epr/` (unidad EPR, interfaz). Puro y sin imports de servidor: lo usan el formulario de kilos (cliente),
 * la acción de servidor y las pruebas. La validación definitiva la hace `src/server/epr/validate.ts` (que también comprueba la base
 * de datos); aquí solo hay lo que el formulario necesita para preguntar antes de enviar.
 */
export const SPAIN = "ES";
export const MATERIALS = EPR_PACKAGING_CATEGORIES;
export type Material = (typeof MATERIALS)[number];
export const isMaterial = (v: unknown): v is Material => typeof v === "string" && (MATERIALS as readonly string[]).includes(v);

/** Años que ofrece el formulario: el actual y los tres anteriores (la base admite desde 2021). */
export function formYears(today: string): number[] {
  const y = Number(today.slice(0, 4));
  return [y, y - 1, y - 2, y - 3].filter((x) => x >= EPR_MIN_YEAR && x <= EPR_MAX_YEAR);
}

const MONTH: Record<PlatformLang, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long" }),
  es: new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", month: "long" }),
};

/** Periodos del formulario con su etiqueta: año completo, T1 a T4 y los doce meses. */
export function periodChoices(lang: PlatformLang): Array<{ value: EprPeriod; label: string }> {
  const c = eprCopy(lang).spain;
  return EPR_PERIODS.map((value) => {
    if (value === "Y") return { value, label: c.fullYear };
    if (value[0] === "Q") return { value, label: value };
    const m = Number(value.slice(1));
    const name = MONTH[lang].format(Date.UTC(2026, m - 1, 1));
    return { value, label: name.charAt(0).toUpperCase() + name.slice(1) };
  });
}

/** Misma regla que `isAmbiguousQuantity` del servidor (una prueba comprueba la paridad): «1,234» y «1.234» no se adivinan. */
export const looksAmbiguous = (text: string): boolean => /^[1-9]\d{0,2}[.,]\d{3}$/.test(text.trim());

/** Forma que acepta el servidor para un texto: hasta diez cifras y tres decimales, con coma o punto. */
export const looksNumeric = (text: string): boolean => /^\d{1,10}([.,]\d{1,3})?$/.test(text.trim());

/** Las dos lecturas de un texto ambiguo: sin separador (`1234`) y con el separador del idioma como decimal (`1.234` / `1,234`). */
export function ambiguousReadings(text: string, lang: PlatformLang): { whole: string; decimal: string } {
  const t = text.trim();
  return { whole: t.replace(/[.,]/, ""), decimal: t.replace(/[.,]/, lang === "es" ? "," : ".") };
}

export type QuantityField = { text: string; /** La persona eligió la lectura decimal de un texto ambiguo: se envía como número. */ decimal?: boolean };

/** Valor que se envía al servidor: el texto tal cual, o el número si la persona resolvió la ambigüedad como decimal. */
export function quantityValue(field: QuantityField): string | number {
  const t = field.text.trim();
  return field.decimal ? Number(t.replace(",", ".")) : t;
}

/** Líneas que se envían: solo los materiales con algo escrito, en el orden fijo de `MATERIALS`. */
export function materialItems(fields: Partial<Record<Material, QuantityField>>): Array<{ category: Material; quantity: string | number }> {
  return MATERIALS.flatMap((category) => {
    const f = fields[category];
    return f && f.text.trim() !== "" ? [{ category, quantity: quantityValue(f) }] : [];
  });
}

/** Clave de una cantidad guardada en la rejilla del formulario. */
export const quantityKey = (year: number, period: string, category: string) => `${year}|${period}|${category}`;

const PERIODICITY_PARAM = /^([A-Z]{2})-(packaging|weee|batteries|textiles|other)-(annual|quarterly|monthly)$/;

/** Valor del parámetro `per` de la dirección para un país, un flujo y una frecuencia (`ES-packaging-quarterly`). */
export const periodicityParam = (country: string, stream: EprStream, periodicity: EprPeriodicity) => `${country}-${stream}-${periodicity}`;

/**
 * Frecuencias elegidas en la dirección (`?per=ES-packaging-quarterly&per=…`), como las pide `getEprSummary` (`PAÍS|flujo`). Lo que no
 * tiene la forma exacta se ignora, y una clave repetida conserva la última. No se guarda nada: es un parámetro del resumen.
 */
export function parsePeriodicity(raw: string | string[] | undefined): Record<string, EprPeriodicity> {
  const out: Record<string, EprPeriodicity> = {};
  for (const v of Array.isArray(raw) ? raw : raw ? [raw] : []) {
    const m = PERIODICITY_PARAM.exec(v);
    if (m && (EPR_STREAMS as readonly string[]).includes(m[2]!)) out[`${m[1]}|${m[2]}`] = m[3] as EprPeriodicity;
  }
  return out;
}

const KG: Record<PlatformLang, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-GB", { maximumFractionDigits: 3, useGrouping: "always" }),
  es: new Intl.NumberFormat("es-ES", { maximumFractionDigits: 3, useGrouping: "always" }),
};

/** Cantidad con separadores del idioma (hasta tres decimales, miles siempre agrupados). */
export const formatQuantity = (n: number, lang: PlatformLang): string => KG[lang].format(n);

/**
 * Páginas públicas de los servicios de EPR (enlaces desde «Qué hace ECC»). Español: `/servicios/…`; inglés: `/en/…`. Una prueba
 * comprueba que cada una existe en el catálogo del sitio.
 */
export const EPR_SERVICE_LINKS: Record<PlatformLang, { packaging: string; representative: string }> = {
  en: { packaging: "/en/packaging-registration-spain/", representative: "/en/epr-authorised-representative-spain/" },
  es: { packaging: "/servicios/epr-registro-envases/", representative: "/servicios/representante-autorizado-epr/" },
};
