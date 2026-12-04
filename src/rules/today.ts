/**
 * Fecha civil de hoy en Madrid (AAAA-MM-DD) para pasarla como `today` a `status.ts`. Pura: recibe el instante, no lee el reloj;
 * quien llama (servidor) le pasa el instante actual. Los plazos de la AEAT se cuentan en hora peninsular, así que a las
 * 00:30 del 1 de enero en Madrid ya es el año nuevo aunque en UTC siga siendo 31 de diciembre.
 */
const MADRID = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" });

export function todayInMadrid(now: Date): string {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) throw new RangeError("todayInMadrid necesita un instante válido");
  const parts = Object.fromEntries(MADRID.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
