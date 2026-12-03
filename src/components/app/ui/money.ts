const cache = new Map<string, Intl.NumberFormat>();

function formatter(locale: string, round: boolean): Intl.NumberFormat {
  const key = `${locale}|${round ? "r" : "c"}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "EUR",
      minimumFractionDigits: round ? 0 : 2,
      maximumFractionDigits: round ? 0 : 2,
      useGrouping: "always",
    });
    cache.set(key, f);
  }
  return f;
}

/**
 * Importe en euros para el área privada: siempre con separador de miles («5.560,80 €», no «5560,80 €»), para que
 * las cifras de una misma pantalla y las columnas de una tabla se lean y se comparen igual. Las páginas públicas
 * siguen la norma de la RAE (sin separador en cuatro cifras) con sus propios formateadores.
 */
export function formatMoney(value: number, { round = false, locale = "es-ES" }: { round?: boolean; locale?: string } = {}): string {
  return formatter(locale, round).format(value);
}

/** Céntimos a euros formateados; «—» si no hay dato. */
export const formatCents = (cents: number | null | undefined, locale = "es-ES"): string => (cents == null ? "—" : formatMoney(cents / 100, { locale }));

const dayFormat = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * Fecha como «15/01/2026» en hora de Madrid. Un instante ISO con hora (`2026-01-15T23:30:00Z`) es ya el 16 en España;
 * una fecha sin hora (`2026-01-15`) es un día de calendario y se conserva tal cual.
 */
export function shortDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.split("-").reverse().join("/");
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dayFormat.format(d);
}
