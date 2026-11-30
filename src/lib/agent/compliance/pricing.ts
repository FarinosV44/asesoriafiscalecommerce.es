/**
 * Honorarios orientativos publicados, leídos de la fuente única (`fees.ts`, `prices.ts`); el MCP no tiene cifras
 * propias (D-037, D-040). Solo se devuelven los de páginas publicadas (`ctx.isListed`), igual que el resto.
 */
import { feesByEsSlug, feesByIntent, formatFee } from "@/content/fees";
import { intlByKey, intlPath } from "@/content/intl";
import type { IntentKey } from "@/content/intl/types";
import { pricesByEsSlug } from "@/content/prices";
import { getPage, pathOf } from "@/content/registry";
import type { Lang } from "@/rules/i18n";
import { intentOfService } from "./envelope";
import type { ToolContext } from "./types";

export type FeeRow = { label: string; fee: string; service?: string };

/** Páginas españolas con bloque de modalidades (`offer`) y sus honorarios en `feesByEsSlug`. */
const esOfferSlug: Partial<Record<IntentKey, string>> = {
  "epr-rep": "representante-autorizado-epr",
  "fiscal-rep": "representacion-fiscal",
  gpsr: "gpsr-seguridad-productos",
};

/** Páginas españolas con lista de precios (`pricesByEsSlug`). */
const esPriceSlug: Partial<Record<IntentKey, string>> = { vat: "iva-internacional", packaging: "epr-registro-envases" };

/** Honorarios de una intención (`epr-rep`, `packaging`, `vat`, `fiscal-rep`, `gpsr`) en el idioma pedido. */
export function intentFees(lang: Lang, key: IntentKey, ctx: ToolContext): FeeRow[] {
  const fees = feesByIntent[key];
  if (lang === "en") {
    const page = intlByKey("en", key);
    if (!page?.modalities || !fees || !ctx.isListed(intlPath(page))) return [];
    return page.modalities.map((m, i) => ({ label: m.name, fee: formatFee(fees[i], "en") }));
  }
  const offerSlug = esOfferSlug[key];
  if (offerSlug) {
    const page = getPage("servicio", offerSlug);
    const es = feesByEsSlug[offerSlug];
    if (!page?.offer || !es || !ctx.isListed(pathOf(page))) return [];
    return page.offer.modalities.map((m, i) => ({ label: m.name, fee: formatFee(es[i], "es") }));
  }
  const priceSlug = esPriceSlug[key];
  return priceSlug ? esPrices(priceSlug, ctx) : [];
}

function esPrices(slug: string, ctx: ToolContext): FeeRow[] {
  const items = pricesByEsSlug[slug];
  const page = getPage("servicio", slug);
  if (!items || (page && !ctx.isListed(pathOf(page)))) return [];
  return items.map((it) => ({ label: it.label, fee: it.note ?? formatFee(it.fee, "es") }));
}

/** Servicio del catálogo a página española de precios, para los que no tienen intención inglesa. */
const serviceEsSlug: Partial<Record<string, string>> = { oss: "oss-ioss", tax: "asesoria-fiscal-ecommerce", legal: "abogados-ecommerce", refund: "recuperacion-iva-extranjero" };

/** Honorarios de un servicio. En inglés solo los que tienen página inglesa; los demás no se traducen. */
export function serviceFees(lang: Lang, service: string, ctx: ToolContext): FeeRow[] {
  const intent = intentOfService(service);
  let rows = intent ? intentFees(lang, intent, ctx) : [];
  // Servicios con intención pero sin honorarios por intención (p. ej. legal): la lista de precios española.
  const slug = serviceEsSlug[service];
  if (!rows.length && lang === "es" && slug) rows = esPrices(slug, ctx);
  return rows.map((r) => ({ ...r, service }));
}
