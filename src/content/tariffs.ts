/**
 * Tarifas orientativas de la calculadora de expansión. Vacías (null) a propósito: no se publican
 * precios sin aprobación del propietario (D-013). Al rellenarlas, la calculadora muestra importes.
 * Importes en euros, sin IVA.
 */
export type Tariff = { setupPerCountry: number | null; vatFiling: number | null; eprFiling: number | null; ossQuarter: number | null };

export const tariffs: Tariff = {
  setupPerCountry: null,
  vatFiling: null,
  eprFiling: null,
  ossQuarter: null,
};

export const tariffsPublished = Object.values(tariffs).every((v) => typeof v === "number");
