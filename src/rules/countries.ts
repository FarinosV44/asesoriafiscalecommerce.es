/**
 * Países del área privada (D2, docs/APP-DESIGN.md §4.1). Etiquetas fijas en inglés (idioma por defecto de la plataforma) y en
 * español de España, sin `Intl.DisplayNames` (D-025), para que el servidor y el navegador pinten lo mismo. Códigos ISO 3166-1
 * alfa-2, como `country_registrations.country` (Grecia es `GR`, no el prefijo de IVA `EL`).
 *
 * Puro: sin React, Next ni E/S.
 */
import type { Lang } from "./i18n/core";

type Entry = { code: string; es: string; en: string };

export const EU27 = [
  { code: "AT", es: "Austria", en: "Austria" },
  { code: "BE", es: "Bélgica", en: "Belgium" },
  { code: "BG", es: "Bulgaria", en: "Bulgaria" },
  { code: "CY", es: "Chipre", en: "Cyprus" },
  { code: "CZ", es: "República Checa", en: "Czechia" },
  { code: "DE", es: "Alemania", en: "Germany" },
  { code: "DK", es: "Dinamarca", en: "Denmark" },
  { code: "EE", es: "Estonia", en: "Estonia" },
  { code: "ES", es: "España", en: "Spain" },
  { code: "FI", es: "Finlandia", en: "Finland" },
  { code: "FR", es: "Francia", en: "France" },
  { code: "GR", es: "Grecia", en: "Greece" },
  { code: "HR", es: "Croacia", en: "Croatia" },
  { code: "HU", es: "Hungría", en: "Hungary" },
  { code: "IE", es: "Irlanda", en: "Ireland" },
  { code: "IT", es: "Italia", en: "Italy" },
  { code: "LT", es: "Lituania", en: "Lithuania" },
  { code: "LU", es: "Luxemburgo", en: "Luxembourg" },
  { code: "LV", es: "Letonia", en: "Latvia" },
  { code: "MT", es: "Malta", en: "Malta" },
  { code: "NL", es: "Países Bajos", en: "Netherlands" },
  { code: "PL", es: "Polonia", en: "Poland" },
  { code: "PT", es: "Portugal", en: "Portugal" },
  { code: "RO", es: "Rumanía", en: "Romania" },
  { code: "SE", es: "Suecia", en: "Sweden" },
  { code: "SI", es: "Eslovenia", en: "Slovenia" },
  { code: "SK", es: "Eslovaquia", en: "Slovakia" },
] as const satisfies readonly Entry[];

export type Eu27Code = (typeof EU27)[number]["code"];

/** Países fuera de la UE con etiqueta propia: Reino Unido (mercado del catálogo) y los vecinos habituales. */
export const OTHER_COUNTRIES = [
  { code: "GB", es: "Reino Unido", en: "United Kingdom" },
  { code: "CH", es: "Suiza", en: "Switzerland" },
  { code: "NO", es: "Noruega", en: "Norway" },
] as const satisfies readonly Entry[];

/** Filas que no son un país: requisitos de toda la UE, la tarjeta «Otros países de la UE» y lo que queda fuera de la UE. */
export type PseudoCountry = "EU" | "OTHER_EU" | "NON_EU";
export const pseudoCountryLabel: Record<Lang, Record<PseudoCountry, string>> = {
  en: {
    EU: "European Union (any Member State)",
    OTHER_EU: "Other EU countries",
    NON_EU: "Outside the EU: not tracked here",
  },
  es: {
    EU: "Unión Europea (cualquier Estado miembro)",
    OTHER_EU: "Otros países de la UE",
    NON_EU: "Fuera de la UE: no lo seguimos aquí",
  },
};

const ALL: readonly Entry[] = [...EU27, ...OTHER_COUNTRIES];
const EU_SET: ReadonlySet<string> = new Set(EU27.map((c) => c.code));
const BY_CODE: ReadonlyMap<string, Entry> = new Map(ALL.map((c) => [c.code, c]));

export const isEu27 = (code: string): code is Eu27Code => EU_SET.has(code);
export const isIsoCountry = (code: string): boolean => /^[A-Z]{2}$/.test(code);
const isPseudo = (c: string): c is PseudoCountry => c === "EU" || c === "OTHER_EU" || c === "NON_EU";

/** Etiqueta en el idioma pedido (inglés por defecto). Un código sin etiqueta se muestra tal cual: no se inventa un nombre. */
export function countryLabel(code: string, lang: Lang = "en"): string {
  if (isPseudo(code)) return pseudoCountryLabel[lang][code];
  return BY_CODE.get(code)?.[lang] ?? code;
}

/** Orden alfabético por la etiqueta de cada idioma, calculado una vez (no depende del orden de la lista). */
const ORDER: Record<Lang, ReadonlyMap<string, number>> = {
  en: new Map([...ALL].sort((a, b) => a.en.localeCompare(b.en, "en")).map((c, i) => [c.code, i])),
  es: new Map([...ALL].sort((a, b) => a.es.localeCompare(b.es, "es")).map((c, i) => [c.code, i])),
};
const PSEUDO_ORDER: Record<PseudoCountry, number> = { EU: 1, OTHER_EU: 2, NON_EU: 3 };

/** Orden de presentación: países con etiqueta por nombre; después, códigos sin etiqueta; al final, las pseudofilas. */
export function compareCountries(a: string, b: string, lang: Lang = "en"): number {
  const order = ORDER[lang];
  const rank = (c: string): [number, number, string] => (isPseudo(c) ? [2, PSEUDO_ORDER[c], c] : order.has(c) ? [0, order.get(c)!, c] : [1, 0, c]);
  const [ga, ia, ca] = rank(a);
  const [gb, ib, cb] = rank(b);
  return ga - gb || ia - ib || (ca < cb ? -1 : ca > cb ? 1 : 0);
}
