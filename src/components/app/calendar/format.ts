import type { CalendarCopy } from "@/content/platform/calendar-copy";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Fechas del calendario (unidad D6): un plazo es un día de calendario («AAAA-MM-DD»), no un instante, así que se formatea en UTC
 * sin desplazar de día. Formateadores por idioma (en-GB y es-ES: día-mes-año). Sin dependencias de servidor: los usa el cliente.
 */
const LOCALE: Record<PlatformLang, string> = { en: "en-GB", es: "es-ES" };
const cache = new Map<string, Intl.DateTimeFormat>();

function fmt(lang: PlatformLang, key: string, opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = `${lang}|${key}`;
  let f = cache.get(k);
  if (!f) {
    f = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "UTC", ...opts });
    cache.set(k, f);
  }
  return f;
}

const at = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);

/** «Mon, 1 Feb 2027» / «lun, 1 feb 2027». */
export const formatDay = (iso: string, lang: PlatformLang): string => fmt(lang, "day", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(at(iso));

/** «1 Feb 2027» / «1 feb 2027» (sin día de la semana). */
export const formatDate = (iso: string, lang: PlatformLang): string => fmt(lang, "date", { day: "numeric", month: "short", year: "numeric" }).format(at(iso));

/** Fecha de un instante ISO con hora (p. ej. «último uso»), como día de calendario en hora de Madrid. */
export function formatInstant(iso: string, lang: PlatformLang): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(LOCALE[lang], { timeZone: "Europe/Madrid", day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** «February 2027» / «febrero de 2027». `month` es 0 a 11. */
export const formatMonth = (year: number, month: number, lang: PlatformLang): string => fmt(lang, "month", { month: "long", year: "numeric" }).format(new Date(Date.UTC(year, month, 1)));

/** Etiqueta relativa de un plazo abierto: «Today», «Tomorrow», «In 5 days», «3 days ago». */
export function relativeLabel(daysLeft: number, rel: CalendarCopy["rel"]): string {
  if (daysLeft === 0) return rel.today;
  if (daysLeft === 1) return rel.tomorrow;
  return daysLeft > 0 ? rel.inDays(daysLeft) : rel.overdueDays(-daysLeft);
}

/** Primer día de la semana: lunes. Posición (0 a 6) del día 1 del mes. */
export const firstWeekdayOffset = (year: number, month: number): number => (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

export const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Primera letra en mayúscula («diciembre de 2026» → «Diciembre de 2026»); no toca el resto como hace `text-transform: capitalize`. */
export const cap = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);
