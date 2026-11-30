/**
 * Capa de traducción de los resultados de las reglas: registro de catálogos por idioma sobre el núcleo (`core.ts`).
 * Es lo que usan el servidor, el MCP (U1) y las pruebas: `localise*(x, lang)` toma el catálogo del registro. El código de
 * cliente de las herramientas importa `core.ts` y recibe el catálogo por contexto, para que las páginas españolas no carguen `en.ts`.
 *
 * Claves de catálogo (una clave, un texto): ver core.ts.
 */
import type { Deadline } from "../calendar";
import type { Finding } from "../engine";
import type { LabellingRule, QuickFinding } from "../quick-tools";
import * as core from "./core";
import { en } from "./en";
import type { Lang, OptionList, RulesCatalog } from "./core";

export { catalogMatchesRules, disclaimerEs, isLang, langs } from "./core";
export type { DeadlinePrefix, FindingParams, Lang, OptionList, QuickParams, RulesCatalog } from "./core";

/** Catálogos por idioma distinto del español. Un idioma sin catálogo sale en español con `fallback: true`. */
const catalogs: Partial<Record<Exclude<Lang, "es">, RulesCatalog>> = { en };

export const getCatalog = (lang: Lang): RulesCatalog | undefined => (lang === "es" ? undefined : catalogs[lang]);

/** `catalog` solo se pasa en pruebas; en producción sale del registro por idioma. */
export function disclaimer(lang: Lang, version: string, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.disclaimer(lang, version, catalog);
}

export function localiseFinding(f: Finding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.localiseFinding(f, lang, catalog);
}

export function localiseQuick(f: QuickFinding, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.localiseQuick(f, lang, catalog);
}

/** Regla de etiquetado: texto por id (`rule-*`) y fuente por URL. */
export function localiseLabellingRule(r: LabellingRule, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.localiseLabellingRule(r, lang, catalog);
}

/** Etiqueta de una opción de catálogo en el idioma pedido; si falta la traducción, la que se pasa (la española). */
export function localiseOption(list: OptionList, code: string, lang: Lang, fallbackLabel: string, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.localiseOption(list, code, lang, fallbackLabel, catalog);
}

export function localiseDeadline(d: Deadline, lang: Lang, catalog: RulesCatalog | undefined = getCatalog(lang)) {
  return core.localiseDeadline(d, lang, catalog);
}
