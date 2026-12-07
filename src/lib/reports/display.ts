import { formatDay } from "@/lib/app/format";
import type { PlatformLang } from "@/lib/platform-lang";
import { isDateCell, isNumCell, type Cell } from "./csv";

const FORMATS = new Map<string, Intl.NumberFormat>();
function numberFormat(lang: PlatformLang, decimals: number): Intl.NumberFormat {
  const key = `${lang}|${decimals}`;
  let f = FORMATS.get(key);
  if (!f) FORMATS.set(key, (f = new Intl.NumberFormat(lang === "en" ? "en-IE" : "es-ES", { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: "always" })));
  return f;
}

/** Una celda tal como se lee en pantalla y en la ficha (números con el formato del idioma, fechas con el mes abreviado). */
export function displayCell(c: Cell, lang: PlatformLang): string {
  if (c === null) return "";
  if (typeof c === "string") return c;
  if (isNumCell(c)) return Number.isFinite(c.num) ? numberFormat(lang, Math.min(Math.max(c.decimals, 0), 6)).format(c.num) : "";
  if (isDateCell(c)) return formatDay(c.date, lang);
  return "";
}
