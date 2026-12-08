import { resolveDiscountCents } from "./discount";
import type { OfferFormItemValues, OfferFormValues } from "./form-values";
import { centsToInput, parseEuros, parsePercentBp } from "./money";
import { computeOfferTotals, introDurationMonths, lineCents, percentOfCents, type OfferTotals, type TotalsItem } from "./totals";

/**
 * Vista previa del formulario de ofertas (D-089): las cuentas del servidor aplicadas a lo que hay escrito AHORA, con tolerancia (una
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

/** Texto por defecto de la línea de descuento con porcentaje («Descuento del paquete (10 %)», «Package discount (12.5%)»). */
const DEFAULT_PERCENT_LABEL = /^(Descuento del paquete|Package discount) \((\d{1,2}(?:[.,]\d{1,2})?) ?%\)$/;
/** Textos por defecto de cada idioma (los de `defaultDiscountLabel` y `defaultIntroLabel`): de ellos se infiere el idioma de una oferta guardada. */
const EN_LABEL = /^(Package discount|Introductory reduced price)\b/;

type StoredItem = { description: string; quantity: number; unit_amount_cents: number; kind?: string | undefined; periods?: number | undefined };

/**
 * Partidas guardadas → campos del formulario. Honorarios y suplidos vuelven como filas. El descuento de paquete vuelve como el mismo
 * porcentaje si su texto es el de por defecto con un porcentaje y el importe es justo ese porcentaje de los honorarios (así no queda un
 * importe fijo con un «(10 %)» desfasado si luego se cambian los honorarios); si no, como importe fijo con su texto. El precio de entrada
 * vuelve como precio reducido por periodo (cuota normal menos lo que se resta) y número de periodos. El idioma (`lang`) no se guarda: se
 * infiere de los textos por defecto de esas líneas (si no hay o el texto es propio, español), para no reescribirlos en otro idioma al editar.
 */
export function itemsToFormValues(
  items: readonly StoredItem[],
): Pick<OfferFormValues, "items" | "lang" | "discount_mode" | "discount_value" | "discount_label" | "intro_price" | "intro_periods"> {
  const rows: OfferFormItemValues[] = [];
  let gross = 0;
  for (const i of items) {
    const kind = i.kind === "suplido" || i.kind === "discount" ? i.kind : "fee";
    if (kind === "discount") continue;
    if (kind === "fee") gross += lineCents(i);
    rows.push({ description: i.description, quantity: String(i.quantity), price: centsToInput(i.unit_amount_cents), kind: kind === "suplido" ? "suplido" : "fee" });
  }
  const d = items.find((i) => i.kind === "discount");
  const lang = d && EN_LABEL.test(d.description) ? "en" : "es";
  const out = { items: rows, lang, discount_mode: "", discount_value: "", discount_label: "", intro_price: "", intro_periods: "" };
  if (d && d.periods === undefined) {
    const m = DEFAULT_PERCENT_LABEL.exec(d.description);
    const bp = m ? parsePercentBp(m[2]!) : null;
    if (m && bp !== null && percentOfCents(gross, bp) === d.unit_amount_cents) {
      return { ...out, lang: m[1] === "Package discount" ? "en" : "es", discount_mode: "percent", discount_value: m[2]!, discount_label: "" };
    }
    return { ...out, discount_mode: "fixed", discount_value: centsToInput(d.unit_amount_cents), discount_label: d.description };
  }
  if (d && d.periods !== undefined) return { ...out, intro_price: centsToInput(gross - d.unit_amount_cents), intro_periods: String(d.periods) };
  return out;
}
