import type { CSSProperties } from "react";

/** Letras de la palabra más larga (los guiones y barras ya son puntos de corte). */
export function longestWord(text: string): number {
  return Math.max(0, ...text.split(/[\s\-‐‑/]+/u).map((w) => [...w].length));
}

/**
 * Títulos con palabras compuestas largas (alemán, neerlandés): pasa la longitud
 * a la regla `.fit-words` de globals.css, que reduce el cuerpo lo justo para que
 * la palabra quepa entera en su columna en lugar de partirse sin guion.
 * Por debajo de 13 letras no cambia nada.
 */
export function fitWordsStyle(text: string): CSSProperties | undefined {
  const n = longestWord(text);
  return n > 12 ? ({ "--longest": n } as CSSProperties) : undefined;
}
