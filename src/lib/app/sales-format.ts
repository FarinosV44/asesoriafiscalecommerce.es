import type { PlatformLang } from "@/lib/platform-lang";
import { formatDay } from "./format";

/**
 * Etiquetas de periodos de `/app/ventas/` por idioma de la plataforma (D-066). Puras y deterministas: fijan la zona (UTC: un mes de
 * calendario no es un instante) para que el servidor y el navegador pinten lo mismo.
 */
const LOCALE: Record<PlatformLang, string> = { en: "en-GB", es: "es-ES" };
const SHORT: Record<PlatformLang, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat(LOCALE.en, { timeZone: "UTC", month: "short", year: "numeric" }),
  es: new Intl.DateTimeFormat(LOCALE.es, { timeZone: "UTC", month: "short", year: "numeric" }),
};
const LONG: Record<PlatformLang, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat(LOCALE.en, { timeZone: "UTC", month: "long" }),
  es: new Intl.DateTimeFormat(LOCALE.es, { timeZone: "UTC", month: "long" }),
};

/** `AAAA-MM` → «Mar 2026» / «mar 2026». Un valor que no es un mes real se devuelve tal cual. */
export function periodLabel(period: string, lang: PlatformLang): string {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  return m ? SHORT[lang].format(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)) : period;
}

/** Nombre del mes (1 a 12) con la inicial en mayúscula: «March» / «Marzo». */
export function monthName(month: number, lang: PlatformLang): string {
  const name = LONG[lang].format(Date.UTC(2026, month - 1, 1));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const next = (p: string): string => {
  const y = Number(p.slice(0, 4));
  const m = Number(p.slice(5, 7));
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * Meses que cubre una importación: uno («Mar 2026»), un tramo seguido («Jan 2026 – Mar 2026») o, si hay huecos, los tres primeros y
 * «+n más». `periods` ordenados y sin repetidos.
 */
export function periodsSummary(periods: readonly string[], lang: PlatformLang, more: (n: number) => string): string {
  if (periods.length === 0) return "";
  if (periods.length === 1) return periodLabel(periods[0], lang);
  const contiguous = periods.every((p, i) => i === 0 || p === next(periods[i - 1]));
  if (contiguous) return `${periodLabel(periods[0], lang)} – ${periodLabel(periods[periods.length - 1], lang)}`;
  const shown = periods.slice(0, 3).map((p) => periodLabel(p, lang));
  return periods.length > 3 ? `${shown.join(", ")} ${more(periods.length - 3)}` : shown.join(", ");
}

/** Instante ISO (timestamptz) → día en el idioma de la plataforma. */
export function stampDay(iso: string, lang: PlatformLang): string {
  return formatDay(iso.slice(0, 10), lang);
}
