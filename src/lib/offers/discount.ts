import { parseEuros, parsePercentBp } from "./money";
import { percentOfCents } from "./totals";

/**
 * Importe de un descuento de paquete en céntimos, a partir de lo que escribe el personal: un porcentaje de los HONORARIOS (nunca de los
 * suplidos: `grossFeesCents` es solo la suma de honorarios) o un importe fijo en euros. Siempre mayor que cero y MENOR que los
 * honorarios (la oferta no queda a cero ni en negativo); null si no es válido. Solo enteros, sin coma flotante. Módulo puro: lo usan la
 * acción del servidor y la vista previa del navegador, de modo que ven la misma cifra.
 */
export function resolveDiscountCents(mode: string, value: string, grossFeesCents: number): number | null {
  let amount: number | null;
  if (mode === "percent") {
    const bp = parsePercentBp(value);
    amount = bp === null ? null : percentOfCents(grossFeesCents, bp);
  } else if (mode === "fixed") {
    amount = parseEuros(value);
  } else {
    return null;
  }
  return amount !== null && amount >= 1 && amount < grossFeesCents ? amount : null;
}
