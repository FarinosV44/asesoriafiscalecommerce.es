import { aggregatesFromOssSales, type OssChoice, type OssSalesAggregation } from "@/lib/app/vat-input";
import { availableYears } from "@/lib/app/vat-view";
import { EU27, normaliseCountry } from "@/rules/countries";
import type { RegistrationSnapshot } from "@/rules/status";
import { estimateVat, type VatEstimate } from "@/rules/vat-estimate";

/**
 * Núcleo de `/app/iva/` (unidad VATEST-UI): de las filas ya leídas a la estimación del módulo puro. Sin E/S y sin reloj (`today` entra
 * por parámetro), para probarlo sin base de datos. NO calcula ningún IVA: reúne la entrada de `estimateVat` (`src/rules/vat-estimate.ts`)
 * y la llama.
 *
 * Qué se le pasa al módulo y de dónde sale:
 *  - `aggregates`: `oss_sales` con mes (base sin IVA por mes y país de destino; bienes a consumidores). Los totales anuales no entran
 *    (APP-DESIGN §4.8: no tienen desglose mensual) y se cuentan aparte. Cuando D7 traiga `sales_aggregates`, se sustituye aquí.
 *  - `ossRegistered`: un registro OSS de la Unión con estado «concedido» (los pendientes no cuentan: aún no rigen) o lo que elija la
 *    persona. La fecha de alta no se usa (el módulo aplica destino desde el mes 1 y lo avisa).
 *  - `stockCountries`: los Estados de la UE con stock que la persona indicó en el perfil (distintos del de establecimiento). `OTHER_EU`
 *    no se puede convertir en un país y no entra en el cálculo, pero `stockOtherEu` lo señala para que la pantalla lo avise.
 */
export interface VatCoreInput {
  today: string;
  establishmentCountry: string;
  ossSales: unknown;
  registrations: readonly Pick<RegistrationSnapshot, "kind" | "status">[];
  /** `null` = perfil incompleto (se desconoce el stock). */
  stockMarkets: readonly string[] | null;
  oss: OssChoice;
  /** Las importaciones vigentes de Amazon solo guardaron ventas con IVA cobrado por el vendedor (el mercado se dejó fuera al importar). */
  amazonSellerCollected?: boolean;
}

export interface VatCoreResult {
  estimate: VatEstimate;
  years: number[];
  aggregation: OssSalesAggregation;
  stockCountries: string[];
  /** El perfil tiene stock en «otros países de la UE» sin nombrarlos: no se puede tratar como venta local y la pantalla lo avisa. */
  stockOtherEu: boolean;
  profileComplete: boolean;
  /** El registro OSS que figura en sus registros (concedido). */
  ossFromRegistrations: boolean;
  /** Lo que se aplicó (la elección, o los registros con `auto`). */
  ossApplied: boolean;
}

const EU_CODES: ReadonlySet<string> = new Set(EU27.map((c) => c.code));

export function stockCountriesOf(stockMarkets: readonly string[] | null, establishment: string): string[] {
  const est = normaliseCountry(establishment);
  return [...new Set((stockMarkets ?? []).map(normaliseCountry).filter((m) => EU_CODES.has(m) && m !== est))].sort();
}

export function computeVat(input: VatCoreInput): VatCoreResult {
  const aggregation = aggregatesFromOssSales(input.ossSales, { amazonSellerCollected: input.amazonSellerCollected === true });
  const stockCountries = stockCountriesOf(input.stockMarkets, input.establishmentCountry);
  const ossFromRegistrations = input.registrations.some((r) => r.kind === "oss_union" && r.status === "granted");
  const ossApplied = input.oss === "auto" ? ossFromRegistrations : input.oss === "yes";
  const estimate = estimateVat({ today: input.today, establishmentCountry: input.establishmentCountry, aggregates: aggregation.aggregates, ossRegistered: ossApplied, stockCountries });
  // Los años con ventas se pueden elegir aunque el módulo no los resuma en `threshold.years` (un vendedor de fuera de la UE no tiene umbral).
  const years = [...new Set([...availableYears(estimate), ...aggregation.aggregates.map((a) => Number(a.period.slice(0, 4))).filter((y) => y <= Number(input.today.slice(0, 4)))])].sort((a, b) => b - a);
  const stockOtherEu = (input.stockMarkets ?? []).some((m) => normaliseCountry(m) === "OTHER_EU");
  return { estimate, years, aggregation, stockCountries, stockOtherEu, profileComplete: input.stockMarkets !== null, ossFromRegistrations, ossApplied };
}
