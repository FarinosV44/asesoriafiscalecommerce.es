/**
 * Entrada del perfil de cumplimiento de una empresa, sin dependencias de servidor: la usan el formulario (cliente) y
 * `src/server/app/compliance-profile.ts`, que valida de nuevo con el esquema del evaluador. Las ocho claves son las respuestas
 * de los pasos `markets`, `stock`, `channels`, `volume`, `products` y `brand` (sin `establishment`, que sale del país).
 */
export interface ProfileInput {
  markets: string[];
  stockMarkets: string[];
  channels: string[];
  crossBorderB2C: string;
  importsLowValue: boolean;
  products: string[];
  ownBrand: boolean;
  manufacturerOutsideEU: boolean;
}

/** Valores de partida de un perfil nuevo: sin países, sin stock, sin canales, venta a distancia desconocida, sin marca propia. */
export const EMPTY_PROFILE_INPUT: ProfileInput = {
  markets: [],
  stockMarkets: [],
  channels: [],
  crossBorderB2C: "unknown",
  importsLowValue: false,
  products: [],
  ownBrand: false,
  manufacturerOutsideEU: false,
};

/** Las dos respuestas obligatorias como conjunto: al menos un país de venta y un tipo de producto (`markets` y `products` del esquema). */
export function profileMissing(p: ProfileInput): { markets: boolean; products: boolean } {
  return { markets: p.markets.length === 0, products: p.products.length === 0 };
}

/** ¿Sigue el perfil tal como empieza (sin contestar nada)? Sirve para no enviar un perfil que la persona no ha tocado. */
export function isUntouched(p: ProfileInput): boolean {
  return JSON.stringify(p) === JSON.stringify(EMPTY_PROFILE_INPUT);
}
