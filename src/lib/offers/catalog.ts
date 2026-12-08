import type { OfferLang } from "./copy";
import { centsToInput } from "./money";

export type { OfferLang };

/**
 * «Añadir del catálogo» del formulario de ofertas (D-088). Tipos y funciones PURAS del navegador y del servidor, sin importar los
 * precios: las entradas las arma el servidor (`src/server/offers/catalog-data.ts`) leyendo la fuente única de honorarios
 * (`service-catalog.ts`, `fees.ts`, `prices.ts`) y llegan al formulario como propiedades. Aquí no hay ningún importe escrito a mano.
 */

export interface OfferCatalogEntry {
  /** Id del catálogo de servicios (`cases.service_id`) o `x-…` si es una modalidad de honorarios que el catálogo no lista. */
  id: string;
  /** Área para agrupar en la lista. */
  area: string;
  label: Record<OfferLang, string>;
  /** Honorario publicado tal cual («desde 110 € por declaración + IVA»), solo para enseñarlo junto al servicio. */
  priceText: Record<OfferLang, string>;
  /** Importe publicado en céntimos (el «desde» o el inicio del rango); null = presupuesto a medida, sin cifra. */
  cents: number | null;
  /** El honorario publicado es «desde» o un rango: el importe de la partida es un punto de partida que el personal debe confirmar. */
  approximate: boolean;
  /** Unidad del honorario publicado: único, por declaración, mensual o anual. */
  unit: "once" | "year" | "month" | "each";
}

/** Partida del formulario (texto en bruto, como las demás) a partir de una entrada del catálogo y el idioma de la oferta. */
export function catalogFormItem(entry: OfferCatalogEntry, lang: OfferLang): { description: string; quantity: string; price: string; kind: "fee" } {
  return { description: entry.label[lang], quantity: "1", price: entry.cents === null ? "" : centsToInput(entry.cents), kind: "fee" };
}
