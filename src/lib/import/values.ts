/**
 * Lectura estricta de valores de celda para las importaciones de ventas. Cada función devuelve `null` ante cualquier duda:
 * un valor mal formado descarta la fila con un código de motivo, nunca se «adivina» ni se cita en un mensaje.
 *
 * Los caracteres invisibles de las expresiones regulares se escriben siempre como escapes (\uFEFF, \u00A0, \u202F).
 * Puro: sin React, Next ni E/S.
 */
import { EU27, OTHER_COUNTRIES, normaliseCountry } from "@/rules/countries";

/** Años admitidos: los de `sales_import_commit` (periodos `^20[2-9][0-9]-…`) que además admite `oss_sales` (>= 2021). */
export const IMPORT_MIN_YEAR = 2021;
export const IMPORT_MAX_YEAR = 2099;

/** Nombre de cabecera normalizado: sin BOM ni comillas, minúsculas y guiones bajos («Paid at» -> `paid_at`). */
export function normaliseHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .trim()
    .replace(/^"+|"+$/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, "_");
}

const MAX_INT_DIGITS = 12;
/** Separadores de millares que no son «.» ni «,»: espacio, espacio duro, espacio duro estrecho y apóstrofo. */
const GROUP_CHARS = /[ \u00A0\u202F']/;

/**
 * Importe a céntimos enteros (con signo). Admite «1234.56», «1234,56», «1,234.56», «1.234,56», espacios y apóstrofos de
 * millares (solo en grupos de tres: «1 234,56», «1'234.50») y el negativo contable «(12.50)». Más de dos decimales se
 * redondean al céntimo (mitad hacia fuera de cero). Rechaza lo ambiguo o mal agrupado: «1,234» y «1.234» (¿mil doscientos
 * treinta y cuatro o uno con 234 milésimas?), «12 50», «1 234 5», «12'5» y «(-12.50)» devuelven `null`, porque equivocarse
 * por un factor 1.000 es peor que descartar la fila. Sin aritmética de coma flotante.
 */
export function parseMoneyCents(raw: string): number | null {
  let s = raw.trim();
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
    if (/^[+-]/.test(s)) return null;
  }
  const signMatch = /^([+-])?(.*)$/.exec(s);
  const sign = signMatch?.[1];
  let body = signMatch?.[2] ?? "";
  if (sign === "-") negative = !negative;

  if (GROUP_CHARS.test(body)) {
    // Los espacios y apóstrofos solo valen como millares, en la parte entera y en grupos exactos de tres.
    const decimalAt = Math.max(body.lastIndexOf("."), body.lastIndexOf(","));
    const intRaw = decimalAt >= 0 ? body.slice(0, decimalAt) : body;
    const rest = decimalAt >= 0 ? body.slice(decimalAt) : "";
    const m = /^\d{1,3}([ \u00A0\u202F'])\d{3}(?:\1\d{3})*$/.exec(intRaw);
    if (!m) return null;
    body = intRaw.split(m[1]).join("") + rest;
  }
  if (!/^\d[\d.,]*$/.test(body)) return null;

  const lastDot = body.lastIndexOf(".");
  const lastComma = body.lastIndexOf(",");
  let intPart: string;
  let frac = "";

  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    const i = body.lastIndexOf(dec);
    const intRaw = body.slice(0, i);
    frac = body.slice(i + 1);
    if (frac === "" || frac.includes(thou) || frac.includes(dec)) return null;
    if (intRaw.includes(dec) || !new RegExp(`^\\d{1,3}(?:\\${thou}\\d{3})+$`).test(intRaw)) return null;
    intPart = intRaw.split(thou).join("");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const count = body.split(sep).length - 1;
    if (count > 1) {
      if (!new RegExp(`^\\d{1,3}(?:\\${sep}\\d{3})+$`).test(body)) return null;
      intPart = body.split(sep).join("");
    } else {
      const i = body.indexOf(sep);
      intPart = body.slice(0, i);
      frac = body.slice(i + 1);
      if (frac === "" || frac.length === 3) return null;
    }
  } else {
    intPart = body;
  }
  if (!/^\d+$/.test(intPart) || intPart.length > MAX_INT_DIGITS) return null;
  if (frac !== "" && !/^\d+$/.test(frac)) return null;

  let cents = Number(intPart) * 100 + Number((frac + "00").slice(0, 2));
  if (frac.length > 2 && frac[2] >= "5") cents += 1;
  return negative ? -cents : cents;
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Último día del mes `AAAA-MM`. */
export function daysInPeriod(period: string): number {
  return daysIn(Number(period.slice(0, 4)), Number(period.slice(5, 7)));
}

/**
 * Fecha leída pero aún sin interpretar. ISO (`AAAA-MM-DD…`): `a` = mes y `b` = día, sin ambigüedad. Con barras, guiones o
 * puntos (`x-y-aaaa`): `a` y `b` son los dos primeros números y no se sabe cuál es el día hasta ver el archivo entero.
 */
export interface DateParts {
  iso: boolean;
  year: number;
  a: number;
  b: number;
}

/** Lee una fecha sin decidir el orden día/mes de las no ISO. `null` si el año queda fuera de 2021–2099 o un número no cabe. */
export function parseDateParts(raw: string): DateParts | null {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (year < IMPORT_MIN_YEAR || year > IMPORT_MAX_YEAR || month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return null;
    return { iso: true, year, a: month, b: day };
  }
  const x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(s);
  if (x) {
    const year = Number(x[3]);
    const a = Number(x[1]);
    const b = Number(x[2]);
    if (year < IMPORT_MIN_YEAR || year > IMPORT_MAX_YEAR || a < 1 || a > 31 || b < 1 || b > 31) return null;
    // Imposible en los dos órdenes (ningún mes por encima de 12): fecha inválida de esa fila, no ambigüedad de todo el archivo.
    if (a > 12 && b > 12) return null;
    return { iso: false, year, a, b };
  }
  return null;
}

/** Orden de los dos primeros números de una fecha no ISO. */
export type DateOrder = "dmy" | "mdy";

/** Resuelve una fecha con el orden dado: `{ period: 'AAAA-MM', day }` o `null` si no existe en el calendario. */
export function resolveDate(p: DateParts, order: DateOrder): { period: string; day: number } | null {
  const month = p.iso ? p.a : order === "dmy" ? p.b : p.a;
  const day = p.iso ? p.b : order === "dmy" ? p.a : p.b;
  if (month < 1 || month > 12 || day < 1 || day > daysIn(p.year, month)) return null;
  return { period: `${p.year}-${String(month).padStart(2, "0")}`, day };
}

/** Mes `AAAA-MM` de una fecha, con las no ISO leídas día primero. Para pruebas y usos sueltos: los lectores usan `parseDateParts`. */
export function parseMonth(raw: string): string | null {
  const p = parseDateParts(raw);
  return p ? (resolveDate(p, "dmy")?.period ?? null) : null;
}

const NAME_TO_CODE: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>();
  for (const c of [...EU27, ...OTHER_COUNTRIES]) m.set(c.en.toLowerCase(), c.code);
  for (const [name, code] of Object.entries({
    "czech republic": "CZ",
    "the netherlands": "NL",
    holland: "NL",
    turkey: "TR",
    "great britain": "GB",
    "united states of america": "US",
    usa: "US",
    "south korea": "KR",
    "republic of ireland": "IE",
  })) {
    m.set(name, code);
  }
  return m;
})();

/** ISO 3166-1 alfa-2 (249 códigos asignados) más `XI` (Irlanda del Norte, que usan los informes de IVA). */
const ISO_COUNTRIES: ReadonlySet<string> = new Set(
  (
    "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK " +
    "CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS " +
    "GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV " +
    "LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM " +
    "PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR " +
    "TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW XI"
  ).split(" "),
);

/** País ISO 3166-1 alfa-2 conocido, en mayúsculas, desde el código (también `EL` y `UK`) o el nombre en inglés; `null` si no lo es. */
export function parseCountry(raw: string): string | null {
  const s = raw.trim();
  if (s === "") return null;
  if (/^[A-Za-z]{2}$/.test(s)) {
    const up = s.toUpperCase();
    const code = up === "UK" ? "GB" : normaliseCountry(up);
    return ISO_COUNTRIES.has(code) ? code : null;
  }
  return NAME_TO_CODE.get(s.toLowerCase()) ?? null;
}

/** Monedas ISO 4217 en uso: un código fuera de la lista se descarta en vez de pasar como moneda. */
const ISO_CURRENCIES: ReadonlySet<string> = new Set(
  (
    "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE " +
    "CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS " +
    "KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR " +
    "PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD " +
    "TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XOF XPF YER ZAR ZMW ZWL"
  ).split(" "),
);

/** Moneda ISO 4217 conocida en mayúsculas; `null` si no lo es. */
export function parseCurrency(raw: string): string | null {
  const s = raw.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(s) && ISO_CURRENCIES.has(s) ? s : null;
}
