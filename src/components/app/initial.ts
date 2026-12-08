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

/**
 * Iniciales para el avatar de la cabecera pública: la del nombre y la del apellido (hasta dos) si hay nombre; si no, la inicial
 * del correo. El correo no sale del servidor: solo estas letras.
 */
export function accountInitials(name: string | null | undefined, email: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return accountInitial(email);
  if (words.length === 1) return accountInitial(words[0]);
  return accountInitial(words[0]) + accountInitial(words[words.length - 1]);
}
