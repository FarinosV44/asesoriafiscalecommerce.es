/**
 * Estimación de IVA por país (unidad VATEST, docs/APP-DESIGN.md §4.8).
 *
 * Puro: sin React, Next, E/S ni reloj (`today` se inyecta). Recibe AGREGADOS de ventas (el contrato de `sales_aggregates`, que
 * producen las importaciones; ver `SalesAggregate`) y devuelve, por país de IVA, trimestre y régimen: base imponible, IVA
 * estimado al tipo general (o al reducido solo si la categoría y su tipo son conocidos), si se supera el umbral de 10.000 EUR
 * de ventas a distancia intracomunitarias en el año natural y desde qué mes, y una indicación de OSS frente a registro local.
 *
 * SIEMPRE una estimación con los datos introducidos: no es una declaración ni asesoramiento (§4.7). Las exclusiones (B2B
 * transfronterizo, proveedor presunto, importaciones, fuera de la UE, otras monedas) se cuentan y se avisan, nunca se ocultan.
 *
 * Redondeo (determinista): importes en céntimos enteros; el IVA se calcula por línea (país de IVA, mes, régimen, tipo) como
 * `base × tipo` con el tipo en centésimas de punto (25,5 % = 2550), en aritmética entera exacta (BigInt), medio hacia arriba en
 * valor absoluto (los reembolsos negativos redondean simétricos: -52,5 → -53). Los totales por periodo y país son la suma de
 * las líneas ya redondeadas, de modo que las cifras cuadran. No se mezclan monedas: solo EUR.
 *
 * Pendiente de revisión jurídica: docs/LEGAL-REVIEW.md. Cualquier cambio de criterio sube `VAT_ESTIMATE_VERSION`.
 */
import { isEu27, isIsoCountry, normaliseCountry, NORTHERN_IRELAND, ossDestination } from "./countries";
import { OSS_NEAR_PERCENT, OSS_THRESHOLD_CENTS, OSS_THRESHOLD_SOURCE_URLS } from "./status";
import type { ThresholdState } from "./status-text";
import { VAT_RATES_CHECKED, VAT_RATES_REVIEW, vatRates } from "./vat-rates";

export const VAT_ESTIMATE_VERSION = "2026.12-v4";
export const VAT_ESTIMATE_REVIEW_STATUS: "pending" | "approved" = "pending";

/* ---------- Contrato de entrada (espejo en camelCase de `sales_aggregates`, APP-DESIGN §2.8 y §4.8) ---------- */

/** `sales_imports.source` / `sales_aggregates.source`. */
export type SalesSource = "manual" | "csv_generic" | "amazon_vtr" | "shopify_orders";
export type SalesScheme = "domestic" | "intra_eu_b2c_distance" | "intra_eu_b2b" | "export" | "import" | "stock_transfer" | "deemed_supplier" | "unknown";
export type SalesCustomer = "b2c" | "b2b" | "unknown";
/**
 * `goods` por defecto. `tbe_services`: servicios electrónicos, de telecomunicaciones y de radiodifusión a consumidores: suman al
 * umbral junto con los bienes (art. 59 quater de la Directiva) aunque su IVA no se estime. `services`: el resto, ni se estiman
 * ni cuentan para el umbral.
 */
export type SalesSupply = "goods" | "services" | "tbe_services";
export type SalesCollectedBy = "seller" | "marketplace" | "unknown";

/**
 * Un agregado mensual por país de llegada. Es el tipo al que apuntan las importaciones (IMPORTS) y el que lee la pantalla.
 * Importes en céntimos enteros SIN IVA (reembolsos en negativo). Sin datos de compradores.
 */
export type SalesAggregate = {
  /** `AAAA-MM`. */
  period: string;
  /** País de destino de la venta (ISO 3166-1 alfa-2 en mayúsculas; `EL` se acepta como `GR`). */
  arrivalCountry: string;
  /**
   * País desde el que sale la mercancía (ISO-2). Con él se distingue la venta local (salida = llegada), la venta a distancia
   * desde el país de establecimiento (cuenta para el umbral) y la que sale de otro Estado (el límite no se aplica, art. 73 LIVA).
   * Sin informar: se deduce de `scheme` y de `stockCountries`.
   */
  departureCountry?: string;
  source: SalesSource;
  /**
   * Clasificación de la fuente, si la tiene (Amazon). `domestic` = venta local en el país de llegada (salida = llegada);
   * `intra_eu_b2c_distance` = venta a distancia; `unknown` se deduce de los países.
   */
  scheme?: SalesScheme;
  /** Sin informar cuenta como B2C (prudente para el umbral); con `unknown` explícito, además, se avisa. */
  customer?: SalesCustomer;
  /** Por defecto, bienes. Ver `SalesSupply`. */
  supply?: SalesSupply;
  /** `marketplace`: el mercado cobra y declara el IVA (proveedor presunto): fuera de la estimación y del umbral. */
  collectedBy?: SalesCollectedBy;
  /** Base imponible en céntimos, sin IVA. */
  netCents: number;
  /** IVA que informa la fuente (Amazon), en céntimos: si viene, se usa en lugar de recalcularlo. */
  vatCents?: number | null;
  /** Moneda ISO 4217. Por defecto EUR; otra se excluye con aviso (no hay conversión). */
  currency?: string;
  /** Categoría de bienes para tipo reducido (`^[a-z0-9_.-]{1,64}$`). Sin ella, o `standard`, tipo general. */
  goodsCategory?: string;
  /** Filas del archivo sumadas en el agregado. Informativo: la estimación lo ignora. */
  txCount?: number;
};

/** Tipos reducidos conocidos y verificados, aportados por quien llama: país → categoría → porcentaje. */
export type ReducedRateTable = Readonly<Record<string, Readonly<Record<string, number>>>>;

/**
 * Tabla de tipos reducidos del repositorio. VACÍA a propósito: ni `vat-rates.ts` ni la documentación traen tipos reducidos
 * contrastados y no se inventan. Cuando un fiscalista los verifique (base TEDB), se rellena aquí, con fuente, y se sube la versión.
 */
export const REDUCED_RATES: ReducedRateTable = {};

export type VatEstimateInput = {
  /** Fecha civil de hoy, `AAAA-MM-DD` (inyectada). Define el año en curso y descarta los meses futuros. */
  today: string;
  /** País de establecimiento de la entidad (`entities.country_of_establishment`). */
  establishmentCountry: string;
  aggregates: readonly SalesAggregate[];
  /** Registro en el OSS de la Unión (régimen de destino desde el primer mes; la fecha de alta no se conoce). */
  ossRegistered?: boolean;
  /** Estados de la UE con stock propio (distintos del de establecimiento). Las ventas a ese país son locales. */
  stockCountries?: readonly string[];
  /** Por defecto, `REDUCED_RATES` (vacío). */
  reducedRates?: ReducedRateTable;
};

/* ---------- Contrato de salida ---------- */

export type Regime =
  /** Venta al propio país de establecimiento: IVA local. */
  | "domestic"
  /** Venta a distancia por debajo del umbral: IVA del país de origen. */
  | "origin"
  /** Venta a distancia con el umbral superado, u OSS: IVA del país de destino. */
  | "destination"
  /** Venta al país donde se tiene stock: IVA local desde el primer euro. */
  | "local_stock";

export type VatSource = "estimated" | "reported" | "mixed" | "unavailable";

export type EstimateLine = {
  /** País cuyo IVA se aplica (y donde se declara): el de destino salvo en el régimen de origen, donde es el de establecimiento. */
  country: string;
  month: string;
  quarter: string;
  regime: Regime;
  rateKind: "standard" | "reduced";
  category: string | null;
  /** `null` si no hay tipo en el repositorio (Irlanda del Norte). */
  ratePct: number | null;
  baseCents: number;
  /** `null` si no se puede calcular. */
  vatCents: number | null;
  vatSource: VatSource;
  /**
   * Verdadero si el IVA informado por la fuente difiere del que daría el tipo del régimen aplicado aquí (más de un 0,5 % de la
   * base): la fuente pudo cobrarlo con otro régimen. Línea sin verificar: se revisa antes de fiarse de la cifra.
   * Puntos ciegos conocidos: no distingue el mismo tipo en otro país (21 % de NL frente a 21 % de ES) y una diferencia de medio
   * punto (Finlandia 25,5 % frente a 25 %) queda dentro de la tolerancia.
   */
  reportedVatMismatch: boolean;
  rows: number;
};

export type PeriodEstimate = {
  country: string;
  /** Trimestre, `AAAA-Qn` (por ejemplo `2026-Q1`). */
  period: string;
  regime: Regime;
  months: string[];
  baseCents: number;
  /** Suma de las líneas con IVA; las no calculables cuentan 0 y `vatComplete` es falso. */
  vatCents: number;
  vatComplete: boolean;
};

export type CountryEstimate = {
  country: string;
  regimes: Regime[];
  baseCents: number;
  vatCents: number;
  vatComplete: boolean;
};

export type ThresholdYear = {
  year: number;
  /**
   * Falso si ese año alguna venta a distancia salió de un Estado distinto del de establecimiento: el límite de 10.000 EUR no se
   * aplica (art. 73.Uno LIVA, último párrafo) y rige el IVA de destino desde enero.
   */
  applicable: boolean;
  /**
   * Ventas a distancia B2C a otros Estados de la UE (bienes con salida desde el país de establecimiento o sin informar, más
   * servicios TBE), en céntimos.
   */
  crossBorderCents: number;
  /** Primer mes en que el acumulado supera 10.000 EUR (estrictamente); `null` si no. */
  crossedInMonth: number | null;
  /** `null` si no hay datos del año anterior (se supone no superado). */
  previousYearExceeded: boolean | null;
  /** Mes desde el que rige el IVA de destino (1 si se superó el año anterior, hay OSS o no se aplica el límite); `null` si no rige. */
  destinationFromMonth: number | null;
};

export type ThresholdSummary = {
  /** Falso para vendedores establecidos fuera de la UE: no hay umbral (art. 59 quater es para establecidos en la UE). */
  applicable: boolean;
  thresholdCents: number;
  years: ThresholdYear[];
  current: {
    year: number;
    state: ThresholdState;
    /**
     * Porcentaje alcanzado este año, redondeado hacia abajo y acotado a 0 o más. La pantalla lo oculta cuando `reason` es
     * `foreign_dispatch` (el límite no rige ese año y el porcentaje no significa nada).
     */
    percent: number;
    crossBorderCents: number;
    crossedInMonth: number | null;
    /**
     * Por qué el estado es `not_applicable`: `non_eu` (vendedor fuera de la UE, no hay umbral) o `foreign_dispatch` (este año alguna
     * venta a distancia salió de otro Estado: el límite no rige y el destino vale desde enero). `null` en los demás estados. La
     * pantalla NO debe reutilizar el mensaje de `not_applicable` de `status-text.ts` (habla de no establecidos en la UE) cuando el
     * motivo es `foreign_dispatch`.
     */
    reason: "non_eu" | "foreign_dispatch" | null;
  };
  /** Art. 59 quater de la Directiva 2006/112/CE y art. 73 LIVA. */
  sources: readonly { label: string; url: string }[];
};

export type ExcludedBucket = { rows: number; cents: number };
export type ExcludedRows = { rows: number };

export type HintCode =
  | "below_threshold_origin_vat"
  | "oss_union_or_local_registration"
  | "oss_union_registered"
  | "local_registration_stock"
  | "non_eu_union_oss_or_local_registration";

export type RegistrationHint = { year: number; code: HintCode; countries?: string[] };

export type CaveatCode =
  | "estimate_not_a_filing"
  | "rates_pending_review"
  | "standard_rate_only"
  | "reduced_rate_unknown"
  | "crossing_month_not_split"
  | "previous_year_missing"
  | "oss_registration_date_unknown"
  | "excluded_b2b"
  | "excluded_deemed_supplier"
  | "excluded_non_eur"
  | "excluded_outside_eu"
  | "excluded_imports"
  | "excluded_stock_transfers"
  | "excluded_services"
  | "invalid_rows_ignored"
  | "future_rows_ignored"
  | "marketplace_deemed_supplier_unknown"
  | "non_eu_marketplace_deemed_supplier_likely"
  | "stock_in_other_state_threshold_nuance"
  | "vat_reported_used"
  | "rate_unavailable"
  | "customer_unknown_assumed_b2c"
  | "threshold_not_applicable_foreign_dispatch"
  | "tbe_services_counted_not_estimated"
  | "tbe_services_not_estimated"
  | "b2b_local_reverse_charge_possible"
  | "threshold_may_be_understated"
  | "invalid_stock_countries_ignored"
  | "reported_vat_differs_from_regime"
  | "spain_special_territories"
  | "northern_ireland_establishment_unverified";

export type VatEstimate = {
  /** Siempre una estimación según los datos introducidos (§4.7). */
  estimate: true;
  versions: { estimate: string; ratesChecked: string; ratesReview: "pending" | "approved" };
  lines: EstimateLine[];
  periods: PeriodEstimate[];
  byCountry: CountryEstimate[];
  totals: { baseCents: number; vatCents: number; vatComplete: boolean };
  threshold: ThresholdSummary;
  hints: RegistrationHint[];
  excluded: {
    b2b: ExcludedBucket;
    outsideEu: ExcludedBucket;
    imports: ExcludedBucket;
    stockTransfers: ExcludedBucket;
    services: ExcludedBucket;
    /** Servicios TBE a consumidores: suman al umbral, pero su IVA no se estima. */
    tbeServices: ExcludedBucket;
    /** Vendedor de fuera de la UE en un mercado sin cobrador informado: proveedor presunto probable (art. 14a(2)); fuera del total. */
    likelyDeemedSupplier: ExcludedBucket;
    deemedSupplier: ExcludedBucket;
    nonEur: ExcludedRows;
    invalid: ExcludedRows;
    future: ExcludedRows;
  };
  caveats: CaveatCode[];
};

/** Textos en inglés (idioma por defecto de la plataforma). Las demás lenguas llegan con la pantalla, como `status-text.ts`. */
export const VAT_ESTIMATE_TEXT_EN: Record<CaveatCode | HintCode, string> = {
  estimate_not_a_filing: "This is an estimate from the figures you entered. It is not a VAT return, a filing or tax advice.",
  rates_pending_review:
    "The standard VAT rates have not been reviewed by a tax adviser. Check them against the European Commission's TEDB before relying on them.",
  standard_rate_only: "Only the standard rate is applied. Reduced rates depend on the product and are used only when the goods category and its rate are known.",
  reduced_rate_unknown: "A goods category was given without a verified reduced rate for that country, so the standard rate was used.",
  crossing_month_not_split:
    "The month in which the EUR 10,000 threshold is crossed is taxed entirely at destination: monthly data cannot show which sale crossed it.",
  previous_year_missing: "There is no data for the previous year: it is assumed that the threshold was not exceeded then.",
  oss_registration_date_unknown: "With an OSS registration, destination VAT is applied from the first month because the registration date is not known.",
  excluded_b2b: "Cross-border sales to businesses (B2B) are excluded: they are normally reverse-charged and invoiced separately.",
  excluded_deemed_supplier:
    "Sales where the marketplace is the deemed supplier are excluded: the marketplace declares the VAT on them. Your own supply of the goods to the marketplace may still have to be reported.",
  excluded_non_eur: "Rows in a currency other than EUR are excluded because there is no conversion.",
  excluded_outside_eu: "Sales to destinations outside the EU are excluded (exports).",
  excluded_imports: "Imports (for example IOSS consignments of up to EUR 150) are not covered by this estimate.",
  excluded_stock_transfers: "Stock transfers between your own warehouses are not sales and are excluded.",
  excluded_services:
    "Services other than electronic, telecommunications and broadcasting services are not estimated: their VAT depends on the type of service and the customer.",
  invalid_rows_ignored: "Some rows were ignored because their country, period or amount is not valid.",
  future_rows_ignored: "Rows dated after today were ignored.",
  marketplace_deemed_supplier_unknown:
    "Some marketplace rows do not say who collects the VAT. Check that none of them is an import of up to EUR 150, where the marketplace is the deemed supplier (art. 14a Directive 2006/112/EC).",
  non_eu_marketplace_deemed_supplier_likely:
    "For sellers established outside the EU, a marketplace that facilitates the sale of goods in the EU to consumers is the deemed supplier (art. 14a(2) Directive 2006/112/EC): it declares that VAT, not you. Marketplace rows without a stated VAT collector are excluded on that basis; check which of your sales it declares.",
  stock_in_other_state_threshold_nuance:
    "Under art. 73 LIVA, the EUR 10,000 limit does not apply to intra-EU distance sales made, even partly, from a Member State other than the one where you are established. With stock in another Member State, destination VAT may apply from the first sale. To be confirmed with a tax adviser.",
  threshold_not_applicable_foreign_dispatch:
    "Some distance sales were dispatched from a Member State other than yours, so under art. 73 LIVA the EUR 10,000 limit does not apply that year and destination VAT applies from January.",
  tbe_services_not_estimated:
    "Electronic, telecommunications and broadcasting services to consumers in other EU countries are not estimated here.",
  b2b_local_reverse_charge_possible:
    "Some B2B sales from stock in another Member State are treated as local sales with local VAT. In some countries (for example Spain, France, Italy and the Netherlands) reverse charge may apply to a foreign seller instead, and Germany differs. Confirm with a tax adviser.",
  tbe_services_counted_not_estimated:
    "Electronic, telecommunications and broadcasting services to consumers in other EU countries count toward the EUR 10,000 threshold together with goods (art. 59 quater Directive 2006/112/EC), but their VAT is not estimated here.",
  threshold_may_be_understated: "Some rows were excluded (for example other currencies), so the EUR 10,000 threshold may be understated.",
  invalid_stock_countries_ignored: "Some stock countries were ignored because they are not valid EU country codes (uppercase ISO, for example PL).",
  reported_vat_differs_from_regime:
    "The VAT reported by the source differs from the rate of the regime applied here (for example it was charged at your own country's rate but destination VAT applies). Check those lines before relying on them.",
  spain_special_territories:
    "Sales to the Canary Islands, Ceuta and Melilla are outside the EU VAT area and must be taken out of 'ES' (by postcode) before importing; otherwise they are treated as sales to Spain.",
  northern_ireland_establishment_unverified: "Establishment in Northern Ireland is not covered by this estimate: confirm the treatment with a tax adviser.",
  vat_reported_used: "Where the source reports the VAT, that amount is used instead of recalculating it.",
  rate_unavailable: "There is no VAT rate in our list for some destinations (for example Northern Ireland): VAT is not calculated for them.",
  customer_unknown_assumed_b2c: "Some rows say the customer type is unknown. They are treated as consumers (B2C), which is the prudent choice.",
  below_threshold_origin_vat:
    "Below the EUR 10,000 threshold, distance sales to consumers in other EU countries are taxed with the VAT of your own country. Keep watching the threshold.",
  oss_union_or_local_registration:
    "Destination VAT applies (threshold exceeded or not applicable). Register for the Union OSS scheme or register for VAT in each destination country.",
  oss_union_registered: "You are registered for the Union OSS scheme: destination VAT is declared there for distance sales to consumers in the EU.",
  local_registration_stock: "Stock in another EU country requires a VAT registration there, whatever the threshold.",
  non_eu_union_oss_or_local_registration:
    "For sellers established outside the EU, there is no threshold: VAT is due in the destination country from the first sale. Intra-EU distance sales to consumers can be declared in the Union OSS scheme (art. 369b Directive 2006/112/EC), sales from stock in an EU country need a local VAT registration there (a fiscal representative may be required), and IOSS only covers imports of consignments up to EUR 150.",
};

/* ---------- Auxiliares ---------- */

const RATE_BP: ReadonlyMap<string, number> = new Map(vatRates.map((c) => [c.code, Math.round(c.rate * 100)]));
const SOURCES: ReadonlySet<string> = new Set(["manual", "csv_generic", "amazon_vtr", "shopify_orders"]);
const SCHEMES: ReadonlySet<string> = new Set(["domestic", "intra_eu_b2c_distance", "intra_eu_b2b", "export", "import", "stock_transfer", "deemed_supplier", "unknown"]);
const CUSTOMERS: ReadonlySet<string> = new Set(["b2c", "b2b", "unknown"]);
const SUPPLIES: ReadonlySet<string> = new Set(["goods", "services", "tbe_services"]);
const COLLECTORS: ReadonlySet<string> = new Set(["seller", "marketplace", "unknown"]);
const CATEGORY_PATTERN = /^[a-z0-9_.-]{1,64}$/;

function parseToday(s: string): { year: number; month: number } {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new RangeError(`today no es una fecha AAAA-MM-DD válida: ${String(s)}`);
  const d = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))));
  if (d.toISOString().slice(0, 10) !== s) throw new RangeError(`today no es una fecha AAAA-MM-DD válida: ${s}`);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

/** `base × bp / 10000` en céntimos, medio hacia arriba en valor absoluto, exacto para cualquier entero seguro. */
function vatOf(baseCents: number, bp: number): number {
  const neg = baseCents < 0;
  const q = Number((BigInt(neg ? -baseCents : baseCents) * BigInt(bp) + 5000n) / 10000n);
  return neg && q !== 0 ? -q : q;
}

function addSafe(a: number, b: number): number {
  const s = a + b;
  if (!Number.isSafeInteger(s)) throw new RangeError("La suma de importes excede el rango de enteros seguros");
  return s;
}

const quarterOf = (year: number, month: number) => `${year}-Q${Math.ceil(month / 3)}`;
const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Kind = "domestic" | "stock" | "cross" | "destination_nonEu";
type Row = {
  year: number;
  month: number;
  dest: string;
  kind: Kind;
  netCents: number;
  vatCents: number | null;
  category: string | null;
  categoryRaw: boolean;
};

type Acc = {
  country: string;
  year: number;
  month: number;
  regime: Regime;
  rateKind: "standard" | "reduced";
  category: string | null;
  bp: number | null;
  base: number;
  estBase: number;
  reported: number;
  reportedBase: number;
  hasReported: boolean;
  hasEstimated: boolean;
  rows: number;
};

/* ---------- Estimación ---------- */

export function estimateVat(input: VatEstimateInput): VatEstimate {
  const today = parseToday(input.today);
  const est = typeof input.establishmentCountry === "string" ? normaliseCountry(input.establishmentCountry) : "";
  if (!isIsoCountry(est)) throw new RangeError(`establishmentCountry no es un código ISO de dos letras: ${String(input.establishmentCountry)}`);
  const estEu = isEu27(est);
  const reducedTable = input.reducedRates ?? REDUCED_RATES;

  // Stock propio en otros Estados de la UE (respaldo cuando una fila no trae país de salida). Lo no válido se ignora y se avisa.
  const stockSet = new Set<string>();
  let invalidStock = false;
  for (const c of input.stockCountries ?? []) {
    const n = typeof c === "string" ? normaliseCountry(c) : "";
    if (!isEu27(n)) invalidStock = true;
    else if (n !== est) stockSet.add(n);
  }

  const excluded: VatEstimate["excluded"] = {
    b2b: { rows: 0, cents: 0 },
    outsideEu: { rows: 0, cents: 0 },
    imports: { rows: 0, cents: 0 },
    stockTransfers: { rows: 0, cents: 0 },
    services: { rows: 0, cents: 0 },
    tbeServices: { rows: 0, cents: 0 },
    likelyDeemedSupplier: { rows: 0, cents: 0 },
    deemedSupplier: { rows: 0, cents: 0 },
    nonEur: { rows: 0 },
    invalid: { rows: 0 },
    future: { rows: 0 },
  };
  const bump = (b: ExcludedBucket, cents: number) => {
    b.rows++;
    b.cents = addSafe(b.cents, cents);
  };

  /* 1. Clasificar cada fila. */
  const rows: Row[] = [];
  /**
   * Aportaciones al umbral de 10.000 EUR: TODA venta de bienes a distancia a consumidores de la UE (salida en la UE y llegada en
   * un Estado distinto del de establecimiento, salga de donde salga; art. 59 quater de la Directiva y art. 73.Uno LIVA) y los servicios TBE.
   */
  const thresholdRows: { year: number; month: number; cents: number }[] = [];
  const yearsWithData = new Set<number>();
  const foreignDispatchYears = new Set<number>();
  let marketplaceUnknown = false;
  let customerUnknown = false;
  let reducedUnknown = false;
  let spainArrival = false;
  let localRows = false;
  let b2bLocal = false;
  const distanceYears = new Set<number>();

  for (const raw of input.aggregates) {
    const m = raw && typeof raw === "object" && typeof raw.period === "string" ? /^(\d{4})-(\d{2})$/.exec(raw.period) : null;
    const year = m ? Number(m[1]) : NaN;
    const month = m ? Number(m[2]) : NaN;
    const dest = raw && typeof raw.arrivalCountry === "string" && isIsoCountry(normaliseCountry(raw.arrivalCountry)) ? ossDestination(raw.arrivalCountry) : "";
    const hasDeparture = raw && raw.departureCountry !== undefined && raw.departureCountry !== null;
    const depRaw = hasDeparture && typeof raw.departureCountry === "string" ? normaliseCountry(raw.departureCountry) : "";
    const dep: string | null = hasDeparture && isIsoCountry(depRaw) ? ossDestination(depRaw) : null;
    const category = raw && typeof raw.goodsCategory === "string" ? raw.goodsCategory : undefined;
    const valid =
      m !== null &&
      year >= 2000 &&
      year <= 2100 &&
      month >= 1 &&
      month <= 12 &&
      dest !== "" &&
      (!hasDeparture || dep !== null) &&
      Number.isSafeInteger(raw.netCents) &&
      (raw.vatCents === undefined || raw.vatCents === null || Number.isSafeInteger(raw.vatCents)) &&
      SOURCES.has(raw.source) &&
      (raw.scheme === undefined || SCHEMES.has(raw.scheme)) &&
      (raw.customer === undefined || CUSTOMERS.has(raw.customer)) &&
      (raw.supply === undefined || SUPPLIES.has(raw.supply)) &&
      (raw.collectedBy === undefined || COLLECTORS.has(raw.collectedBy)) &&
      (raw.currency === undefined || /^[A-Z]{3}$/.test(raw.currency));
    if (!valid) {
      excluded.invalid.rows++;
      continue;
    }
    if (year > today.year || (year === today.year && month > today.month)) {
      excluded.future.rows++;
      continue;
    }
    if (raw.currency !== undefined && raw.currency !== "EUR") {
      excluded.nonEur.rows++;
      continue;
    }
    // Solo cuentan como «año con datos» los años con alguna fila en EUR (una fila en otra moneda no permite saber si se superó).
    yearsWithData.add(year);
    const net = raw.netCents;
    const scheme = raw.scheme ?? "unknown";
    const outsideEuDest = !isEu27(dest) && dest !== NORTHERN_IRELAND;
    const outsideEuDeparture = dep !== null && !isEu27(dep) && dep !== NORTHERN_IRELAND;
    if (scheme === "stock_transfer") bump(excluded.stockTransfers, net);
    else if (scheme === "import") bump(excluded.imports, net);
    else if (scheme === "export") bump(excluded.outsideEu, net);
    else if (scheme === "deemed_supplier" || raw.collectedBy === "marketplace") bump(excluded.deemedSupplier, net);
    else if (raw.supply === "services") bump(excluded.services, net);
    else if (outsideEuDest) bump(excluded.outsideEu, net);
    else if (outsideEuDeparture) bump(excluded.imports, net); // sale de fuera de la UE hacia la UE: importación
    else {
      const customer: SalesCustomer = scheme === "intra_eu_b2b" ? "b2b" : (raw.customer ?? "unknown");
      const domestic = estEu && dest === est;
      if (raw.supply === "tbe_services") {
        // Servicios TBE: suman al umbral junto con los bienes (solo a otros Estados y a consumidores); su IVA no se estima.
        if (customer === "b2b") bump(excluded.b2b, net);
        else if (domestic) bump(excluded.services, net);
        else if (dest === NORTHERN_IRELAND) bump(excluded.outsideEu, net); // el Marco de Windsor solo cubre bienes
        else {
          bump(excluded.tbeServices, net);
          if (estEu) {
            thresholdRows.push({ year, month, cents: net });
            distanceYears.add(year);
          }
        }
        continue;
      }
      // Venta local: la mercancía sale del propio país de llegada (salida = llegada), o, sin país de salida, `scheme = domestic`
      // o stock declarado en ese país (salvo que el scheme diga que es una venta a distancia).
      const local =
        !domestic &&
        (dep !== null
          ? dep === dest
          : scheme !== "intra_eu_b2c_distance" && (scheme === "domestic" || stockSet.has(dest)));
      if (customer === "b2b" && !domestic && !local) {
        bump(excluded.b2b, net);
        continue;
      }
      // Vendedor de fuera de la UE vendiendo B2C en un mercado sin cobrador informado: proveedor presunto probable (art. 14a(2)).
      if (!estEu && customer !== "b2b" && raw.source === "amazon_vtr" && (raw.collectedBy === undefined || raw.collectedBy === "unknown")) {
        bump(excluded.likelyDeemedSupplier, net);
        continue;
      }
      if (customer === "b2b" && local) b2bLocal = true; // solo las filas que se quedan en la estimación
      // Venta a distancia desde otro Estado distinto del de establecimiento: el límite no se aplica ese año (art. 73.Uno LIVA).
      const distance = !local;
      if (estEu && distance && dep !== null && dep !== est) foreignDispatchYears.add(year);

      let kind: Kind;
      if (domestic) kind = "domestic";
      else if (local) kind = "stock";
      else kind = estEu ? "cross" : "destination_nonEu";
      if (kind === "stock") localRows = true;
      if (dest === "ES") spainArrival = true;
      // Cuenta al total del umbral toda venta a distancia a un Estado distinto del de establecimiento, salga de donde salga
      // (art. 59 quater: la venta que sale de otro Estado hacia el propio país no suma, aunque sí apaga el límite ese año).
      if (estEu && kind === "cross") {
        thresholdRows.push({ year, month, cents: net });
        distanceYears.add(year);
      }

      const isCat = category !== undefined && category !== "standard";
      rows.push({ year, month, dest, kind, netCents: net, vatCents: raw.vatCents ?? null, category: isCat ? category : null, categoryRaw: isCat });
      if (raw.customer === "unknown") customerUnknown = true;
      if (raw.source === "amazon_vtr" && (raw.collectedBy === undefined || raw.collectedBy === "unknown")) marketplaceUnknown = true;
    }
  }

  /* 2. Umbral por año natural (solo establecidos en la UE), en orden cronológico. El año en curso siempre figura. */
  const years: ThresholdYear[] = [];
  const yearInfo = new Map<number, ThresholdYear>();
  if (estEu) {
    const allYears = new Set<number>([...yearsWithData, today.year]);
    for (const year of [...allYears].sort((a, b) => a - b)) {
      const monthly = new Array<number>(13).fill(0);
      for (const r of thresholdRows) if (r.year === year) monthly[r.month] = addSafe(monthly[r.month], r.cents);
      let acc = 0;
      let crossed: number | null = null;
      for (let mo = 1; mo <= 12; mo++) {
        acc = addSafe(acc, monthly[mo]);
        if (crossed === null && acc > OSS_THRESHOLD_CENTS) crossed = mo;
      }
      const prev = yearInfo.get(year - 1);
      const previousYearExceeded = prev && yearsWithData.has(year - 1) ? prev.crossedInMonth !== null : null;
      const applicable = !foreignDispatchYears.has(year);
      const destinationFromMonth = !applicable || previousYearExceeded === true || input.ossRegistered === true ? 1 : crossed;
      const y: ThresholdYear = { year, applicable, crossBorderCents: acc, crossedInMonth: crossed, previousYearExceeded, destinationFromMonth };
      years.push(y);
      yearInfo.set(year, y);
    }
  }

  /* 3. Líneas: IVA por país, mes, régimen y tipo. */
  const groups = new Map<string, Acc>();
  for (const r of rows) {
    let regime: Regime;
    let taxCountry: string;
    if (r.kind === "domestic") [regime, taxCountry] = ["domestic", est];
    else if (r.kind === "stock") [regime, taxCountry] = ["local_stock", r.dest];
    else if (r.kind === "destination_nonEu") [regime, taxCountry] = ["destination", r.dest];
    else {
      const from = yearInfo.get(r.year)?.destinationFromMonth ?? null;
      if (from !== null && r.month >= from) [regime, taxCountry] = ["destination", r.dest];
      else [regime, taxCountry] = ["origin", est];
    }

    // Tipo: reducido solo con categoría y tipo verificado; si no, el general (y se avisa si había categoría).
    let bp: number | null = RATE_BP.get(taxCountry) ?? null;
    let rateKind: "standard" | "reduced" = "standard";
    let category: string | null = null;
    if (r.categoryRaw) {
      const key = r.category!;
      const table = Object.hasOwn(reducedTable, taxCountry) ? reducedTable[taxCountry] : undefined;
      const pct = table && CATEGORY_PATTERN.test(key) && Object.hasOwn(table, key) ? table[key] : undefined;
      if (typeof pct === "number" && Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        bp = Math.round(pct * 100);
        rateKind = "reduced";
        category = key;
      } else reducedUnknown = true;
    }

    const gk = `${taxCountry}|${r.year}-${r.month}|${regime}|${rateKind}|${category ?? ""}`;
    let g = groups.get(gk);
    if (!g) {
      g = { country: taxCountry, year: r.year, month: r.month, regime, rateKind, category, bp, base: 0, estBase: 0, reported: 0, reportedBase: 0, hasReported: false, hasEstimated: false, rows: 0 };
      groups.set(gk, g);
    }
    g.base = addSafe(g.base, r.netCents);
    g.rows++;
    if (r.vatCents !== null) {
      g.reported = addSafe(g.reported, r.vatCents);
      g.reportedBase = addSafe(g.reportedBase, r.netCents);
      g.hasReported = true;
    } else {
      g.estBase = addSafe(g.estBase, r.netCents);
      g.hasEstimated = true;
    }
  }

  const lines: EstimateLine[] = [...groups.values()].map((g) => {
    const unavailable = g.bp === null && g.hasEstimated;
    const vatCents = unavailable ? null : addSafe(g.reported, g.bp === null ? 0 : vatOf(g.estBase, g.bp));
    const vatSource: VatSource = unavailable ? "unavailable" : g.hasReported && g.hasEstimated ? "mixed" : g.hasReported ? "reported" : "estimated";
    // IVA informado frente al que da el tipo del régimen aplicado: más de un 0,5 % de la base de diferencia (+1 céntimo).
    const reportedVatMismatch =
      g.hasReported && g.bp !== null && Math.abs(g.reported - vatOf(g.reportedBase, g.bp)) > Math.floor(Math.abs(g.reportedBase) / 200) + 1;
    return {
      country: g.country,
      month: monthKey(g.year, g.month),
      quarter: quarterOf(g.year, g.month),
      regime: g.regime,
      rateKind: g.rateKind,
      category: g.category,
      ratePct: g.bp === null ? null : g.bp / 100,
      baseCents: g.base,
      vatCents,
      vatSource,
      reportedVatMismatch,
      rows: g.rows,
    };
  });
  lines.sort(
    (a, b) => cmp(a.month, b.month) || cmp(a.country, b.country) || cmp(a.regime, b.regime) || cmp(a.rateKind, b.rateKind) || cmp(a.category ?? "", b.category ?? ""),
  );

  /* 4. Periodos, países y totales: suma de líneas ya redondeadas. */
  const periodMap = new Map<string, PeriodEstimate>();
  const countryMap = new Map<string, CountryEstimate>();
  const totals = { baseCents: 0, vatCents: 0, vatComplete: true };
  for (const l of lines) {
    const pk = `${l.quarter}|${l.country}|${l.regime}`;
    const p = periodMap.get(pk) ?? { country: l.country, period: l.quarter, regime: l.regime, months: [], baseCents: 0, vatCents: 0, vatComplete: true };
    p.baseCents = addSafe(p.baseCents, l.baseCents);
    if (l.vatCents === null) p.vatComplete = false;
    else p.vatCents = addSafe(p.vatCents, l.vatCents);
    if (!p.months.includes(l.month)) p.months.push(l.month);
    periodMap.set(pk, p);

    const c = countryMap.get(l.country) ?? { country: l.country, regimes: [], baseCents: 0, vatCents: 0, vatComplete: true };
    c.baseCents = addSafe(c.baseCents, l.baseCents);
    if (l.vatCents === null) c.vatComplete = false;
    else c.vatCents = addSafe(c.vatCents, l.vatCents);
    if (!c.regimes.includes(l.regime)) c.regimes.push(l.regime);
    countryMap.set(l.country, c);

    totals.baseCents = addSafe(totals.baseCents, l.baseCents);
    if (l.vatCents === null) totals.vatComplete = false;
    else totals.vatCents = addSafe(totals.vatCents, l.vatCents);
  }
  const periods = [...periodMap.values()].sort((a, b) => cmp(a.period, b.period) || cmp(a.country, b.country) || cmp(a.regime, b.regime));
  const byCountry = [...countryMap.values()].sort((a, b) => cmp(a.country, b.country));
  for (const c of byCountry) c.regimes.sort(cmp);

  /* 5. Resumen del umbral del año en curso (mismos estados que `ossThreshold` de status.ts). */
  const cur = yearInfo.get(today.year);
  const curCents = cur?.crossBorderCents ?? 0;
  const state: ThresholdState = !estEu
    ? "not_applicable"
    : cur && !cur.applicable
      ? "not_applicable"
      : cur?.previousYearExceeded === true
        ? "exceeded_previous_year"
        : cur?.crossedInMonth != null
          ? "exceeded_current_year"
          : curCents * 100 >= OSS_THRESHOLD_CENTS * OSS_NEAR_PERCENT
            ? "near"
            : "below";
  const directive = { label: "Directive 2006/112/EC, art. 59 quater", url: OSS_THRESHOLD_SOURCE_URLS.directive };
  const liva = { label: "LIVA, art. 73", url: OSS_THRESHOLD_SOURCE_URLS.liva };
  const threshold: ThresholdSummary = {
    applicable: estEu,
    thresholdCents: OSS_THRESHOLD_CENTS,
    years,
    current: {
      year: today.year,
      state,
      reason: !estEu ? "non_eu" : state === "not_applicable" ? "foreign_dispatch" : null,
      percent: estEu ? Math.max(0, Math.floor((curCents * 100) / OSS_THRESHOLD_CENTS)) : 0,
      crossBorderCents: estEu ? curCents : 0,
      crossedInMonth: estEu ? (cur?.crossedInMonth ?? null) : null,
    },
    sources: est === "ES" ? [liva, directive] : [directive, liva],
  };

  /* 6. Indicaciones de registro. */
  const hints: RegistrationHint[] = [];
  if (!estEu) hints.push({ year: today.year, code: "non_eu_union_oss_or_local_registration" });
  else {
    for (const y of years) {
      if (input.ossRegistered === true) hints.push({ year: y.year, code: "oss_union_registered" });
      else if (y.destinationFromMonth !== null) hints.push({ year: y.year, code: "oss_union_or_local_registration" });
      else if (distanceYears.has(y.year)) hints.push({ year: y.year, code: "below_threshold_origin_vat" });
    }
  }
  const stockHint = new Set<string>(stockSet);
  for (const r of rows) if (r.kind === "stock") stockHint.add(r.dest);
  if (stockHint.size > 0) hints.push({ year: today.year, code: "local_registration_stock", countries: [...stockHint].sort(cmp) });

  /* 7. Avisos. */
  const flags = new Set<CaveatCode>(["estimate_not_a_filing"]);
  if (VAT_RATES_REVIEW === "pending") flags.add("rates_pending_review");
  if (!lines.some((l) => l.rateKind === "reduced")) flags.add("standard_rate_only");
  if (reducedUnknown) flags.add("reduced_rate_unknown");
  if (years.some((y) => y.applicable && y.crossedInMonth !== null && y.previousYearExceeded !== true) && input.ossRegistered !== true) flags.add("crossing_month_not_split");
  if (years.some((y) => y.previousYearExceeded === null && yearsWithData.has(y.year))) flags.add("previous_year_missing");
  if (estEu && foreignDispatchYears.size > 0) flags.add("threshold_not_applicable_foreign_dispatch");
  if (estEu && excluded.nonEur.rows > 0) flags.add("threshold_may_be_understated");
  if (estEu && input.ossRegistered === true && lines.some((l) => l.regime === "destination")) flags.add("oss_registration_date_unknown");
  if (excluded.b2b.rows) flags.add("excluded_b2b");
  if (excluded.deemedSupplier.rows) flags.add("excluded_deemed_supplier");
  if (excluded.nonEur.rows) flags.add("excluded_non_eur");
  if (excluded.outsideEu.rows) flags.add("excluded_outside_eu");
  if (excluded.imports.rows) flags.add("excluded_imports");
  if (excluded.stockTransfers.rows) flags.add("excluded_stock_transfers");
  if (excluded.services.rows) flags.add("excluded_services");
  if (excluded.tbeServices.rows) flags.add(estEu ? "tbe_services_counted_not_estimated" : "tbe_services_not_estimated");
  if (b2bLocal) flags.add("b2b_local_reverse_charge_possible");
  if (excluded.likelyDeemedSupplier.rows) flags.add("non_eu_marketplace_deemed_supplier_likely");
  if (excluded.invalid.rows) flags.add("invalid_rows_ignored");
  if (excluded.future.rows) flags.add("future_rows_ignored");
  if (invalidStock) flags.add("invalid_stock_countries_ignored");
  if (marketplaceUnknown) flags.add("marketplace_deemed_supplier_unknown");
  if (estEu && (stockSet.size > 0 || localRows)) flags.add("stock_in_other_state_threshold_nuance");
  if (lines.some((l) => l.vatSource === "reported" || l.vatSource === "mixed")) flags.add("vat_reported_used");
  if (lines.some((l) => l.reportedVatMismatch)) flags.add("reported_vat_differs_from_regime");
  if (lines.some((l) => l.vatSource === "unavailable")) flags.add("rate_unavailable");
  if (customerUnknown) flags.add("customer_unknown_assumed_b2c");
  if (spainArrival) flags.add("spain_special_territories");
  if (est === NORTHERN_IRELAND) flags.add("northern_ireland_establishment_unverified");
  const caveats = CAVEAT_ORDER.filter((c) => flags.has(c));

  return {
    estimate: true,
    versions: { estimate: VAT_ESTIMATE_VERSION, ratesChecked: VAT_RATES_CHECKED, ratesReview: VAT_RATES_REVIEW },
    lines,
    periods,
    byCountry,
    totals,
    threshold,
    hints,
    excluded,
    caveats,
  };
}

const CAVEAT_ORDER: readonly CaveatCode[] = [
  "estimate_not_a_filing",
  "rates_pending_review",
  "standard_rate_only",
  "reduced_rate_unknown",
  "crossing_month_not_split",
  "previous_year_missing",
  "threshold_not_applicable_foreign_dispatch",
  "threshold_may_be_understated",
  "oss_registration_date_unknown",
  "excluded_b2b",
  "excluded_deemed_supplier",
  "excluded_non_eur",
  "excluded_outside_eu",
  "excluded_imports",
  "excluded_stock_transfers",
  "excluded_services",
  "tbe_services_counted_not_estimated",
  "tbe_services_not_estimated",
  "b2b_local_reverse_charge_possible",
  "invalid_rows_ignored",
  "future_rows_ignored",
  "invalid_stock_countries_ignored",
  "marketplace_deemed_supplier_unknown",
  "non_eu_marketplace_deemed_supplier_likely",
  "stock_in_other_state_threshold_nuance",
  "vat_reported_used",
  "reported_vat_differs_from_regime",
  "rate_unavailable",
  "customer_unknown_assumed_b2c",
  "spain_special_territories",
  "northern_ireland_establishment_unverified",
];
