/**
 * Catálogo compartido por los formularios, las herramientas y el correo de solicitudes.
 * Un único listado de códigos evita que cada embudo invente sus propias etiquetas.
 */

export const markets = [
  { code: "ES", label: "España" },
  { code: "DE", label: "Alemania" },
  { code: "FR", label: "Francia" },
  { code: "IT", label: "Italia" },
  { code: "PT", label: "Portugal" },
  { code: "NL", label: "Países Bajos" },
  { code: "BE", label: "Bélgica" },
  { code: "PL", label: "Polonia" },
  { code: "AT", label: "Austria" },
  { code: "SE", label: "Suecia" },
  { code: "IE", label: "Irlanda" },
  { code: "GB", label: "Reino Unido" },
  { code: "OTHER_EU", label: "Otros países de la UE" },
  { code: "NON_EU", label: "Fuera de la UE" },
] as const;

export type MarketCode = (typeof markets)[number]["code"];
export const EU_MARKETS: readonly MarketCode[] = ["ES", "DE", "FR", "IT", "PT", "NL", "BE", "PL", "AT", "SE", "IE", "OTHER_EU"];

export const establishments = [
  { code: "ES", label: "España" },
  { code: "EU", label: "Otro país de la UE" },
  { code: "GB", label: "Reino Unido" },
  { code: "NON_EU", label: "Fuera de la UE (China, EE. UU., otros)" },
  { code: "NONE", label: "Aún no tengo empresa" },
] as const;

export type EstablishmentCode = (typeof establishments)[number]["code"];

export const situations = [
  { code: "starting", label: "Voy a empezar a vender" },
  { code: "expanding", label: "Ya vendo y quiero ampliar a otros países" },
  { code: "regularize", label: "Vendo fuera y no sé si estoy al día" },
  { code: "incident", label: "Tengo un problema urgente (requerimiento, bloqueo, sanción)" },
  { code: "unknown", label: "No lo sé" },
] as const;

export const channels = [
  { code: "amazon_fba", label: "Amazon FBA" },
  { code: "amazon_paneu", label: "Amazon Pan-European FBA" },
  { code: "amazon_fbm", label: "Amazon FBM" },
  { code: "shopify", label: "Shopify" },
  { code: "woocommerce", label: "WooCommerce u otra tienda propia" },
  { code: "tiktok", label: "TikTok Shop" },
  { code: "miravia", label: "Miravia" },
  { code: "etsy_ebay", label: "Etsy o eBay" },
  { code: "other", label: "Otro canal" },
] as const;

export const serviceOptions = [
  { code: "vat", label: "Registro y declaraciones de IVA" },
  { code: "oss", label: "OSS / IOSS" },
  { code: "tax", label: "Asesoría fiscal ecommerce" },
  { code: "epr", label: "EPR y registro de envases" },
  { code: "gpsr", label: "Seguridad y cumplimiento de productos (GPSR)" },
  { code: "rep", label: "Representación fiscal o autorizada" },
  { code: "legal", label: "Asesoramiento jurídico ecommerce" },
  { code: "marketplace", label: "Suspensión o reclamación con un marketplace" },
  { code: "diagnostic", label: "Diagnóstico integral" },
  { code: "refund", label: "Recuperación de IVA extranjero" },
  { code: "other", label: "Otro / no lo tengo claro" },
] as const;

export const volumes = [
  { code: "lt10k", label: "Menos de 10.000 € al año fuera de mi país" },
  { code: "10k_100k", label: "Entre 10.000 € y 100.000 €" },
  { code: "100k_1m", label: "Entre 100.000 € y 1 M€" },
  { code: "gt1m", label: "Más de 1 M€" },
  { code: "unknown", label: "Todavía no lo sé" },
] as const;

export function labelOf(list: readonly { code: string; label: string }[], code: string): string {
  return list.find((i) => i.code === code)?.label ?? code;
}
