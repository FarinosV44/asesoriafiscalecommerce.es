/**
 * Número de IVA intracomunitario: normalización y comprobación de forma por país, ANTES de consultar el VIES (D-097). Módulo puro,
 * sin E/S ni Next: lo usan la herramienta pública, la ruta del servidor, las acciones del área privada y las pruebas.
 *
 * Los países son códigos ISO (Grecia es `GR`); el VIES usa el prefijo de IVA (`EL` para Grecia): `viesCode` hace esa traducción. Irlanda
 * del Norte (`XI`) sigue en el VIES para las mercancías, no así Gran Bretaña (`GB`).
 *
 * Las expresiones son las de la lista de formatos de la Comisión Europea («VAT number structure»). Comprobar la forma NO dice que el
 * número exista: solo evita una consulta que el VIES rechazaría por forma. Un número con la forma correcta puede no estar dado de alta.
 */

/** Forma del número SIN el prefijo del país, en mayúsculas. */
const SHAPES: Readonly<Record<string, RegExp>> = {
  AT: /^U\d{8}$/,
  BE: /^[01]\d{9}$/,
  BG: /^\d{9,10}$/,
  CY: /^\d{8}[A-Z]$/,
  CZ: /^\d{8,10}$/,
  DE: /^\d{9}$/,
  DK: /^\d{8}$/,
  EE: /^\d{9}$/,
  ES: /^[A-Z0-9]\d{7}[A-Z0-9]$/,
  FI: /^\d{8}$/,
  FR: /^[0-9A-Z]{2}\d{9}$/,
  GR: /^\d{9}$/,
  HR: /^\d{11}$/,
  HU: /^\d{8}$/,
  IE: /^(?:\d{7}[A-Z]{1,2}|\d[A-Z+*]\d{5}[A-Z])$/,
  IT: /^\d{11}$/,
  LT: /^(?:\d{9}|\d{12})$/,
  LU: /^\d{8}$/,
  LV: /^\d{11}$/,
  MT: /^\d{8}$/,
  NL: /^\d{9}B\d{2}$/,
  PL: /^\d{10}$/,
  PT: /^\d{9}$/,
  RO: /^\d{2,10}$/,
  SE: /^\d{12}$/,
  SI: /^\d{8}$/,
  SK: /^\d{10}$/,
  XI: /^(?:\d{9}|\d{12}|GD\d{3}|HA\d{3})$/,
};

/** Países que admite la herramienta: los 27 de la UE y Irlanda del Norte, en el orden alfabético de su código. */
export const VIES_COUNTRIES: readonly string[] = Object.keys(SHAPES);

/** Prefijo que el VIES espera para un país ISO (solo cambia Grecia). */
export const viesCode = (country: string): string => (country === "GR" ? "EL" : country);

/** País ISO a partir de lo que escribe la persona (`EL` y `GR` valen para Grecia); null si no es uno admitido. */
export function parseCountry(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const c = raw.trim().toUpperCase();
  const iso = c === "EL" ? "GR" : c;
  return Object.hasOwn(SHAPES, iso) ? iso : null;
}

/** Tope del texto que se procesa: más que cualquier número real y lo bastante corto para que ninguna expresión regular cueste. */
const MAX_RAW = 40;

/** Quita espacios, puntos, guiones, barras y los espacios invisibles habituales al copiar de una factura; pasa a mayúsculas. */
export function cleanVatInput(raw: string): string {
  return raw.normalize("NFKC").replace(/[\s.\-/ ​‌‍‐-―﻿]/g, "").toUpperCase();
}

export type VatIssue = "empty" | "too_long" | "bad_characters" | "wrong_country_prefix" | "bad_format";

export type NormalisedVat = { ok: true; country: string; number: string } | { ok: false; issue: VatIssue };

/**
 * Normaliza y valida. `country` es el país ISO elegido; el número puede llevar el prefijo (`ES`, `EL` o `GR` para Grecia), que se
 * quita si hace falta. Con el prefijo de OTRO país admitido y un resto con la forma de ese país, dice `wrong_country_prefix` en vez de
 * `bad_format` (error típico al elegir mal el desplegable). El número devuelto no lleva prefijo.
 */
export function normaliseVat(country: unknown, raw: unknown): NormalisedVat {
  const cc = parseCountry(country);
  if (!cc || typeof raw !== "string") return { ok: false, issue: "bad_format" };
  if (raw.length > MAX_RAW) return { ok: false, issue: "too_long" };
  const cleaned = cleanVatInput(raw);
  if (cleaned.length === 0) return { ok: false, issue: "empty" };
  if (!/^[A-Z0-9+*]+$/.test(cleaned)) return { ok: false, issue: "bad_characters" };
  const shape = SHAPES[cc]!;
  if (shape.test(cleaned)) return { ok: true, country: cc, number: cleaned };
  for (const prefix of cc === "GR" ? ["EL", "GR"] : [cc]) {
    if (cleaned.startsWith(prefix) && shape.test(cleaned.slice(prefix.length))) return { ok: true, country: cc, number: cleaned.slice(prefix.length) };
  }
  const otherCc = parseCountry(cleaned.slice(0, 2));
  if (otherCc && otherCc !== cc && SHAPES[otherCc]!.test(cleaned.slice(2))) return { ok: false, issue: "wrong_country_prefix" };
  return { ok: false, issue: "bad_format" };
}

/** `ES` + `B12345678` → `ESB12345678`, el número con el prefijo del VIES. Solo para mostrar. */
export const displayVat = (country: string, number: string): string => `${viesCode(country)}${number}`;

/** Las formas por país (para la prueba que las compara con `app_private.vies_vat_format_ok` de la base de datos). */
export const VAT_SHAPES: Readonly<Record<string, RegExp>> = SHAPES;
