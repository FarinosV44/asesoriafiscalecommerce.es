import type { PlatformLang } from "@/lib/platform-lang";

/** Formato de importes y fechas de «Plan y facturas». Módulo puro (sin servidor): lo usan las páginas, los componentes y las pruebas. */
const NUMBER_LOCALE: Record<PlatformLang, string> = { en: "en-IE", es: "es-ES" };
const DATE_LOCALE: Record<PlatformLang, string> = { en: "en-GB", es: "es-ES" };

/** Céntimos a euros con separador de miles: «290 €» en español y «€290» en inglés; con decimales solo si hacen falta. */
export function eur(cents: number, lang: PlatformLang): string {
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(NUMBER_LOCALE[lang], { style: "currency", currency: "EUR", minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2, useGrouping: "always" }).format(cents / 100);
}

/** Fecha larga y sin ambigüedad («14 January 2027», «14 de enero de 2027») en hora de Madrid. Un ISO inválido se devuelve tal cual. */
export function longDate(iso: string, lang: PlatformLang): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(DATE_LOCALE[lang], { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** Megabytes a texto («100 MB», «2 GB»). */
export function megabytes(mb: number, lang: PlatformLang): string {
  const nf = new Intl.NumberFormat(NUMBER_LOCALE[lang], { maximumFractionDigits: 1 });
  return mb >= 1024 ? `${nf.format(mb / 1024)} GB` : `${nf.format(mb)} MB`;
}

export const integer = (n: number, lang: PlatformLang): string => new Intl.NumberFormat(NUMBER_LOCALE[lang]).format(n);

/** Ahorro del pago anual frente a doce meses, en céntimos. */
export const yearlySaving = (monthly: number, yearly: number): number => Math.max(0, monthly * 12 - yearly) * 100;

/**
 * Aviso de éxito de `?r=` que se puede mostrar (F1, F9): solo si el estado GUARDADO lo respalda. Un valor desconocido, o un aviso que
 * el estado no confirma (la sincronización va por detrás del webhook, o alguien tocó la URL), no se pinta: la pantalla no promete lo
 * que no ve.
 */
export function agreedResult(r: string | undefined, view: { cancelAtPeriodEnd: boolean; interval: "month" | "year" | null; live: boolean }): "cancelled" | "reactivated" | "changed" | null {
  // Todos exigen una suscripción viva: sin ella no hay nada cancelado, reactivado ni cambiado (R5).
  if (!view.live) return null;
  if (r === "cancelled") return view.cancelAtPeriodEnd ? "cancelled" : null;
  if (r === "reactivated") return view.cancelAtPeriodEnd ? null : "reactivated";
  if (r === "changed") return view.interval === "year" ? "changed" : null;
  return null;
}
