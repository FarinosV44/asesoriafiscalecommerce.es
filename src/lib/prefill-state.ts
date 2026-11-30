/**
 * Conversión de los parámetros de un enlace prellenado (ya leídos por `parseQuotePrefillLight`) a la selección inicial de
 * los formularios: `QuickQuote` (español) e `IntlQuote` (internacional). Pura y apta para el navegador: solo importa tipos
 * y el analizador ligero, nunca las reglas (una prueba vigila el grafo de importaciones).
 *
 * Las selecciones son parciales: solo traen lo que la URL dijo. Sin parámetros devuelven `{}` y el formulario queda como
 * siempre. Nunca contienen datos personales: el analizador no tiene parámetro para ellos.
 */
import type { ParsedPrefillLight } from "./prefill-light";

/** Forma de la selección de `QuickQuote` (los códigos de src/content/catalog.ts); coincide con `QuoteSelection`. */
export type QuoteSelectionPrefill = {
  establishment?: string[];
  markets?: string[];
  situation?: string[];
  services?: string[];
  channels?: string[];
  volume?: string;
};

/** Campos de la selección de `IntlQuote` que puede traer un enlace. Los de una sola respuesta van como lista de un elemento, como en el formulario. */
export type IntlSelectionPrefill = {
  country?: string;
  needs?: string[];
  materials?: string[];
  tonnes?: string[];
  flow?: string[];
  scheme?: string[];
};

export function quoteSelectionFromPrefill(p: ParsedPrefillLight): QuoteSelectionPrefill {
  const out: QuoteSelectionPrefill = {};
  // `servicio` (singular) no sustituye: se suma aparte (servicesToAddFromPrefill), como hacían las herramientas rápidas.
  const services = p.services.filter((s) => s !== p.legacyService);
  if (services.length) out.services = services;
  if (p.markets.length) out.markets = [...p.markets];
  if (p.establishment) out.establishment = [p.establishment];
  if (p.channels.length) out.channels = [...p.channels];
  if (p.volume) out.volume = p.volume;
  if (p.situation) out.situation = [p.situation];
  return out;
}

/** Servicios que el enlace suma a lo ya marcado sin sustituirlo (`?servicio=` de las herramientas rápidas, D-041). */
export const servicesToAddFromPrefill = (p: ParsedPrefillLight): string[] => (p.legacyService ? [p.legacyService] : []);

export function intlSelectionFromPrefill(p: ParsedPrefillLight): IntlSelectionPrefill {
  const out: IntlSelectionPrefill = {};
  if (p.country) out.country = p.country;
  if (p.needs.length) out.needs = [...p.needs];
  const f = p.eprFunnel;
  if (f?.materials?.length) out.materials = [...f.materials];
  if (f?.tonnes) out.tonnes = [f.tonnes];
  if (f?.flow) out.flow = [f.flow];
  if (f?.scheme) out.scheme = [f.scheme];
  return out;
}

/**
 * Aplica la selección de la URL sobre el estado actual: en cada campo que la URL trae, manda la URL (sustituye, no suma:
 * un enlace nuevo no hereda marcas viejas de la sesión); lo que no trae se queda como estaba. Los vacíos y `undefined` no cuentan.
 */
export function applyPrefill<T extends object>(base: T, prefill: { [K in keyof T]?: T[K] }): T {
  const out = { ...base };
  for (const k of Object.keys(prefill) as (keyof T)[]) {
    const v = prefill[k];
    if (v === undefined || (Array.isArray(v) && v.length === 0) || v === "") continue;
    out[k] = v as T[keyof T];
  }
  return out;
}
