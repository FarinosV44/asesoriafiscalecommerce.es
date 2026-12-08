/**
 * Nota del «Presupuesto al instante» (D-096): la página guarda en sessionStorage un resumen de una línea de la selección (etiquetas del
 * catálogo y total orientativo, sin datos personales) y los formularios de presupuesto la ponen como mensaje inicial SOLO si la visita
 * llega con `utm_campaign=presupuesto-instantaneo`. Así el equipo ve qué configuración miró quien pide el presupuesto, sin abrir el
 * contrato de los enlaces prellenados al texto libre (que no admite ninguno, `src/lib/prefill-light.ts`). Apto para el navegador.
 */
export const INSTANT_QUOTE_CAMPAIGN = "presupuesto-instantaneo";
export const INSTANT_QUOTE_NOTE_KEY = "ecc-instant-quote-note";

export function saveInstantQuoteNote(text: string): void {
  try {
    sessionStorage.setItem(INSTANT_QUOTE_NOTE_KEY, text);
  } catch {}
}

/** La nota guardada, solo si la URL actual es un enlace del presupuesto al instante; si no, `null`. */
export function readInstantQuoteNote(search: string = typeof window === "undefined" ? "" : window.location.search): string | null {
  try {
    if (new URLSearchParams(search).get("utm_campaign") !== INSTANT_QUOTE_CAMPAIGN) return null;
    const note = sessionStorage.getItem(INSTANT_QUOTE_NOTE_KEY);
    return note && note.trim() ? note.slice(0, 900) : null;
  } catch {
    return null;
  }
}
