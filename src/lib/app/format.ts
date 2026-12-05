import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Formatos de fecha e importe del área privada por idioma de la plataforma (D-066). Puros y deterministas: fijan la zona (UTC para
 * un día de calendario, que no es un instante) y la moneda (EUR), para que el servidor y el navegador pinten lo mismo.
 */
const DAY: Record<PlatformLang, Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }),
  es: new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }),
};

const EUR: Record<PlatformLang, Intl.NumberFormat> = {
  en: new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", useGrouping: "always" }),
  es: new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" }),
};

/** Día de calendario AAAA-MM-DD → «5 Dec 2026» / «5 dic 2026». Un valor que no es una fecha real se devuelve tal cual. */
export function formatDay(iso: string, lang: PlatformLang): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? iso : DAY[lang].format(t);
}

/** Céntimos → «€1,234.56» / «1234,56 €» con separador de miles, siempre con céntimos (cerca del umbral, 9.999,50 no es 10.000). */
export function formatEuros(cents: number, lang: PlatformLang): string {
  return EUR[lang].format(cents / 100);
}
