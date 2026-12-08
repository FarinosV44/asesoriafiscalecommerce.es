/**
 * Importes de las ofertas: siempre céntimos ENTEROS (docs/OFFERS.md), sin IVA y en euros. Módulo puro (sin Next ni E/S): lo usan las
 * pantallas del backoffice, el correo y el editor de partidas del navegador. Nada de aritmética de coma flotante con dinero: el
 * texto que escribe el personal se convierte a céntimos por cadenas y el formato parte la cantidad en euros y céntimos con enteros.
 */
export type MoneyLang = "es" | "en";

/** Tope de céntimos que se admite leer (el de una oferta entera es 100.000.000; esto solo corta basura antes de convertir). */
const MAX_PARSE_CENTS = 99_999_999_999;

function group(int: string, sep: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/**
 * «1.234,56 €» (es) o «€1,234.56» (en) a partir de céntimos enteros. Agrupa miles también por debajo de 10.000 (el formato de Intl
 * para es-ES no lo hace) para que una columna de importes se lea igual. Un valor que no sea un entero seguro y no negativo da «—».
 */
export function formatCents(cents: number | null | undefined, lang: MoneyLang = "es"): string {
  if (typeof cents !== "number" || !Number.isSafeInteger(cents) || cents < 0) return "—";
  const euros = Math.floor(cents / 100);
  const rest = String(cents % 100).padStart(2, "0");
  return lang === "en" ? `€${group(String(euros), ",")}.${rest}` : `${group(String(euros), ".")},${rest} €`;
}

/**
 * Lee un importe en euros escrito por una persona y lo devuelve en céntimos enteros, o null si no es un importe claro.
 *  - Un grupo de miles nunca empieza por cero («0.900» o «01.234» no son importes: se rechazan en lugar de adivinar).
 *  - Con coma: la coma es el separador decimal («900,5», «1.234,56»; los puntos solo pueden ser separadores de miles de tres cifras).
 *  - Sin coma: un único punto seguido de una o dos cifras es decimal («900.50»); en otro caso los puntos son miles («1.234», «1.234.567»).
 *  - Sin signo, sin símbolo, sin notación científica, como mucho dos decimales, nunca cero.
 */
export function parseEuros(input: string): number | null {
  const s = input.trim().replace(/\s*€$/, "").trim();
  if (s === "" || s.length > 20) return null;
  let intPart: string;
  let decPart = "";
  if (s.includes(",")) {
    const m = /^([1-9]\d{0,2}(?:\.\d{3})+|\d+),(\d{1,2})$/.exec(s);
    if (!m) return null;
    intPart = m[1]!.replace(/\./g, "");
    decPart = m[2]!;
  } else if (/^\d+\.\d{1,2}$/.test(s)) {
    [intPart, decPart] = s.split(".") as [string, string];
  } else if (/^([1-9]\d{0,2}(?:\.\d{3})+|\d+)$/.test(s)) {
    intPart = s.replace(/\./g, "");
  } else {
    return null;
  }
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents >= 1 && cents <= MAX_PARSE_CENTS ? cents : null;
}

/** Importe de una partida editable: «900,00» (sin símbolo) a partir de céntimos, para precargar un formulario. */
export function centsToInput(cents: number): string {
  if (!Number.isSafeInteger(cents) || cents < 0) return "";
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/**
 * Lee un porcentaje escrito por una persona («10», «12,5», «7.25») y lo devuelve en puntos básicos enteros (1000, 1250, 725), o null si no
 * es claro: de 0,01 a 99,99, como mucho dos decimales, coma o punto, sin signo ni símbolo.
 */
export function parsePercentBp(input: string): number | null {
  const m = /^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return bp >= 1 && bp <= 9999 ? bp : null;
}
