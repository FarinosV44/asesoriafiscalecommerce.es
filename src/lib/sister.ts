import { sister } from "@/content/site";

/**
 * Derivación a Asesoría Fiscal Digital (D-044). Solo con necesidad real; nunca datos personales en la URL:
 * las UTM llevan el lugar del enlace y nada más.
 */
/**
 * Interruptor de la derivación (revisión del PR #66, B1): apagada hasta que asesoriafiscaldigital.es responda.
 * Se enciende con NEXT_PUBLIC_SISTER_LIVE=true en el entorno de compilación (Hostinger), sin tocar código.
 * Con el interruptor apagado no se muestra ningún bloque ni enlace hacia el despacho hermano.
 */
export function parseSisterLive(value: string | undefined): boolean {
  return value === "true";
}
export const sisterLive = parseSisterLive(process.env.NEXT_PUBLIC_SISTER_LIVE);

export const sisterPlaces = ["presupuesto", "asesoria-fiscal-ecommerce", "calendario", "hoja-de-ruta"] as const;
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
const ECC_ONLY_SERVICES = new Set(["epr", "gpsr", "rep", "legal", "marketplace", "refund"]);
/** «Registro y declaraciones de IVA» es de ECC solo si hay mercados fuera de España (D-044: IVA en otros países). */
const isEccOnly = (service: string, markets: string[]) => ECC_ONLY_SERVICES.has(service) || (service === "vat" && markets.some((m) => m !== "ES"));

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
  if (sel.services?.length && sel.services.every((s) => isEccOnly(s, sel.markets))) return false;
  if (sel.establishment.includes("ES") && sel.volume === "lt10k") return true;
  const onlySpain = sel.markets.length > 0 && sel.markets.every((m) => m === "ES");
  return onlySpain && (sel.establishment.includes("ES") || sel.establishment.includes("NONE"));
}
