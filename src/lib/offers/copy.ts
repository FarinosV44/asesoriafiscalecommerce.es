import { formatCents, type MoneyLang } from "./money";
import type { IntroPricing } from "./totals";

/**
 * Textos de oferta compartidos por el correo, la ficha del backoffice, el formulario y (O3) la página de la oferta, en español de España
 * e inglés natural (D-066). Módulo PURO. Aquí vive la redacción de lo que el cliente debe ver igual en todas partes: el precio de
 * entrada, los suplidos y el IVA orientativo.
 */
export type OfferLang = MoneyLang;

const PER: Record<OfferLang, Record<"month" | "quarter" | "year", string>> = {
  es: { month: "al mes", quarter: "al trimestre", year: "al año" },
  en: { month: "per month", quarter: "per quarter", year: "per year" },
};

/** «al mes», «al trimestre», «al año» (o su equivalente inglés) para una periodicidad recurrente; cadena vacía para el pago único. */
export function perPeriod(interval: string, lang: OfferLang): string {
  return interval === "month" || interval === "quarter" || interval === "year" ? PER[lang][interval] : "";
}

const FIRST: Record<OfferLang, Record<"month" | "quarter", (n: number) => string>> = {
  es: { month: (n) => (n === 1 ? "el primer mes" : `los ${n} primeros meses`), quarter: (n) => (n === 1 ? "el primer trimestre" : `los ${n} primeros trimestres`) },
  en: { month: (n) => (n === 1 ? "the first month" : `the first ${n} months`), quarter: (n) => (n === 1 ? "the first quarter" : `the first ${n} quarters`) },
};

/**
 * «5,00 € al mes los 3 primeros meses, después 10,00 € al mes» / «€5.00 per month for the first 3 months, then €10.00 per month».
 * Importes SIN IVA; el que llama añade la aclaración del IVA.
 */
export function introLine(intro: IntroPricing, interval: string, lang: OfferLang): string {
  const unit = interval === "quarter" ? "quarter" : "month";
  const per = perPeriod(unit, lang);
  const first = FIRST[lang][unit](intro.periods);
  const reduced = formatCents(intro.reducedCents, lang);
  const regular = formatCents(intro.regularCents, lang);
  return lang === "es" ? `${reduced} ${per} durante ${first}, después ${regular} ${per}` : `${reduced} ${per} for ${first}, then ${regular} ${per}`;
}

/** Qué son los suplidos, dicho igual en el correo y en la oferta. */
export const SUPLIDOS_NOTE: Record<OfferLang, string> = {
  es: "Los suplidos son gastos de terceros (por ejemplo notaría, registro o certificado de la FNMT) que pagamos por ti. Se facturan aparte, al coste y con justificante; no llevan el IVA de ECC y no se cobran al aceptar esta propuesta. El importe es una estimación.",
  en: "Third-party expenses (for example notary, registry or FNMT certificate fees) are costs we pay on your behalf. They are billed separately, at cost and with proof of payment; they carry no ECC VAT and are not charged when you accept this proposal. The amount is an estimate.",
};

/** El IVA de las cifras orientativas. El real lo calcula Stripe Tax al pagar (D-065). */
export const VAT_NOTE: Record<OfferLang, string> = {
  es: "El IVA de los honorarios es orientativo (tipo general del 21 %, si procede). El definitivo se calcula al pagar con tu país y tu NIF-IVA: con NIF-IVA de otro país de la UE suele aplicarse la inversión del sujeto pasivo, y fuera de la UE no suele haber IVA español.",
  en: "VAT on the fees is indicative (21% standard rate, if it applies). The final VAT is calculated when you pay, from your country and VAT number: with a VAT number from another EU country the reverse charge usually applies, and outside the EU there is usually no Spanish VAT.",
};

/** Texto por defecto de la línea de descuento de paquete («Descuento del paquete (10 %)»). */
export function defaultDiscountLabel(lang: OfferLang, percentText?: string): string {
  const base = lang === "es" ? "Descuento del paquete" : "Package discount";
  // Español «10 %» (con espacio), inglés «10%».
  return percentText ? `${base} (${percentText}${lang === "es" ? " %" : "%"})` : base;
}

/** Texto por defecto de la línea del precio reducido de entrada (es una línea informativa de la oferta recurrente). */
export function defaultIntroLabel(lang: OfferLang): string {
  return lang === "es" ? "Precio reducido de entrada" : "Introductory reduced price";
}

const DEFAULT_LABEL: Record<OfferLang, RegExp> = {
  es: /^(Descuento del paquete|Precio reducido de entrada)\b/,
  en: /^(Package discount|Introductory reduced price)\b/,
};

/**
 * Idioma de una oferta guardada (no se guarda: docs/OFFERS.md, D-089), para la página pública. Se infiere de los textos que pone el
 * sistema: los rótulos por defecto del descuento y del precio de entrada y los del catálogo (`catalogLabels`, en los dos idiomas). Gana el
 * idioma con más coincidencias; sin ninguna, o empatados, null (quien llama usa entonces el idioma de la plataforma).
 */
export function inferOfferLang(items: readonly { description: string }[], catalogLabels: readonly Record<OfferLang, string>[] = []): OfferLang | null {
  const es = new Set(catalogLabels.map((l) => l.es));
  const en = new Set(catalogLabels.map((l) => l.en));
  let votes = 0;
  for (const i of items) {
    const d = i.description.trim();
    if (DEFAULT_LABEL.es.test(d) || (es.has(d) && !en.has(d))) votes--;
    else if (DEFAULT_LABEL.en.test(d) || (en.has(d) && !es.has(d))) votes++;
  }
  return votes > 0 ? "en" : votes < 0 ? "es" : null;
}

/** Un importe negativo («−100,00 €») para mostrar un descuento en céntimos positivos. */
export const minusCents = (cents: number, lang: OfferLang): string => `−${formatCents(cents, lang)}`;
