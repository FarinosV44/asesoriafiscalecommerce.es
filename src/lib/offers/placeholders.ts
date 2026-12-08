/**
 * Huecos sin rellenar («{{nombre}}») que deja el selector de respuestas tipo en las condiciones de una oferta. Una oferta con huecos
 * no se guarda ni se envía: el destinatario vería el texto a medias. Mismo patrón que la comprobación de la base en
 * `admin_offer_send` (supabase/migrations/20261208120000_offers_suplidos_discounts.sql). Módulo puro.
 */
export const OFFER_PLACEHOLDER_RE = /\{\{[a-z_]+\}\}/;

/** ¿Alguno de los textos tiene un hueco sin rellenar? */
export const hasUnfilledPlaceholder = (...texts: readonly (string | null | undefined)[]): boolean => texts.some((t) => typeof t === "string" && OFFER_PLACEHOLDER_RE.test(t));
