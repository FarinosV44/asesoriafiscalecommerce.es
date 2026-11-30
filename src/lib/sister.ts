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

/** Servicios que solo prestamos aquí: si el visitante pide solo estos, su necesidad no es la fiscalidad nacional. */
const ECC_ONLY_SERVICES = new Set(["vat", "epr", "gpsr", "rep", "legal", "marketplace", "refund"]);

export type ReferralSelection = { establishment: string[]; markets: string[]; channels: string[]; volume: string; services?: string[]; situation?: string[] };

/**
 * ¿Le conviene al visitante saber que su IRPF, IVA nacional, cuota y renta los lleva el despacho hermano?
 * - Nunca con un problema urgente, con stock fuera (Amazon paneuropeo) o si solo pide servicios propios de ECC.
 * - Sí si está establecido en España y vende menos de 10.000 € al año fuera (tramo `lt10k`).
 * - Sí si solo vende en España, establecido aquí o aún sin empresa (el autónomo que se da de alta).
 */
export function needsDomesticReferral(sel: ReferralSelection): boolean {
  if (sel.situation?.includes("incident")) return false;
  if (sel.channels.includes("amazon_paneu")) return false;
  if (sel.services?.length && sel.services.every((s) => ECC_ONLY_SERVICES.has(s))) return false;
  if (sel.establishment.includes("ES") && sel.volume === "lt10k") return true;
  const onlySpain = sel.markets.length > 0 && sel.markets.every((m) => m === "ES");
  return onlySpain && (sel.establishment.includes("ES") || sel.establishment.includes("NONE"));
}
