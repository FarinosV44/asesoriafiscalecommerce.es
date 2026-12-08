import { resolveDiscountCents } from "./discount";
import type { OfferFormItemValues, OfferFormValues } from "./form-values";
import { centsToInput, parseEuros } from "./money";
import { computeOfferTotals, introDurationMonths, lineCents, type OfferTotals, type TotalsItem } from "./totals";

/**
 * Vista previa del formulario de ofertas (D-088): las cuentas del servidor aplicadas a lo que hay escrito AHORA, con tolerancia (una
 * fila a medias no cuenta y se avisa). Usa los mismos módulos puros que la acción (`parseEuros`, `resolveDiscountCents`,
 * `computeOfferTotals`), así que la cifra que ve quien edita es la que se guardará. Y, a la inversa, `itemsToFormValues` rellena el
 * formulario a partir de las partidas guardadas de un borrador.
 */
export interface OfferPreview {
  items: TotalsItem[];
  totals: OfferTotals;
  /** Filas con algo escrito pero sin importe o cantidad válidos: no cuentan. */
  incomplete: number;
  /** El descuento o el precio de entrada escritos no son válidos todavía (no cuentan). */
  discountInvalid: boolean;
  introInvalid: boolean;
}

export function previewOffer(v: OfferFormValues): OfferPreview {
  const items: TotalsItem[] = [];
  let incomplete = 0;
  let gross = 0;
  for (const row of v.items) {
    const touched = row.description.trim() !== "" || row.price.trim() !== "";
    const cents = parseEuros(row.price);
    const qty = /^\d{1,3}$/.test(row.quantity.trim()) ? Number(row.quantity.trim()) : 0;
    if (cents !== null && qty > 0) {
      const kind = row.kind === "suplido" ? "suplido" : "fee";
      items.push({ kind, quantity: qty, unit_amount_cents: cents });
      if (kind === "fee") gross += cents * qty;
    } else if (touched) incomplete++;
  }
  let discountInvalid = false;
  const mode = v.discount_mode.trim();
  if (mode !== "" && v.billing_interval === "one_off") {
    const amount = resolveDiscountCents(mode, v.discount_value, gross);
    if (amount === null) discountInvalid = v.discount_value.trim() !== "" && gross > 0;
    else items.push({ kind: "discount", quantity: 1, unit_amount_cents: amount });
  }
  let introInvalid = false;
  const interval = v.billing_interval;
  if ((interval === "month" || interval === "quarter") && (v.intro_price.trim() !== "" || v.intro_periods.trim() !== "")) {
    const reduced = parseEuros(v.intro_price);
    const periods = /^\d{1,2}$/.test(v.intro_periods.trim()) ? Number(v.intro_periods.trim()) : 0;
    if (reduced !== null && gross > 0 && reduced < gross && introDurationMonths(interval, periods) !== null) {
      items.push({ kind: "discount", quantity: 1, unit_amount_cents: gross - reduced, periods });
    } else introInvalid = true;
  }
  return { items, totals: computeOfferTotals(items), incomplete, discountInvalid, introInvalid };
}

type StoredItem = { description: string; quantity: number; unit_amount_cents: number; kind?: string | undefined; periods?: number | undefined };

/**
 * Partidas guardadas → campos del formulario. Honorarios y suplidos vuelven como filas; el descuento de paquete como importe fijo (con su
 * texto) y el precio de entrada como precio reducido por periodo (cuota normal menos lo que se resta) y número de periodos.
 */
export function itemsToFormValues(items: readonly StoredItem[]): Pick<OfferFormValues, "items" | "discount_mode" | "discount_value" | "discount_label" | "intro_price" | "intro_periods"> {
  const rows: OfferFormItemValues[] = [];
  let gross = 0;
  for (const i of items) {
    const kind = i.kind === "suplido" || i.kind === "discount" ? i.kind : "fee";
    if (kind === "discount") continue;
    if (kind === "fee") gross += lineCents(i);
    rows.push({ description: i.description, quantity: String(i.quantity), price: centsToInput(i.unit_amount_cents), kind: kind === "suplido" ? "suplido" : "fee" });
  }
  const out = { items: rows, discount_mode: "", discount_value: "", discount_label: "", intro_price: "", intro_periods: "" };
  const d = items.find((i) => i.kind === "discount");
  if (d && d.periods === undefined) return { ...out, discount_mode: "fixed", discount_value: centsToInput(d.unit_amount_cents), discount_label: d.description };
  if (d && d.periods !== undefined) return { ...out, intro_price: centsToInput(gross - d.unit_amount_cents), intro_periods: String(d.periods) };
  return out;
}
