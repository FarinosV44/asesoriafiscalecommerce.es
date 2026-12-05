import type { FormLocale, IntentKey } from "./intl/types";

/**
 * Honorarios orientativos aprobados por el propietario el 30/11/2026 (D-037) y subidos un 20–25 % el mismo día (D-047),
 * a partir de las propuestas de
 * #61–#63. Sin IVA y sin tasas, impuestos, contribuciones a sistemas colectivos (SCRAP) ni costes de terceros.
 * Cada lista sigue el orden de las modalidades de la página; `null` = presupuesto a medida.
 */
export type Fee = { from: number; to?: number; unit: "once" | "year" | "month" | "each"; startingAt?: boolean };

export const feesByIntent: Partial<Record<IntentKey, (Fee | null)[]>> = {
  // Alta y registro · representación anual · declaraciones · paquete integral (primer año)
  "epr-rep": [{ from: 230, unit: "once" }, { from: 420, to: 590, unit: "year" }, { from: 180, unit: "each" }, { from: 710, to: 950, unit: "year" }],
  // Registro · registro y SCRAP · declaraciones
  packaging: [{ from: 230, unit: "once" }, null, { from: 180, unit: "each" }],
  // NIF y alta en IVA · declaraciones periódicas · gestión recurrente
  vat: [{ from: 350, to: 470, unit: "once" }, { from: 110, unit: "each", startingAt: true }, { from: 119, unit: "month", startingAt: true }],
  // Alta (NIF y alta en IVA, D-047) · representación anual · declaraciones · asesoramiento internacional
  "fiscal-rep": [{ from: 230, to: 470, unit: "once" }, { from: 590, to: 900, unit: "year" }, { from: 110, unit: "each", startingAt: true }, null],
  // Revisión jurídica · coordinación · persona responsable (según cartera de productos)
  gpsr: [null, null, { from: 590, unit: "year", startingAt: true }],
};

/** Páginas españolas de representación: mismo criterio, por modalidad. */
export const feesByEsSlug: Record<string, (Fee | null)[]> = {
  "representante-autorizado-epr": feesByIntent["epr-rep"]!,
  // NIF y alta · representación anual · declaraciones · gestión recurrente
  "representacion-fiscal": [{ from: 230, to: 470, unit: "once" }, { from: 590, to: 900, unit: "year" }, { from: 110, unit: "each", startingAt: true }, { from: 119, unit: "month", startingAt: true }],
  // Asesoramiento y auditoría · revisión documental · coordinación · representación
  "gpsr-seguridad-productos": [null, null, null, { from: 590, unit: "year", startingAt: true }],
};

const words: Record<FormLocale, { from: string; once: string; year: string; month: string; each: string; vat: string; quote: string }> = {
  es: { from: "desde", once: "", year: "/año", month: "/mes", each: "por declaración", vat: "+ IVA", quote: "Presupuesto a medida" },
  en: { from: "from", once: "", year: "/year", month: "/month", each: "per return", vat: "+ VAT", quote: "Tailored quote" },
  fr: { from: "à partir de", once: "", year: "/an", month: "/mois", each: "par déclaration", vat: "HT", quote: "Devis sur mesure" },
  de: { from: "ab", once: "", year: "/Jahr", month: "/Monat", each: "pro Meldung", vat: "zzgl. MwSt.", quote: "Individuelles Angebot" },
  it: { from: "da", once: "", year: "/anno", month: "/mese", each: "per dichiarazione", vat: "+ IVA", quote: "Preventivo su misura" },
  nl: { from: "vanaf", once: "", year: "/jaar", month: "/maand", each: "per aangifte", vat: "excl. btw", quote: "Offerte op maat" },
};

const numLocale: Record<FormLocale, string> = { es: "es-ES", en: "en-IE", fr: "fr-FR", de: "de-DE", it: "it-IT", nl: "nl-NL" };

/** «350–490 €/año + IVA», «from €90 per return + VAT», «Presupuesto a medida». */
export function formatFee(fee: Fee | null | undefined, l: FormLocale): string {
  const w = words[l];
  if (!fee) return w.quote;
  const n = (v: number) => new Intl.NumberFormat(numLocale[l], { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);
  const plain = (v: number) => new Intl.NumberFormat(numLocale[l], { maximumFractionDigits: 0 }).format(v);
  // Un solo símbolo en los rangos: «350–490 €» o «€350–490».
  const prefix = n(1).trim().startsWith("€");
  const amount = fee.to ? (prefix ? `${n(fee.from)}–${plain(fee.to)}` : `${plain(fee.from)}–${n(fee.to)}`) : n(fee.from);
  const unit = fee.unit === "each" ? ` ${w.each}` : w[fee.unit];
  return `${fee.startingAt ? `${w.from} ` : ""}${amount}${unit} ${w.vat}`.replace(/[ \t\n]+/g, " ").trim(); // sin \s: conserva el espacio duro entre cifra y «€» («desde 119 €/mes»)
}
