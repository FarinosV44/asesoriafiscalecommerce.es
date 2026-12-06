/**
 * Alta y edición manual de ventas a distancia en la UE (D7, docs/APP-DESIGN.md §1.2 y §2.3). Validación pura, compartida por el
 * formulario del navegador y la acción de servidor (que la repite: lo del navegador solo orienta). Refleja los `check` de
 * `public.oss_sales` y lo que `ossThreshold` cuenta; la base de datos los vuelve a hacer cumplir.
 *
 * Una fila manual es un importe en euros, sin IVA, por mes (o el total del año, `month = null`) y país de destino. Solo cuentan el
 * año en curso y el anterior (el contador no mira más atrás), no hay meses futuros y el destino es un Estado miembro distinto del
 * país de establecimiento. Sin React, Next ni E/S: puede importarse desde un componente de cliente.
 */
import { isEu27, normaliseCountry } from "@/rules/countries";
import { parseMoneyCents } from "@/lib/import/values";
import { MAX_STORED_CENTS } from "@/lib/import/commit-rows";

export const SALE_FIELDS = ["year", "month", "country", "amount"] as const;
export type SaleField = (typeof SALE_FIELDS)[number];

/** Lo que escribe la persona: cadenas de formulario. `month` es `"1"`..`"12"` o `"annual"` (total del año). */
export type SaleInput = Record<SaleField, string>;

export const EMPTY_SALE_INPUT: SaleInput = { year: "", month: "", country: "", amount: "" };
export const ANNUAL = "annual";

export type SaleErrorCode = "year_invalid" | "month_invalid" | "month_future" | "country_required" | "country_invalid" | "country_own" | "amount_required" | "amount_invalid" | "amount_too_large";

export type SaleRow = { year: number; month: number | null; destination_country: string; net_amount_cents: number };
export type SaleValidation = { ok: true; row: SaleRow } | { ok: false; field: SaleField; code: SaleErrorCode };

export interface SaleContext {
  /** AAAA-MM-DD en Madrid. */
  today: string;
  /** País de establecimiento (ISO-2) de la empresa: no es un destino válido. */
  ownCountry: string | null;
}

const asText = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Años que cuentan para el umbral: el en curso y el anterior (el más reciente primero). */
export function saleYears(today: string): number[] {
  const y = Number(today.slice(0, 4));
  return [y, y - 1];
}

export function validateSale(raw: unknown, ctx: SaleContext): SaleValidation {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const year = Number(asText(o.year));
  const [thisYear, lastYear] = saleYears(ctx.today);
  if (!/^\d{4}$/.test(asText(o.year)) || (year !== thisYear && year !== lastYear)) return { ok: false, field: "year", code: "year_invalid" };

  const monthText = asText(o.month);
  let month: number | null = null;
  if (monthText !== ANNUAL) {
    month = /^\d{1,2}$/.test(monthText) ? Number(monthText) : NaN;
    if (!Number.isInteger(month) || month < 1 || month > 12) return { ok: false, field: "month", code: "month_invalid" };
    if (year === thisYear && month > Number(ctx.today.slice(5, 7))) return { ok: false, field: "month", code: "month_future" };
  }

  const countryText = asText(o.country).toUpperCase();
  if (countryText === "") return { ok: false, field: "country", code: "country_required" };
  const country = normaliseCountry(countryText);
  if (!/^[A-Z]{2}$/.test(country) || !isEu27(country)) return { ok: false, field: "country", code: "country_invalid" };
  if (ctx.ownCountry && normaliseCountry(ctx.ownCountry) === country) return { ok: false, field: "country", code: "country_own" };

  const amountText = asText(o.amount);
  if (amountText === "") return { ok: false, field: "amount", code: "amount_required" };
  const cents = parseMoneyCents(amountText);
  if (cents === null || cents <= 0) return { ok: false, field: "amount", code: "amount_invalid" };
  if (cents > MAX_STORED_CENTS) return { ok: false, field: "amount", code: "amount_too_large" };

  return { ok: true, row: { year, month, destination_country: country, net_amount_cents: cents } };
}

/** Importe en céntimos → texto editable sin separador de miles («1234.56»), para prerrellenar la edición. */
export function centsToInput(cents: number): string {
  const abs = Math.abs(Math.trunc(cents));
  return `${cents < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Fila guardada → valores del formulario. */
export function inputFromSale(row: { year: number; month: number | null; destination_country: string; net_amount_cents: number }): SaleInput {
  return { year: String(row.year), month: row.month === null ? ANNUAL : String(row.month), country: row.destination_country, amount: centsToInput(row.net_amount_cents) };
}
