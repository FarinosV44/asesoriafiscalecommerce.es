import type { PlatformLang } from "@/lib/platform-lang";

/**
 * CSV de los informes del área privada (unidad REPORTS). Módulo PURO (sin E/S ni Next).
 *
 * Formato para hojas de cálculo: UTF-8 con BOM (Excel lo necesita para leer bien las tildes), CRLF, y el separador y la coma decimal de
 * cada idioma (inglés: «,» y «.»; español: «;» y «,», que es lo que abre bien Excel en una configuración regional española).
 *
 * Protección frente a inyección de fórmulas (OWASP «CSV injection»): una celda de TEXTO que empiece por = + - @ tabulador o retorno de
 * carro (también tras espacios o controles, y si lo que sigue a un separador o a un salto de línea DENTRO de la celda lo hace, por si un
 * importador parte la celda) se antepone con una comilla simple, y la hoja la trata como texto. Los números NO son texto: se escriben
 * desde un `number` finito con nuestro propio formato (un importe negativo es «-12,50» y no se convierte en «'-12,50»). Los textos que
 * escribió la empresa (nombre de producto, SKU, número de registro, título de un plazo propio) son los que pasan por la protección.
 */

/** Número con los decimales que se enseñan; se escribe sin separador de miles. */
export interface NumCell {
  num: number;
  decimals: number;
}
/** Día de calendario AAAA-MM-DD. En el CSV va tal cual (ordenable y sin ambigüedad); en pantalla se formatea. */
export interface DateCell {
  date: string;
}
export type Cell = string | null | NumCell | DateCell;

export const isNumCell = (c: Cell): c is NumCell => typeof c === "object" && c !== null && "num" in c;
export const isDateCell = (c: Cell): c is DateCell => typeof c === "object" && c !== null && "date" in c;

export const separatorOf = (lang: PlatformLang): "," | ";" => (lang === "es" ? ";" : ",");

// Inicio de fórmula al comienzo de la celda (tras espacios o controles) o justo tras un separador o salto interno.
// eslint-disable-next-line no-control-regex
const FORMULA_START = /^[\t\r]|(^|[;,\t\r\n])[\s\u0000-\u001f]*[=+\-@]/;
const NEEDS_QUOTES = /[",;\t\r\n]/;

/** Texto → celda CSV segura: protegido contra fórmulas y entrecomillado si lleva separador, comillas o saltos. */
export function csvText(value: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  let s = String(value);
  if (FORMULA_START.test(s)) s = `'${s}`;
  return NEEDS_QUOTES.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Número finito con `decimals` decimales y la coma decimal del idioma; cualquier otra cosa (NaN, Infinity) es una celda vacía. */
export function csvNumber(n: NumCell, lang: PlatformLang): string {
  if (!Number.isFinite(n.num)) return "";
  const s = n.num.toFixed(Math.min(Math.max(Math.trunc(n.decimals), 0), 6));
  const out = lang === "es" ? s.replace(".", ",") : s;
  // `-0,00` no es un importe: se escribe `0,00`.
  return /^-0([.,]0+)?$/.test(out) ? out.slice(1) : out;
}

/** Una celda tal como va en el CSV. */
export function csvCell(c: Cell, lang: PlatformLang): string {
  if (c === null) return "";
  if (typeof c === "string") return csvText(c);
  if (isNumCell(c)) return csvNumber(c, lang);
  // Una fecha solo se escribe tal cual si tiene la forma AAAA-MM-DD; si no, se trata como el texto que sea (y se protege).
  return /^\d{4}-\d{2}-\d{2}$/.test(c.date) ? c.date : csvText(c.date);
}

export interface CsvTable {
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  /** Líneas de texto al pie, tras una fila en blanco (aviso de estimación, empresa y fecha). */
  footer?: readonly string[];
}

/** Tabla → texto CSV con BOM y CRLF. Las filas más cortas que la cabecera se rellenan; las más largas se recortan. */
export function toCsv(table: CsvTable, lang: PlatformLang): string {
  const sep = separatorOf(lang);
  const width = table.columns.length;
  const lines = [table.columns.map((c) => csvText(c)).join(sep)];
  for (const row of table.rows) lines.push(Array.from({ length: width }, (_, i) => csvCell(row[i] ?? null, lang)).join(sep));
  if (table.footer && table.footer.length > 0) {
    lines.push("");
    for (const f of table.footer) lines.push(csvText(f));
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
