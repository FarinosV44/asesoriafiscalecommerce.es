import { formatFee, type Fee } from "@/content/fees";
import { feeOf, isClosedPrice, perUnitWords, SERVICE_CATALOG, type PlatformText, type PriceRef, type ServiceArea } from "@/content/service-catalog";
import type { OfferCatalogEntry, OfferLang } from "@/lib/offers/catalog";

/**
 * Catálogo de honorarios para «Añadir del catálogo» (D-089). Los IMPORTES salen siempre de la fuente única (`feeOf` sobre
 * `fees.ts` y `prices.ts`): este módulo solo pone texto (título en español e inglés) y apunta a la entrada de honorarios. Si el propietario
 * cambia un precio en esa fuente, el catálogo lo recoge sin tocar nada aquí. Los servicios del catálogo de `/app/servicios/` entran todos;
 * `EXTRA` añade modalidades que la oferta necesita y ese catálogo no lista (representación anual, requerimientos de la AEAT…).
 * Nunca se inventa un precio: un honorario «a medida» (`null` en la fuente) entra sin cifra.
 */
interface Extra {
  id: string;
  area: ServiceArea;
  price: PriceRef;
  title: PlatformText;
}

const EXTRA: readonly Extra[] = [
  { id: "x-fiscal-rep-annual", area: "vat", price: { source: "fees-es", key: "representacion-fiscal", index: 1 }, title: { en: "Tax representation in Spain: annual representation", es: "Representación fiscal en España: representación anual" } },
  { id: "x-fiscal-rep-returns", area: "vat", price: { source: "fees-es", key: "representacion-fiscal", index: 2 }, title: { en: "Tax representation in Spain: periodic returns", es: "Representación fiscal en España: declaraciones periódicas" } },
  { id: "x-fiscal-rep-recurring", area: "vat", price: { source: "fees-es", key: "representacion-fiscal", index: 3 }, title: { en: "Tax representation in Spain: recurring management", es: "Representación fiscal en España: gestión recurrente" } },
  { id: "x-vat-recurring", area: "vat", price: { source: "prices", key: "iva-internacional", index: 2 }, title: { en: "Recurring VAT management per country", es: "Gestión recurrente de IVA por país" } },
  { id: "x-census-registration", area: "vat", price: { source: "prices", key: "asesoria-fiscal-ecommerce", index: 2 }, title: { en: "Tax census registration and set-up (form 036, OSS if applicable)", es: "Alta censal y puesta en marcha (036, OSS si procede)" } },
  { id: "x-aeat-first-review", area: "legal", price: { source: "prices", key: "inspeccion-fiscal-ecommerce", index: 0 }, title: { en: "First review of a tax authority (AEAT) request or check", es: "Primera revisión de un requerimiento o comprobación de la AEAT" } },
  { id: "x-vat-diagnosis", area: "vat", price: { source: "prices", key: "regularizar-iva-ecommerce", index: 0 }, title: { en: "VAT position diagnosis", es: "Diagnóstico de la situación de IVA" } },
  { id: "x-lucid-registration", area: "epr", price: { source: "prices", key: "registro-lucid-alemania", index: 0 }, title: { en: "Preparation of the LUCID registration (filed by the company itself) and dual system coordination", es: "Preparación del registro en LUCID (lo presenta la propia empresa) y coordinación del sistema dual" } },
  { id: "x-epr-rep-annual", area: "epr", price: { source: "fees-intent", key: "epr-rep", index: 1 }, title: { en: "Authorised representative for packaging EPR: annual representation", es: "Representante autorizado EPR de envases: representación anual" } },
  { id: "x-lucid-annual", area: "epr", price: { source: "prices", key: "registro-lucid-alemania", index: 1 }, title: { en: "Germany packaging register (LUCID): annual quantities report", es: "LUCID Alemania: comunicación anual de cantidades" } },
  { id: "x-ecommerce-advisory-sl", area: "vat", price: { source: "prices", key: "asesoria-fiscal-ecommerce", index: 1 }, title: { en: "Monthly tax advisory: limited company with an online shop or marketplace", es: "Asesoría fiscal mensual: sociedad limitada con tienda online o marketplace" } },
];

const centsOf = (fee: Fee | null | undefined): number | null => (fee ? fee.from * 100 : null);

function entry(id: string, area: string, ref: PriceRef, title: PlatformText): OfferCatalogEntry {
  const fee = feeOf(ref);
  const text = (lang: OfferLang) => perUnitWords(formatFee(fee ?? null, lang), lang);
  return {
    id,
    area,
    label: { es: title.es, en: title.en },
    priceText: { es: text("es"), en: text("en") },
    cents: centsOf(fee),
    approximate: !!fee && !isClosedPrice(fee),
    unit: fee?.unit ?? "once",
  };
}

/** Todas las entradas, en el orden del catálogo de servicios y después las modalidades extra. */
export function buildOfferCatalog(): OfferCatalogEntry[] {
  return [...SERVICE_CATALOG.map((s) => entry(s.id, s.area, s.price, s.title)), ...EXTRA.map((x) => entry(x.id, x.area, x.price, x.title))];
}

/** Referencias de honorarios de las modalidades extra (la prueba comprueba que siguen existiendo en la fuente única). */
export const OFFER_EXTRA_PRICE_REFS: readonly { id: string; price: PriceRef }[] = EXTRA.map((x) => ({ id: x.id, price: x.price }));
