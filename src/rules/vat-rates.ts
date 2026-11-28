/**
 * Tipos generales de IVA de los 27 Estados miembros (issue #23). Solo el tipo general: los
 * reducidos dependen del producto y se ven caso por caso. Hay que contrastarlos con la base TEDB
 * de la Comisión antes de cada revisión y actualizar `VAT_RATES_CHECKED`.
 */
export const VAT_RATES_CHECKED = "2026-11-28";
export const VAT_RATES_REVIEW: "pending" | "approved" = "pending";

export const vatRates = [
  { code: "DE", name: "Alemania", rate: 19 },
  { code: "AT", name: "Austria", rate: 20 },
  { code: "BE", name: "Bélgica", rate: 21 },
  { code: "BG", name: "Bulgaria", rate: 20 },
  { code: "CY", name: "Chipre", rate: 19 },
  { code: "HR", name: "Croacia", rate: 25 },
  { code: "DK", name: "Dinamarca", rate: 25 },
  { code: "SK", name: "Eslovaquia", rate: 23 },
  { code: "SI", name: "Eslovenia", rate: 22 },
  { code: "ES", name: "España", rate: 21 },
  { code: "EE", name: "Estonia", rate: 24 },
  { code: "FI", name: "Finlandia", rate: 25.5 },
  { code: "FR", name: "Francia", rate: 20 },
  { code: "GR", name: "Grecia", rate: 24 },
  { code: "HU", name: "Hungría", rate: 27 },
  { code: "IE", name: "Irlanda", rate: 23 },
  { code: "IT", name: "Italia", rate: 22 },
  { code: "LV", name: "Letonia", rate: 21 },
  { code: "LT", name: "Lituania", rate: 21 },
  { code: "LU", name: "Luxemburgo", rate: 17 },
  { code: "MT", name: "Malta", rate: 18 },
  { code: "NL", name: "Países Bajos", rate: 21 },
  { code: "PL", name: "Polonia", rate: 23 },
  { code: "PT", name: "Portugal", rate: 23 },
  { code: "CZ", name: "República Checa", rate: 21 },
  { code: "RO", name: "Rumanía", rate: 21 },
  { code: "SE", name: "Suecia", rate: 25 },
] as const;

export type VatCountry = (typeof vatRates)[number]["code"];

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Desglose de un importe. `mode: "net"` = el importe es sin IVA; `"gross"` = ya lo incluye
 * (lo habitual en un precio de venta a consumidor).
 */
export function vatBreakdown(amount: number, rate: number, mode: "net" | "gross") {
  if (!Number.isFinite(amount) || amount < 0) return null;
  const net = mode === "net" ? amount : amount / (1 + rate / 100);
  const vat = net * (rate / 100);
  return { net: round2(net), vat: round2(vat), gross: round2(net + vat) };
}

/** Mismo precio a consumidor en todos los países: cuánto te queda neto en cada uno. */
export function compareGrossPrice(gross: number) {
  return vatRates
    .map((c) => ({ ...c, ...vatBreakdown(gross, c.rate, "gross")! }))
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name, "es"));
}
