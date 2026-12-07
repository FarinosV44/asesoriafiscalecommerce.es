import type { SkipReason } from "@/lib/import/types";

/**
 * Filas de los archivos importados que NO entraron en el contador (auditoría de D7, M2). El contador solo suma lo que se guardó en
 * `oss_sales`; una fila en otra moneda, con un importe ilegible o con una fecha o un país que no se reconocen se descarta al importar y
 * quedaba solo como un recuento en la importación, sin que la pantalla lo dijera: la estimación podía quedarse corta sin avisar. Puro.
 *
 * No se avisa de lo que se deja fuera A PROPÓSITO (ventas a empresas, destino igual al país de establecimiento, pedidos cancelados o
 * sin pagar): eso no es una pérdida, es el criterio.
 */
export type UncountedGroup =
  "currency" | "amount" | "date" | "country" | "customer" | "negative";

/** Motivo de descarte → grupo que se explica a la persona; `null` = exclusión deliberada que no se avisa. */
export const SKIP_GROUP: Record<SkipReason, UncountedGroup | null> = {
  missing_date: "date",
  bad_date: "date",
  missing_country: "country",
  bad_country: "country",
  missing_currency: "currency",
  bad_currency: "currency",
  currency_not_eur: "currency",
  bad_amount: "amount",
  bad_customer: "customer",
  negative_total: "negative",
  transaction_type_other: null,
  cancelled: null,
  unpaid: null,
  line_item_row: null,
  b2b_excluded: null,
  own_country: null,
  not_distance_sale: null,
  deemed_supplier: null,
};

export const UNCOUNTED_GROUPS: readonly UncountedGroup[] = [
  "currency",
  "amount",
  "date",
  "country",
  "customer",
  "negative",
];

export interface Uncounted {
  /** Filas (o, en «negative», combinaciones de mes y país) que no se contaron, en las importaciones vigentes. */
  total: number;
  groups: Partial<Record<UncountedGroup, number>>;
}

/** Recuentos de `sales_imports.skipped` (jsonb) saneados: solo códigos conocidos con enteros seguros no negativos. */
export function parseSkipped(v: unknown): Partial<Record<SkipReason, number>> {
  const out: Partial<Record<SkipReason, number>> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const code of Object.keys(SKIP_GROUP) as SkipReason[]) {
    const n = Number((v as Record<string, unknown>)[code]);
    if (Number.isSafeInteger(n) && n > 0) out[code] = n;
  }
  return out;
}

/** Suma lo descartado en las importaciones VIGENTES (las sustituidas ya no cuentan en nada). `null` si no hay nada que avisar. */
export function uncountedOf(
  imports: ReadonlyArray<{
    status: string;
    skipped: Partial<Record<SkipReason, number>>;
  }>,
): Uncounted | null {
  const groups: Partial<Record<UncountedGroup, number>> = {};
  let total = 0;
  for (const i of imports) {
    if (i.status !== "completed") continue;
    for (const [code, n] of Object.entries(i.skipped) as Array<
      [SkipReason, number]
    >) {
      const g = SKIP_GROUP[code];
      if (!g || !n) continue;
      groups[g] = (groups[g] ?? 0) + n;
      total += n;
    }
  }
  return total > 0 ? { total, groups } : null;
}
