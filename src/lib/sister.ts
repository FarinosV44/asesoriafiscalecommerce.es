import { sister } from "@/content/site";

/**
 * Derivación a Asesoría Fiscal Digital (D-044). Solo con necesidad real; nunca datos personales en la URL:
 * las UTM llevan el lugar del enlace y nada más.
 */
export const sisterPlaces = ["presupuesto", "asesoria-fiscal-ecommerce", "calendario"] as const;
export type SisterPlace = (typeof sisterPlaces)[number];

export function sisterUrl(place: SisterPlace, path = "/"): string {
  const u = new URL(path, sister.url);
  u.search = new URLSearchParams({
    utm_source: "asesoriafiscalecommerce",
    utm_medium: "referral",
    utm_campaign: "cross-sell",
    utm_content: place,
  }).toString();
  return u.toString();
}

/** Canales de tienda propia o de venta de particulares a particulares con los que suele empezar un autónomo. */
const STARTER_CHANNELS = new Set(["etsy_ebay", "woocommerce"]);

export type ReferralSelection = { establishment: string[]; markets: string[]; channels: string[]; volume: string };

/**
 * ¿Le conviene al visitante saber que su IRPF, IVA nacional, cuota y renta los lleva el despacho hermano?
 * Solo si está establecido en España y además:
 * - vende menos de 10.000 € al año a otros países de la UE (tramo `lt10k`: su IVA sigue tributando en España), o
 * - solo vende en España con Etsy, eBay o tienda propia (el autónomo que empieza).
 * Con Amazon paneuropeo hay stock fuera y el caso es nuestro: no se deriva.
 */
export function needsDomesticReferral(sel: ReferralSelection): boolean {
  if (!sel.establishment.includes("ES")) return false;
  if (sel.channels.includes("amazon_paneu")) return false;
  if (sel.volume === "lt10k") return true;
  const onlySpain = sel.markets.length > 0 && sel.markets.every((m) => m === "ES");
  return onlySpain && sel.channels.some((c) => STARTER_CHANNELS.has(c));
}
