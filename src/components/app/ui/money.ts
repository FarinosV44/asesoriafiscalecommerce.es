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

/** Fecha ISO (aaaa-mm-dd) como «15/01/2026». */
export const shortDate = (iso: string): string => iso.slice(0, 10).split("-").reverse().join("/");
