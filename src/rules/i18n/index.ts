/**
 * Capa de traducción de los resultados de las reglas (U0: contrato; U2 rellena el catálogo inglés en `en.ts`).
 *
 * Las reglas emiten sus textos en español. El español es la identidad: no se traduce nada. Para otro idioma, un
 * `RulesCatalog` sustituye títulos, textos, plazos y fuentes por clave estable. Si falta una entrada, sale el texto
 * español y el resultado lleva `fallback: true`; una prueba de cobertura (U2) impide que eso llegue a producción.
 * Puro: sin React ni Next.
 *
 * Claves de catálogo (una clave, un texto):
 * - Hallazgos del motor: (`id`, `level`) más `market` en las plantillas `vat-{m}` y `pack-{m}`. Un mismo id puede tener
 *   varias variantes que difieren en el nivel (`oss` x3, `ioss`, `legal-shop`...). Una prueba recorre todas las variantes.
 * - Hallazgos rápidos: el `id` (cada variante de texto tiene el suyo) y, si el título lleva un número, `params`.
 * - Reglas de etiquetado: `LabellingRule.id`, con prefijo `rule-` para no chocar con ningún otro espacio de ids.
 */
import type { Deadline } from "../calendar";
import { CALENDAR_VERSION } from "../calendar";
import { RULES_VERSION, type Finding, type Level } from "../engine";
import { QUICK_RULES_VERSION, type LabellingRule, type QuickFinding, type QuickParams } from "../quick-tools";
import { disclaimerEs } from "./disclaimer";
import { en } from "./en";

export { disclaimerEs };

export type Lang = "es" | "en";
export const langs: readonly Lang[] = ["es", "en"];
export const isLang = (v: unknown): v is Lang => v === "es" || v === "en";

/** Listas de opciones con etiqueta traducible (códigos de src/content/catalog.ts y de las reglas). */
export type OptionList =
  | "markets"
  | "establishments"
  | "channels"
  | "products"
  | "services"
  | "situations"
  | "volumes"
  | "amazonPrograms"
  | "labellingCategories"
  /** Listas de src/rules/quick-tools.ts (U2): representante fiscal, papel en el etiquetado y tramo de venta a distancia. */
  | "fiscalRepEstablishments"
  | "fiscalRepTargets"
  | "labellingRoles"
  | "crossBorder";

/** Prefijo de `Deadline.key` (`303-2027-1`, `oss-2027-1`, `ioss-2027-3`, `390-2026`...). */
export type DeadlinePrefix = "303" | "349" | "oss" | "ioss" | "intrastat" | "390";
const deadlinePrefixes: readonly string[] = ["303", "349", "oss", "ioss", "intrastat", "390"];

/** Parámetros de una plantilla de hallazgo del motor. */
export type FindingParams = {
  /** Sufijo de mercado de los ids `vat-{m}` y `pack-{m}` (`DE`, `es`...), tal como aparece en el id. */
  market?: string;
  /** Nivel del hallazgo: distingue las variantes de un mismo id. */
  level: Level;
};

export interface RulesCatalog {
  /** Debe coincidir con RULES_VERSION, QUICK_RULES_VERSION y CALENDAR_VERSION: una prueba falla si cambian las reglas y no el catálogo. */
  forVersions: { engine: string; quick: string; calendar: string };
  /** Hallazgo de `engine.ts` por (id, nivel). Las plantillas (`vat-{m}`, `pack-{m}`) reciben además `market`. */
  finding(id: string, p: FindingParams): { title: string; detail: string } | undefined;
  /** Hallazgo de `quick-tools.ts` (DAC7, representante fiscal, etiquetado) o regla de etiquetado (`rule-*`) por id. `p.count` da el número de `frep-per-country`. */
  quick(id: string, p: QuickParams): { title: string; text: string } | undefined;
  deadlineTitle(prefix: DeadlinePrefix): string | undefined;
  /** `oss-2027-1` a «Q1 2027»; `ioss-2027-3` a «March 2027». */
  period(deadlineKey: string): string | undefined;
  option(list: OptionList, code: string): string | undefined;
  /** EUR-Lex `/ES/` pasa a `/EN/` y la etiqueta se traduce; BOE y AEAT conservan la URL y llevan «(in Spanish)». */
  source(url: string): { label: string; url: string } | undefined;
  disclaimer(version: string): string;
}

export type { QuickParams };

/**
 * Catálogos por idioma distinto del español. Un idioma sin catálogo sale en español con `fallback: true`.
 */
const catalogs: Partial<Record<Exclude<Lang, "es">, RulesCatalog>> = { en };

export const getCatalog = (lang: Lang): RulesCatalog | undefined => (lang === "es" ? undefined : catalogs[lang]);

/** ¿El catálogo traduce las versiones de reglas vigentes? */
export function catalogMatchesRules(c: RulesCatalog): boolean {
  return c.forVersions.engine === RULES_VERSION && c.forVersions.quick === QUICK_RULES_VERSION && c.forVersions.calendar === CALENDAR_VERSION;
}

export function disclaimer(lang: Lang, version: string, catalog: RulesCatalog | undefined = getCatalog(lang)): { text: string; fallback: boolean } {
  if (lang === "es") return { text: disclaimerEs(version), fallback: false };
  return catalog ? { text: catalog.disclaimer(version), fallback: false } : { text: disclaimerEs(version), fallback: true };
}

const marketOf = (id: string): string | undefined => /^(?:vat|pack)-(.+)$/.exec(id)?.[1];

/** `catalog` solo se pasa en pruebas; en producción sale del registro por idioma. */
export function localiseFinding(f: Finding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): Finding & { fallback: boolean } {
  if (lang === "es") return { ...f, fallback: false };
  const t = catalog?.finding(f.id, { market: marketOf(f.id), level: f.level });
  return t ? { ...f, title: t.title, detail: t.detail, fallback: false } : { ...f, fallback: true };
}

export function localiseQuick(f: QuickFinding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): QuickFinding & { fallback: boolean } {
  if (lang === "es") return { ...f, fallback: false };
  const t = catalog?.quick(f.id, f.params ?? {});
  return t ? { ...f, title: t.title, text: t.text, fallback: false } : { ...f, fallback: true };
}

/** Regla de etiquetado: texto por id (`rule-*`) y fuente por URL. */
export function localiseLabellingRule(r: LabellingRule, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): LabellingRule & { fallback: boolean } {
  if (lang === "es") return { ...r, fallback: false };
  const t = catalog?.quick(r.id, {});
  const source = catalog?.source(r.source.url);
  return t && source ? { ...r, title: t.title, text: t.text, source, fallback: false } : { ...r, fallback: true };
}

/** Etiqueta de una opción de catálogo en el idioma pedido; si falta la traducción, la que se pasa (la española). */
export function localiseOption(list: OptionList, code: string, lang: Lang, fallbackLabel: string, catalog: RulesCatalog | undefined = getCatalog(lang)): string {
  return (lang === "es" ? undefined : catalog?.option(list, code)) ?? fallbackLabel;
}

export function localiseDeadline(d: Deadline, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): Deadline & { fallback: boolean } {
  if (lang === "es") return { ...d, fallback: false };
  const prefix = d.key.split("-")[0];
  const title = catalog && deadlinePrefixes.includes(prefix) ? catalog.deadlineTitle(prefix as DeadlinePrefix) : undefined;
  const period = catalog?.period(d.key);
  return title && period ? { ...d, title, period, fallback: false } : { ...d, fallback: true };
}
