/**
 * Capa de traducción de los resultados de las reglas (U0: contrato; U2 rellena el catálogo inglés en `en.ts`).
 *
 * Las reglas emiten sus textos en español. El español es la identidad: no se traduce nada. Para otro idioma, un
 * `RulesCatalog` sustituye títulos, textos, plazos y fuentes por clave estable (el `id` del hallazgo). Si falta una
 * entrada, sale el texto español y el resultado lleva `fallback: true`; una prueba de cobertura (U2) impide que eso
 * llegue a producción. Puro: sin React ni Next.
 */
import type { Deadline } from "../calendar";
import { CALENDAR_VERSION } from "../calendar";
import { RULES_VERSION, type Finding } from "../engine";
import { QUICK_RULES_VERSION, type QuickFinding } from "../quick-tools";

export type Lang = "es" | "en";
export const langs: readonly Lang[] = ["es", "en"];
export const isLang = (v: unknown): v is Lang => v === "es" || v === "en";

/** Listas de opciones con etiqueta traducible (códigos de src/content/catalog.ts y de las reglas). */
export type OptionList = "markets" | "establishments" | "channels" | "products" | "services" | "situations" | "volumes" | "amazonPrograms" | "labellingCategories";

/** Prefijo de `Deadline.key` (`303-2027-1`, `oss-2027-1`, `ioss-2027-3`, `390-2026`...). */
export type DeadlinePrefix = "303" | "349" | "oss" | "ioss" | "intrastat" | "390";
const deadlinePrefixes: readonly string[] = ["303", "349", "oss", "ioss", "intrastat", "390"];

export interface RulesCatalog {
  /** Debe coincidir con RULES_VERSION, QUICK_RULES_VERSION y CALENDAR_VERSION: una prueba falla si cambian las reglas y no el catálogo. */
  forVersions: { engine: string; quick: string; calendar: string };
  /** Hallazgo de `engine.ts` por id. Las plantillas (`vat-{m}`, `pack-{m}`) reciben `market` con el sufijo del id. */
  finding(id: string, p: { market?: string }): { title: string; detail: string } | undefined;
  /** Hallazgo de `quick-tools.ts` por id (DAC7, representante fiscal, etiquetado). */
  quick(id: string): { title: string; text: string } | undefined;
  deadlineTitle(prefix: DeadlinePrefix): string | undefined;
  /** `oss-2027-1` a «Q1 2027»; `ioss-2027-3` a «March 2027». */
  period(deadlineKey: string): string | undefined;
  option(list: OptionList, code: string): string | undefined;
  /** EUR-Lex `/ES/` pasa a `/EN/` y la etiqueta se traduce; BOE y AEAT conservan la URL y llevan «(in Spanish)». */
  source(url: string): { label: string; url: string } | undefined;
  disclaimer(version: string): string;
}

/**
 * Catálogos por idioma distinto del español. U2: `import { en } from "./en"` y `{ en }`.
 * Mientras esté vacío, todo texto inglés sale en español con `fallback: true`.
 */
const catalogs: Partial<Record<Exclude<Lang, "es">, RulesCatalog>> = {};

export const getCatalog = (lang: Lang): RulesCatalog | undefined => (lang === "es" ? undefined : catalogs[lang]);

/** ¿El catálogo traduce las versiones de reglas vigentes? */
export function catalogMatchesRules(c: RulesCatalog): boolean {
  return c.forVersions.engine === RULES_VERSION && c.forVersions.quick === QUICK_RULES_VERSION && c.forVersions.calendar === CALENDAR_VERSION;
}

/** Aviso de las herramientas (el mismo texto que muestra la web española). */
export const disclaimerEs = (version: string): string =>
  `Resultado generado automáticamente con reglas generales (versión ${version}). Es una orientación, no un dictamen: la conclusión sobre tu caso requiere revisión profesional de tus datos.`;

export function disclaimer(lang: Lang, version: string, catalog: RulesCatalog | undefined = getCatalog(lang)): { text: string; fallback: boolean } {
  if (lang === "es") return { text: disclaimerEs(version), fallback: false };
  return catalog ? { text: catalog.disclaimer(version), fallback: false } : { text: disclaimerEs(version), fallback: true };
}

const marketOf = (id: string): string | undefined => /^(?:vat|pack)-(.+)$/.exec(id)?.[1];

/** `catalog` solo se pasa en pruebas; en producción sale del registro por idioma. */
export function localiseFinding(f: Finding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): Finding & { fallback: boolean } {
  if (lang === "es") return { ...f, fallback: false };
  const t = catalog?.finding(f.id, { market: marketOf(f.id) });
  return t ? { ...f, title: t.title, detail: t.detail, fallback: false } : { ...f, fallback: true };
}

export function localiseQuick(f: QuickFinding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): QuickFinding & { fallback: boolean } {
  if (lang === "es") return { ...f, fallback: false };
  const t = catalog?.quick(f.id);
  return t ? { ...f, title: t.title, text: t.text, fallback: false } : { ...f, fallback: true };
}

export function localiseDeadline(d: Deadline, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)): Deadline & { fallback: boolean } {
  if (lang === "es") return { ...d, fallback: false };
  const prefix = d.key.split("-")[0];
  const title = catalog && deadlinePrefixes.includes(prefix) ? catalog.deadlineTitle(prefix as DeadlinePrefix) : undefined;
  const period = catalog?.period(d.key);
  return title && period ? { ...d, title, period, fallback: false } : { ...d, fallback: true };
}
