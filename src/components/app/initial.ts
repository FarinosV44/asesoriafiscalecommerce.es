/**
 * Inicial para el avatar de la cuenta: el primer grafema (no la primera unidad UTF-16: `charAt(0)` partiría un emoji o un carácter
 * fuera del plano básico en media pareja suplente) en mayúscula. Sin texto, «?».
 */
export function accountInitial(...sources: Array<string | null | undefined>): string {
  const text = (sources.find((s) => s && s.trim()) ?? "").trim();
  if (!text) return "?";
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  const first = Segmenter ? (new Segmenter(undefined, { granularity: "grapheme" }).segment(text)[Symbol.iterator]().next().value?.segment ?? "") : (Array.from(text)[0] ?? "");
  return (first || "?").toUpperCase();
}
