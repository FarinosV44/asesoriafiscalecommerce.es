/**
 * Forma del número de IVA de cada país de la UE (y de Irlanda del Norte) para las tablas de los artículos «número de IVA
 * intracomunitario» (es) y «Spanish VAT number» (en), D-102. La regla escrita describe la expresión de `src/lib/vies/format.ts`,
 * que sigue la lista de la Comisión Europea («VAT number structure»); `tests/unit/vat-formats.test.ts` comprueba que cada ejemplo
 * la cumple. Los ejemplos son inventados: tienen la forma correcta, no son números de ninguna empresa real.
 */
export type VatFormat = {
  /** Código ISO del país (Grecia es GR). */
  iso: string;
  /** Prefijo que se escribe delante del número (Grecia usa EL, art. 215 de la Directiva 2006/112/CE). */
  prefix: string;
  es: string;
  en: string;
  ruleEs: string;
  ruleEn: string;
  /** Ejemplo ilustrativo con prefijo. */
  example: string;
};

export const VAT_FORMATS: readonly VatFormat[] = [
  { iso: "DE", prefix: "DE", es: "Alemania", en: "Germany", ruleEs: "9 cifras", ruleEn: "9 digits", example: "DE123456789" },
  { iso: "AT", prefix: "AT", es: "Austria", en: "Austria", ruleEs: "U y 8 cifras", ruleEn: "U followed by 8 digits", example: "ATU12345678" },
  { iso: "BE", prefix: "BE", es: "Bélgica", en: "Belgium", ruleEs: "10 cifras; la primera es 0 o 1", ruleEn: "10 digits, the first is 0 or 1", example: "BE0123456789" },
  { iso: "BG", prefix: "BG", es: "Bulgaria", en: "Bulgaria", ruleEs: "9 o 10 cifras", ruleEn: "9 or 10 digits", example: "BG123456789" },
  { iso: "CY", prefix: "CY", es: "Chipre", en: "Cyprus", ruleEs: "8 cifras y una letra", ruleEn: "8 digits and a letter", example: "CY12345678X" },
  { iso: "HR", prefix: "HR", es: "Croacia", en: "Croatia", ruleEs: "11 cifras", ruleEn: "11 digits", example: "HR12345678901" },
  { iso: "DK", prefix: "DK", es: "Dinamarca", en: "Denmark", ruleEs: "8 cifras", ruleEn: "8 digits", example: "DK12345678" },
  { iso: "SK", prefix: "SK", es: "Eslovaquia", en: "Slovakia", ruleEs: "10 cifras", ruleEn: "10 digits", example: "SK1234567890" },
  { iso: "SI", prefix: "SI", es: "Eslovenia", en: "Slovenia", ruleEs: "8 cifras", ruleEn: "8 digits", example: "SI12345678" },
  {
    iso: "ES",
    prefix: "ES",
    es: "España",
    en: "Spain",
    ruleEs: "9 caracteres: el NIF (letra o cifra, 7 cifras y un carácter de control)",
    ruleEn: "9 characters: the NIF (a letter or digit, 7 digits and a control character)",
    example: "ESB12345678",
  },
  { iso: "EE", prefix: "EE", es: "Estonia", en: "Estonia", ruleEs: "9 cifras", ruleEn: "9 digits", example: "EE123456789" },
  { iso: "FI", prefix: "FI", es: "Finlandia", en: "Finland", ruleEs: "8 cifras", ruleEn: "8 digits", example: "FI12345678" },
  { iso: "FR", prefix: "FR", es: "Francia", en: "France", ruleEs: "2 caracteres (cifras o letras) y 9 cifras", ruleEn: "2 characters (digits or letters) and 9 digits", example: "FR12123456789" },
  { iso: "GR", prefix: "EL", es: "Grecia", en: "Greece", ruleEs: "9 cifras, con el prefijo EL", ruleEn: "9 digits, with the prefix EL", example: "EL123456789" },
  { iso: "HU", prefix: "HU", es: "Hungría", en: "Hungary", ruleEs: "8 cifras", ruleEn: "8 digits", example: "HU12345678" },
  { iso: "IE", prefix: "IE", es: "Irlanda", en: "Ireland", ruleEs: "7 cifras y 1 o 2 letras (hay un formato antiguo con letra en segunda posición)", ruleEn: "7 digits and 1 or 2 letters (an older format has a letter in second place)", example: "IE1234567WA" },
  { iso: "IT", prefix: "IT", es: "Italia", en: "Italy", ruleEs: "11 cifras (la partita IVA)", ruleEn: "11 digits (the partita IVA)", example: "IT12345678901" },
  { iso: "LV", prefix: "LV", es: "Letonia", en: "Latvia", ruleEs: "11 cifras", ruleEn: "11 digits", example: "LV12345678901" },
  { iso: "LT", prefix: "LT", es: "Lituania", en: "Lithuania", ruleEs: "9 o 12 cifras", ruleEn: "9 or 12 digits", example: "LT123456789" },
  { iso: "LU", prefix: "LU", es: "Luxemburgo", en: "Luxembourg", ruleEs: "8 cifras", ruleEn: "8 digits", example: "LU12345678" },
  { iso: "MT", prefix: "MT", es: "Malta", en: "Malta", ruleEs: "8 cifras", ruleEn: "8 digits", example: "MT12345678" },
  { iso: "NL", prefix: "NL", es: "Países Bajos", en: "Netherlands", ruleEs: "9 cifras, la letra B y 2 cifras", ruleEn: "9 digits, the letter B and 2 digits", example: "NL123456789B01" },
  { iso: "PL", prefix: "PL", es: "Polonia", en: "Poland", ruleEs: "10 cifras", ruleEn: "10 digits", example: "PL1234567890" },
  { iso: "PT", prefix: "PT", es: "Portugal", en: "Portugal", ruleEs: "9 cifras", ruleEn: "9 digits", example: "PT123456789" },
  { iso: "CZ", prefix: "CZ", es: "República Checa", en: "Czech Republic", ruleEs: "De 8 a 10 cifras", ruleEn: "8 to 10 digits", example: "CZ12345678" },
  { iso: "RO", prefix: "RO", es: "Rumanía", en: "Romania", ruleEs: "De 2 a 10 cifras", ruleEn: "2 to 10 digits", example: "RO1234567890" },
  { iso: "SE", prefix: "SE", es: "Suecia", en: "Sweden", ruleEs: "12 cifras", ruleEn: "12 digits", example: "SE123456789001" },
  {
    iso: "XI",
    prefix: "XI",
    es: "Irlanda del Norte (solo mercancías)",
    en: "Northern Ireland (goods only)",
    ruleEs: "9 o 12 cifras (o GD/HA y 3 cifras)",
    ruleEn: "9 or 12 digits (or GD/HA and 3 digits)",
    example: "XI123456789",
  },
];

/** Tabla para un artículo, en español o inglés. */
export function vatFormatTable(lang: "es" | "en") {
  return lang === "es"
    ? {
        caption: "Forma del número de IVA en cada país de la UE (los ejemplos son inventados)",
        head: ["País", "Prefijo", "Qué va detrás del prefijo", "Ejemplo con la forma correcta"],
        rows: VAT_FORMATS.map((f) => [f.es, f.prefix, f.ruleEs, f.example]),
      }
    : {
        caption: "VAT number format in each EU country (the examples are made up)",
        head: ["Country", "Prefix", "What follows the prefix", "Example with the right format"],
        rows: [...VAT_FORMATS].sort((a, b) => a.en.localeCompare(b.en)).map((f) => [f.en, f.prefix, f.ruleEn, f.example]),
      };
}
