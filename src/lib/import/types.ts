/**
 * Contrato de las importaciones de ventas (unidad IMPORTS, docs/APP-DESIGN.md §5).
 *
 * `SalesAggregate` es lo ÚNICO que sale de un lector de Amazon o Shopify: una fila por combinación de periodo, países,
 * clasificación y moneda, con importes sumados en céntimos. No hay nombres, direcciones, correos, identificadores de pedido
 * ni ninguna columna fuera de la lista blanca de cada fuente (minimización: ECC es encargado del tratamiento).
 *
 * DEBE PERMANECER IDÉNTICO a `SalesAggregate` y a los tipos `Sales*` de `src/rules/vat-estimate.ts` (rama `vatest`, §4.8 de
 * APP-DESIGN: espejo en camelCase de `sales_aggregates`). Al integrar, uno de los dos módulos reexporta el otro; los nombres
 * de campo y las enumeraciones no se cambian por separado.
 *
 * Semántica fijada aquí (VATEST la consume tal cual):
 *  - `netCents` va CON SIGNO: las ventas suman y los reembolsos restan dentro del mismo grupo. Nunca se convierte de moneda.
 *  - `vatCents` es el IVA ya cobrado que informa la fuente, con el mismo signo que `netCents`; `undefined` si la fuente no
 *    trae la columna.
 *  - `customer`: `b2b` si la fila trae número de IVA del comprador (el número se descarta), `b2c` si la columna existe y viene
 *    vacía, `unknown` si la fuente no puede saberlo (Shopify, o Amazon sin la columna).
 *  - `collectedBy`: Amazon `TAX_COLLECTION_RESPONSIBILITY` (`MARKETPLACE` -> `marketplace`, `SELLER` -> `seller`, otro ->
 *    `unknown`); Shopify, `seller`.
 *  - `scheme` (solo Amazon, que da país de salida y de llegada): `stock_transfer` para traspasos entre almacenes propios;
 *    `deemed_supplier` si el esquema de la fuente lo dice; si no, por geografía: llegada fuera de la UE `export`, salida fuera
 *    de la UE y llegada en la UE `import`, mismo país `domestic`, distintos países de la UE `intra_eu_b2b` o
 *    `intra_eu_b2c_distance` según `customer`. Sin país de salida válido queda sin informar y VATEST lo deduce.
 *  - `supply`: no se informa (bienes por defecto). Ni Amazon ni Shopify dan un dato fiable a nivel de pedido.
 *  - `currency` va siempre informada; varias monedas conviven y VATEST excluye las que no son EUR.
 *  - `txCount`: filas del archivo sumadas en el grupo.
 */

/** Fuentes de `sales_aggregates`/`sales_imports`. Los lectores de este directorio producen las tres últimas. */
export type SalesSource = "manual" | "csv_generic" | "amazon_vtr" | "shopify_orders";
export type ImportSource = Extract<SalesSource, "csv_generic" | "amazon_vtr" | "shopify_orders">;
export type SalesScheme = "domestic" | "intra_eu_b2c_distance" | "intra_eu_b2b" | "export" | "import" | "stock_transfer" | "deemed_supplier" | "unknown";
export type SalesCustomer = "b2c" | "b2b" | "unknown";
/** `tbe_services`: servicios electrónicos, de telecomunicaciones y de radiodifusión a consumidores (igual que VATEST). */
export type SalesSupply = "goods" | "services" | "tbe_services";
export type SalesCollectedBy = "seller" | "marketplace" | "unknown";

export type SalesAggregate = {
  /** `AAAA-MM`. */
  period: string;
  /** País de destino (ISO 3166-1 alfa-2 en mayúsculas; Grecia es `GR`). */
  arrivalCountry: string;
  departureCountry?: string;
  source: SalesSource;
  scheme?: SalesScheme;
  customer?: SalesCustomer;
  supply?: SalesSupply;
  collectedBy?: SalesCollectedBy;
  /** Base imponible en céntimos, sin IVA, con signo (reembolsos en negativo). */
  netCents: number;
  vatCents?: number | null;
  currency?: string;
  goodsCategory?: string;
  txCount?: number;
};

/**
 * Avisos de una importación que NO descartan nada: las filas cuentan, pero la persona debe saberlo. Recuentos de filas, sin valores. Se
 * guardan junto a los descartes en `sales_imports.skipped` (jsonb de recuentos) con estas claves, que `parseSkipped` ignora.
 */
export interface ImportNotes {
  /** Filas que salen de un Estado de la UE distinto del de establecimiento (stock allí): el umbral de 10.000 € puede no aplicar (art. 73 LIVA). */
  departure_other_eu?: number;
  /** Amazon: filas guardadas sin saber si vende el vendedor o el mercado (falta o es ilegible la columna de responsabilidad de cobro del IVA). */
  collection_unknown?: number;
}

/** Motivos de descarte de una fila: solo recuentos por código, nunca valores del archivo. */
export type SkipReason =
  | "missing_date"
  | "bad_date"
  | "missing_country"
  | "bad_country"
  | "missing_currency"
  | "bad_currency"
  | "bad_amount"
  | "transaction_type_other"
  | "cancelled"
  | "unpaid"
  | "line_item_row"
  /** CSV genérico (D7): fila en una moneda que no es el euro (el umbral de 10.000 € se mide en euros; nada se convierte). */
  | "currency_not_eur"
  /** CSV genérico: venta a una empresa con número de IVA (no cuenta para el umbral de ventas a distancia). */
  | "b2b_excluded"
  /** CSV genérico: tipo de cliente que no es B2C ni B2B. */
  | "bad_customer"
  /** CSV genérico: destino igual al país de establecimiento (no es una venta a distancia intracomunitaria). */
  | "own_country"
  /** Amazon y Shopify, al preparar el guardado: venta que no es a distancia intracomunitaria (nacional, exportación, importación o traspaso entre almacenes propios). */
  | "not_distance_sale"
  /** Amazon, al preparar el guardado: venta del esquema de proveedor presunto (el mercado la declara, no cuenta para el umbral del vendedor). */
  | "deemed_supplier"
  /** Al preparar el guardado: mes y país cuyo neto sale negativo (más devoluciones que ventas). Cuenta grupos, no filas. */
  | "negative_total";

export const IMPORT_ERROR_CODES = [
  "file_too_large",
  "too_many_rows",
  "too_many_columns",
  "cell_too_long",
  "timeout",
  "aborted",
  "empty_file",
  "not_text",
  "unclosed_quotes",
  "header_missing",
  "unknown_format",
  "missing_columns",
  "no_usable_rows",
  "too_many_periods",
  "too_many_groups",
  "date_format_ambiguous",
  "bad_input",
] as const;
export type ImportErrorCode = (typeof IMPORT_ERROR_CODES)[number];

export interface ImportFailure {
  ok: false;
  code: ImportErrorCode;
  /** Texto fijo (inglés) sin ningún fragmento del archivo. La interfaz traduce por `code`. */
  message: string;
}

export type ImportWarning =
  /** Los reembolsos de Shopify no traen fecha: se imputan al mes del pedido y su base es una estimación proporcional. */
  | "refund_month_approximate"
  /** No hay columna de IVA: `vatCents` queda vacío. */
  | "tax_column_missing"
  /** La fuente no distingue B2B: `customer` queda `unknown` en todo o parte del archivo. */
  | "b2b_unknown"
  /** El archivo mezcla monedas y nada se ha convertido. */
  | "multiple_currencies"
  /** El primer o el último mes del archivo no está completo (`partialPeriods` dice cuáles): la interfaz pide confirmación. */
  | "partial_period";

export interface ImportSuccess {
  ok: true;
  source: ImportSource;
  parserVersion: string;
  aggregates: SalesAggregate[];
  /** `AAAA-MM` ordenados, sin repetidos (<= 36). */
  periods: string[];
  /**
   * Meses parciales (APP-DESIGN §5.1): el primer mes si el primer día visto no es el 1, y el último si el último día visto
   * no es el último del mes. Con ellos, `warnings` incluye `partial_period` y la interfaz pide confirmación antes de guardar.
   */
  partialPeriods: string[];
  fileBytes: number;
  /** sha-256 hexadecimal del archivo, calculado mientras se lee. */
  fileSha256: string;
  rowsRead: number;
  rowsUsed: number;
  skipped: Partial<Record<SkipReason, number>>;
  /** Avisos por código (sin valores): la interfaz los redacta. */
  warnings: ImportWarning[];
}

export type ImportResult = ImportSuccess | ImportFailure;
