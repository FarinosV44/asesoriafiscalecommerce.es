/**
 * Lectura estricta de valores de celda para las importaciones de ventas. Cada función devuelve `null` ante cualquier duda:
 * un valor mal formado descarta la fila con un código de motivo, nunca se «adivina» ni se cita en un mensaje.
 *
 * Puro: sin React, Next ni E/S.
 */
import { EU27, OTHER_COUNTRIES, isIsoCountry, normaliseCountry } from "@/rules/countries";

/** Nombre de cabecera normalizado: sin BOM ni comillas, minúsculas y guiones bajos («Paid at» -> `paid_at`). */
export function normaliseHeader(raw: string): string {
  return raw
    .replace(/^﻿/, "")
    .trim()
    .replace(/^"+|"+$/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, "_");
}

const MAX_INT_DIGITS = 12;

/**
 * Importe a céntimos enteros (con signo). Admite «1234.56», «1234,56», «1,234.56», «1.234,56», espacios y apóstrofos de
 * millares y el negativo contable «(12.50)». Más de dos decimales se redondean al céntimo (mitad hacia fuera de cero).
 * Rechaza lo ambiguo: «1,234» o «1.234» (¿mil doscientos treinta y cuatro o uno con 234 milésimas?) devuelven `null`, porque
 * equivocarse por un factor 1.000 es peor que descartar la fila. Sin aritmética de coma flotante.
 */
export function parseMoneyCents(raw: string): number | null {
  let s = raw.trim();
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/[\s  ']/g, "");
  const signMatch = /^([+-])?(.*)$/.exec(s);
  const sign = signMatch?.[1];
  const body = signMatch?.[2] ?? "";
  if (sign === "-") negative = !negative;
  if (!/^\d[\d.,]*$/.test(body)) return null;

  const lastDot = body.lastIndexOf(".");
  const lastComma = body.lastIndexOf(",");
  let intPart: string;
  let frac = "";
  const grouped = (digits: string, sep: string) => new RegExp(`^\\d{1,3}(?:\\${sep}\\d{3})+$`).test(digits) || /^\d+$/.test(digits);

  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    const thou = dec === "." ? "," : ".";
    const i = body.lastIndexOf(dec);
    const intRaw = body.slice(0, i);
    frac = body.slice(i + 1);
    if (frac === "" || frac.includes(thou) || frac.includes(dec)) return null;
    if (!intRaw.includes(thou) || !grouped(intRaw, thou) || intRaw.includes(dec)) return null;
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

function monthOf(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return null;
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Mes `AAAA-MM` de una fecha en `AAAA-MM-DD…` (ISO, también con hora y zona) o `dd-mm-aaaa` / `dd/mm/aaaa` / `d.m.aaaa`
 * (día primero, como los informes europeos). Se toma la fecha tal como viene, sin cambiar de zona horaria.
 */
export function parseMonth(raw: string): string | null {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/.exec(s);
  if (iso) return monthOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(s);
  if (dmy) return monthOf(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  return null;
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

/** País ISO 3166-1 alfa-2 en mayúsculas desde el código (también `EL` y `UK`) o el nombre en inglés; `null` si no es uno. */
export function parseCountry(raw: string): string | null {
  const s = raw.trim();
  if (s === "") return null;
  if (/^[A-Za-z]{2}$/.test(s)) {
    const up = s.toUpperCase();
    const code = up === "UK" ? "GB" : normaliseCountry(up);
    return isIsoCountry(code) ? code : null;
  }
  return NAME_TO_CODE.get(s.toLowerCase()) ?? null;
}

/** Moneda ISO 4217 (tres letras) en mayúsculas. */
export function parseCurrency(raw: string): string | null {
  const s = raw.trim();
  return /^[A-Za-z]{3}$/.test(s) ? s.toUpperCase() : null;
}
