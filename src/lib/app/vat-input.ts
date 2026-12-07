import { OSS_SALE_SOURCES, type OssSaleSource } from "@/rules/registrations";
import type { SalesAggregate } from "@/rules/vat-estimate";

/**
 * Entrada de `/app/iva/` (unidad VATEST-UI): parámetros de la URL y paso de las filas de `oss_sales` al contrato `SalesAggregate` del
 * módulo puro `src/rules/vat-estimate.ts`. Puro y sin imports de servidor. Los parámetros solo cambian el cálculo que se enseña: no se
 * guardan en ninguna parte y un valor que no se reconoce se ignora (nunca se usa tal cual).
 */

export type OssChoice = "auto" | "yes" | "no";
export const OSS_CHOICES: readonly OssChoice[] = ["auto", "yes", "no"];

type Params = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** `?oss=` → `auto` (los registros anotados), `yes` o `no`. Cualquier otro valor, `auto`. */
export function parseOssChoice(raw: string | string[] | undefined): OssChoice {
  const v = first(raw);
  return (OSS_CHOICES as readonly string[]).includes(v ?? "") ? (v as OssChoice) : "auto";
}

/** `?year=` → un año de los que se pueden elegir; si no es uno de ellos, el año por defecto. Solo cuatro cifras. */
export function parseYear(raw: string | string[] | undefined, available: readonly number[], fallback: number): number {
  const v = first(raw);
  if (typeof v !== "string" || !/^\d{4}$/.test(v)) return fallback;
  const n = Number(v);
  return available.includes(n) ? n : fallback;
}

export function parseVatParams(sp: Params, available: readonly number[], currentYear: number): { year: number; oss: OssChoice } {
  return { year: parseYear(sp.year, available, available.includes(currentYear) ? currentYear : (available[0] ?? currentYear)), oss: parseOssChoice(sp.oss) };
}

export interface OssSalesAggregation {
  aggregates: SalesAggregate[];
  /** Totales anuales (`month` nulo): no tienen desglose mensual ni trimestral y no entran en la estimación. */
  annualRows: number;
  /** Filas que no se pueden leer (año, país, importe o origen fuera de lo que admite la base de datos). Se descartan. */
  unreadableRows: number;
  /** Mismo año, mes y país con importes manuales y de CSV: la estimación suma ambos, como el contador del umbral. */
  overlappingSources: boolean;
}

/**
 * Filas de `oss_sales` (año, mes, país de destino, base en céntimos, origen) → agregados mensuales de bienes a consumidores, que es lo
 * que esa tabla contiene (las B2B y las del proveedor presunto no llegan a ella). No trae país de salida: la estimación deduce que sale
 * del de establecimiento. Las filas que no se pueden leer se cuentan y se descartan; nunca se corrigen.
 */
export function aggregatesFromOssSales(data: unknown, opts: { amazonSellerCollected?: boolean } = {}): OssSalesAggregation {
  const aggregates: SalesAggregate[] = [];
  let annualRows = 0;
  let unreadableRows = 0;
  const sources = new Map<string, Set<string>>();
  for (const raw of Array.isArray(data) ? data : []) {
    const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const year = Number(r?.year);
    const cents = Number(r?.net_amount_cents);
    const country = r?.destination_country;
    const source = r?.source;
    const month = r?.month == null ? null : Number(r.month);
    const readable =
      r !== null &&
      Number.isInteger(year) &&
      year >= 2021 &&
      year <= 2100 &&
      Number.isSafeInteger(cents) &&
      cents >= 0 &&
      typeof country === "string" &&
      /^[A-Z]{2}$/.test(country) &&
      (OSS_SALE_SOURCES as readonly unknown[]).includes(source) &&
      (month === null || (Number.isInteger(month) && month >= 1 && month <= 12));
    if (!readable) {
      unreadableRows++;
      continue;
    }
    if (month === null) {
      annualRows++;
      continue;
    }
    const period = `${year}-${String(month).padStart(2, "0")}`;
    // Amazon: al importar se dejaron fuera las ventas con IVA cobrado por el mercado; si TODAS las importaciones vigentes dejaron claro que cobra
    // el vendedor, se dice aquí para que la estimación no avise de «proveedor presunto sin determinar» en todas las filas de Amazon.
    const collected = opts.amazonSellerCollected === true && source === "amazon_vtr" ? ({ collectedBy: "seller" } as const) : {};
    aggregates.push({ period, arrivalCountry: country as string, source: source as OssSaleSource, customer: "b2c", supply: "goods", netCents: cents, ...collected });
    const key = `${period}|${country as string}`;
    const set = sources.get(key) ?? new Set<string>();
    set.add(source as string);
    sources.set(key, set);
  }
  return { aggregates, annualRows, unreadableRows, overlappingSources: [...sources.values()].some((s) => s.size > 1) };
}
