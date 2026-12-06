import type { UploadSource } from "@/lib/import/limits";
import type { ImportErrorCode, ImportWarning, SkipReason } from "@/lib/import/types";
import type { PlatformLang } from "@/lib/platform-lang";
import type { SaleErrorCode } from "@/lib/app/sales-input";

/**
 * Textos de «Ventas» (`/app/ventas/`, `/api/app/upload/ventas/`, unidad D7): inglés natural primero (D-066) y español de España. Solo
 * datos y funciones puras, sin imports de servidor: los componentes de cliente (formularios, subida) pueden importarlo. Los textos del
 * criterio del umbral (estados, avisos, nota de estimación) NO se repiten aquí: salen de `src/rules/status-text.ts` y `home-copy.ts`.
 *
 * Reglas de redacción: siempre «estimación», nunca «declaración»; ningún importe ni umbral en el texto fijo (el umbral llega como
 * parámetro desde `src/rules/status.ts`); nada de «próximamente».
 */

/** Códigos de fallo de la ruta de subida. Los de lectura del archivo son los `ImportErrorCode` del lector. */
export const UPLOAD_ERROR_CODES = [
  "sign_in",
  "too_many",
  "forbidden",
  "not_found",
  "bad_type",
  "too_large",
  "empty",
  "notice_required",
  "plan_limit",
  "plan_limit_marketplaces",
  "import_limit",
  "partial_period",
  "duplicate",
  "unavailable",
  "upload_failed",
  "failed",
] as const;
export type UploadErrorCode = (typeof UPLOAD_ERROR_CODES)[number];

export type UiImportCode = ImportErrorCode | UploadErrorCode;

export interface SalesCopy {
  meta: { title: string };
  nav: string;
  page: {
    title: string;
    lead: (threshold: string) => string;
    addCta: string;
    saved: string;
    removed: string;
    importRemoved: string;
    readOnly: string;
    pagination: { label: string; previous: string; next: string; range: (from: number, to: number, total: number) => string };
  };
  destinations: { title: string; lead: (year: number) => string; caption: string; columns: { country: string; amount: string }; total: string };
  entries: {
    title: string;
    lead: string;
    caption: string;
    columns: { period: string; destination: string; amount: string; source: string; actions: string };
    annual: (year: number) => string;
    month: (label: string) => string;
    sourceManual: string;
    sourceCsv: string;
    sourceAmazon: string;
    sourceShopify: string;
    editButton: string;
    edit: (label: string) => string;
    remove: (label: string) => string;
    fromFile: string;
    emptyTitle: string;
    emptyText: string;
    mixNote: string;
  };
  form: {
    addTitle: string;
    editTitle: string;
    lead: string;
    year: string;
    month: string;
    annualOption: string;
    monthPlaceholder: string;
    country: string;
    countryPlaceholder: string;
    countryHint: string;
    /** Buscador y mensaje vacío del selector de listas largas (países). */
    searchPlaceholder: string;
    noResults: string;
    amount: string;
    amountHint: string;
    save: string;
    saving: string;
    cancel: string;
  };
  errors: Record<SaleErrorCode, string>;
  server: { notFound: string; forbidden: string; duplicate: string; limit: string };
  remove: { button: string; ask: string; confirm: string; cancel: string; removing: string };
  importCard: {
    title: string;
    lead: string;
    template: string;
    templateHint: string;
    columnsTitle: string;
    columns: ReadonlyArray<{ name: string; text: string }>;
    rules: ReadonlyArray<string>;
    fileLabel: string;
    fileHint: (mb: number) => string;
    noticeTitle: string;
    notice: (dpaHref: string) => ReadonlyArray<{ text: string } | { link: { label: string; href: string } }>;
    /** Aviso de encargado de Amazon y Shopify: sus informes traen datos de compradores, que se descartan al leer cada fila. */
    noticeMarketplaces: (dpaHref: string) => ReadonlyArray<{ text: string } | { link: { label: string; href: string } }>;
    noticeCheck: string;
    submit: string;
    uploading: string;
    planTitle: string;
    planText: string;
    planCta: string;
    /** Elección de fuente (CSV genérico, informe de Amazon, exportación de Shopify) y ayuda de cada una (IMPORT-UI). */
    sourceLegend: string;
    sources: Record<UploadSource, { label: string; hint: string }>;
    /** Dónde descargar cada informe y qué se lee de él. Genérico a propósito: los menús de Amazon y Shopify cambian. */
    help: Record<Exclude<UploadSource, "csv_generic">, { title: string; steps: ReadonlyArray<string>; rules: ReadonlyArray<string> }>;
    pricesIncludeVat: { label: string; hint: string };
    marketplacesPlanTitle: string;
    marketplacesPlanText: string;
    /** Paso 1: leer el archivo sin guardar. */
    check: string;
    checking: string;
    /** Paso 2: lo que se ha leído y lo que quedaría guardado. */
    preview: {
      title: string;
      lead: string;
      stats: (rowsRead: number, rowsUsed: number, months: number) => string;
      byCountry: string;
      byMonth: string;
      country: string;
      month: string;
      amount: string;
      total: string;
      nothingToSave: string;
      leftOut: string;
      replaceNote: string;
      save: string;
      saving: string;
      saveAnyway: string;
      change: string;
    };
    done: (months: number, rowsUsed: number) => string;
    duplicate: string;
    skipped: string;
    skipReason: Record<SkipReason, string>;
    warning: Record<ImportWarning, string>;
    partialTitle: string;
    partialText: (periods: string) => string;
    partialConfirm: string;
    /** Filas que salen de otro Estado de la UE distinto del de establecimiento: el umbral puede no aplicar (art. 73 LIVA). */
    departureTitle: string;
    departureText: (rows: number) => string;
    errors: Record<UiImportCode, string>;
    /** Mensajes que cambian en Amazon y Shopify (otro formato y otros topes que los del CSV genérico). */
    marketplaceErrors: (limits: { mb: number; rows: number }) => Partial<Record<UiImportCode, string>>;
    noFile: string;
    noNotice: string;
    seeResult: string;
  };
  imports: {
    title: string;
    lead: string;
    caption: string;
    columns: { periods: string; source: string; imported: string; rows: string; status: string; actions: string };
    source: string;
    sources: Record<UploadSource, string>;
    status: { completed: string; superseded: string };
    rows: (used: number, read: number) => string;
    remove: (label: string) => string;
    removeButton: string;
    removeAsk: string;
    removeNote: string;
    emptyTitle: string;
    emptyText: string;
    more: (n: number) => string;
  };
}

const SKIP_EN: Record<SkipReason, string> = {
  missing_date: "no month or date",
  bad_date: "month or date not recognised",
  missing_country: "no destination country",
  bad_country: "destination country not recognised",
  missing_currency: "currency left empty",
  bad_currency: "currency not recognised",
  bad_amount: "amount not recognised",
  transaction_type_other: "other transaction type",
  cancelled: "cancelled",
  unpaid: "not paid",
  line_item_row: "extra order line",
  currency_not_eur: "not in euros",
  b2b_excluded: "sale to a business",
  bad_customer: "customer type not recognised",
  own_country: "destination is your own country",
  negative_total: "refunds above sales for that month and country",
  not_distance_sale: "not a sale to another EU country (domestic, export, import or stock transfer)",
  deemed_supplier: "sale declared by the marketplace as deemed supplier",
};
const SKIP_ES: Record<SkipReason, string> = {
  missing_date: "sin mes ni fecha",
  bad_date: "mes o fecha no reconocidos",
  missing_country: "sin país de destino",
  bad_country: "país de destino no reconocido",
  missing_currency: "moneda vacía",
  bad_currency: "moneda no reconocida",
  bad_amount: "importe no reconocido",
  transaction_type_other: "otro tipo de operación",
  cancelled: "cancelada",
  unpaid: "sin pagar",
  line_item_row: "línea adicional de un pedido",
  currency_not_eur: "no está en euros",
  b2b_excluded: "venta a una empresa",
  bad_customer: "tipo de cliente no reconocido",
  own_country: "el destino es tu propio país",
  negative_total: "devoluciones superiores a las ventas de ese mes y país",
  not_distance_sale: "no es una venta a otro país de la UE (nacional, exportación, importación o traspaso de stock)",
  deemed_supplier: "venta que declara el mercado como proveedor presunto",
};

const en: SalesCopy = {
  meta: { title: "Sales" },
  nav: "Sales",
  page: {
    title: "Sales",
    lead: (t) => `Keep track of your sales to consumers in other EU countries against the ${t} distance-selling threshold. Enter them by hand or import a CSV file.`,
    addCta: "Add sales",
    saved: "Sales saved.",
    removed: "Sales entry deleted.",
    importRemoved: "Import deleted, with the sales it brought in.",
    readOnly: "You can view this company's sales but not change them. Ask an owner, admin or member if something needs updating.",
    pagination: { label: "Sales pages", previous: "Previous", next: "Next", range: (a, b, t) => `${a} to ${b} of ${t}` },
  },
  destinations: {
    title: "By destination country",
    lead: (y) => `What counts towards the threshold in ${y}, country by country.`,
    caption: "Sales counted this year by destination country",
    columns: { country: "Country", amount: "Net sales" },
    total: "Total",
  },
  entries: {
    title: "Sales entries",
    lead: "Net sales (without VAT) by month and destination country, for this year and last year.",
    caption: "Sales entries by month and destination country",
    columns: { period: "Period", destination: "Destination", amount: "Net sales", source: "Source", actions: "Actions" },
    annual: (y) => `${y}, full year`,
    month: (label) => label,
    sourceManual: "Entered by hand",
    sourceCsv: "CSV file",
    sourceAmazon: "Amazon report",
    sourceShopify: "Shopify export",
    editButton: "Edit",
    edit: (label) => `Edit ${label}`,
    remove: (label) => `Delete ${label}`,
    fromFile: "Comes from an import. Delete the import to remove it.",
    emptyTitle: "No sales entered yet",
    emptyText: "Add what you sold to consumers in other EU countries and we will show how close you are to the threshold.",
    mixNote: "Entries by hand and from files add up. If you import a file for months you already entered by hand, delete those entries first or the same sales will count twice.",
  },
  form: {
    addTitle: "Add sales",
    editTitle: "Edit sales entry",
    lead: "Net sales to consumers in one EU country for one month, without VAT and in euros. For a country you only have a yearly total for, choose the full year.",
    year: "Year",
    month: "Month",
    annualOption: "Full year (one total)",
    monthPlaceholder: "Choose a month",
    country: "Destination country",
    countryPlaceholder: "Choose a country",
    countryHint: "Only EU countries other than the one your company is established in.",
    searchPlaceholder: "Search countries",
    noResults: "No matches",
    amount: "Net sales in euros",
    amountHint: "Without VAT, for example 1250.50 or 1250,50.",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
  },
  errors: {
    year_invalid: "Choose this year or last year. The threshold only looks at those two.",
    month_invalid: "Choose a month, or the full year.",
    month_future: "That month has not happened yet.",
    country_required: "Choose the destination country.",
    country_invalid: "Choose an EU country.",
    country_own: "Sales to the country you are established in do not count towards this threshold.",
    amount_required: "Enter the net sales.",
    amount_invalid: "Enter an amount above zero in euros, for example 1250.50. Thousands separators such as 1,234 are ambiguous: write 1234.",
    amount_too_large: "That amount is too large.",
  },
  server: {
    notFound: "We could not find that entry.",
    forbidden: "You do not have permission to change this company's sales.",
    duplicate: "You already have an entry for that period and country. Edit it instead.",
    limit: "This company has reached the maximum number of sales entries. Delete old ones first.",
  },
  remove: { button: "Delete", ask: "Delete this entry?", confirm: "Yes, delete", cancel: "Keep it", removing: "Deleting…" },
  importCard: {
    title: "Import sales from a file",
    lead: "Choose where the file comes from and upload it. Amazon and Shopify files are checked first, so you see the totals before anything is saved. A new file replaces what earlier files from the same source said about the same months.",
    template: "Download the template",
    templateHint: "CSV, ready to fill in",
    columnsTitle: "Columns",
    columns: [
      { name: "month", text: "The month (2026-03) or a full date (2026-03-17)." },
      { name: "destination_country", text: "Two-letter country code, for example DE or FR." },
      { name: "net_amount", text: "Net sales in euros, without VAT. Refunds in negative." },
      { name: "currency", text: "Optional. Only EUR is accepted." },
      { name: "customer_type", text: "Optional. B2C or B2B; B2B rows are left out." },
    ],
    rules: [
      "Only list sales to consumers in other EU countries. Sales to the country you are established in are left out.",
      "Any other column is ignored and never read.",
      "The same file cannot be imported twice.",
    ],
    fileLabel: "CSV file",
    fileHint: (mb) => `Up to ${mb} MB. Comma, semicolon or tab separated.`,
    noticeTitle: "How we handle your file",
    notice: (dpa) => [
      { text: "ECC reads this file on your behalf, as a data processor, under the " },
      { link: { label: "data processing agreement", href: dpa } },
      { text: " that goes with the platform terms. The file is read in memory and is not kept: we store only the totals by month and country, a fingerprint of the file and some counts. Leave out names, addresses, emails and order numbers. Those columns are ignored, but you are responsible for what you upload." },
    ],
    noticeMarketplaces: (dpa) => [
      { text: "ECC reads this file on your behalf, as a data processor, under the " },
      { link: { label: "data processing agreement", href: dpa } },
      { text: " that goes with the platform terms. The report may contain buyer details. We read it in memory and use only the columns listed above: names, addresses, emails, VAT numbers and order numbers are dropped as each row is read, and the file is not kept. We store only the totals by month and country, a fingerprint of the file and some counts. You are responsible for what you upload." },
    ],
    noticeCheck: "I have read this notice, and the file only contains sales data I am allowed to share with ECC.",
    submit: "Import file",
    uploading: "Importing…",
    planTitle: "CSV import is part of the Control plan",
    planText: "On the Free plan you can enter sales by hand. Upgrade to Control to import files.",
    planCta: "See plans",
    sourceLegend: "Where does the file come from?",
    sources: {
      csv_generic: { label: "Generic CSV", hint: "Our template: one row per month and country." },
      amazon_vtr: { label: "Amazon VAT Transactions Report", hint: "The report from Seller Central." },
      shopify_orders: { label: "Shopify orders export", hint: "The orders CSV from the Shopify admin." },
    },
    help: {
      amazon_vtr: {
        title: "Where to find this report",
        steps: [
          "In Seller Central, open the VAT reports and download the VAT Transactions Report as a CSV file for the period you need. Menu names change from time to time: look for the report name.",
          "If the file is larger than the limit, download it by quarter or by month and import each file in turn.",
        ],
        rules: [
          "Only sales to consumers shipped to other EU countries count. Business sales (with a buyer VAT number), exports, imports, sales in your own country, stock transfers between warehouses and sales where Amazon is the deemed supplier are left out.",
          "Amounts must be in euros. Other currencies are left out and nothing is converted.",
          "We read the date, country, amounts, currency, transaction type, who collects the VAT and whether a buyer VAT number is present. Buyer names, addresses, order numbers and VAT numbers are never read or kept.",
        ],
      },
      shopify_orders: {
        title: "Where to find this export",
        steps: [
          "In the Shopify admin, open Orders, export the orders you need as a CSV file and import that file here. Choose the date range of the months you want to count.",
          "If the file is larger than the limit, export it by quarter or by month and import each file in turn.",
        ],
        rules: [
          "Shopify does not say whether a buyer is a business, so every paid order counts as a sale to a consumer. Remove business orders from the file first.",
          "Cancelled and unpaid orders are left out. Shipping counts as part of the net sale. Refunds are counted in the month of the original order.",
          "Amounts must be in euros. Other currencies are left out and nothing is converted. Orders shipped to your own country are left out.",
          "We read the paid and order dates, country, currency, subtotal, shipping, taxes and refunds. Names, emails, addresses, phone numbers and order numbers are never read or kept.",
        ],
      },
    },
    pricesIncludeVat: { label: "My store's prices include VAT", hint: "We subtract the VAT in the file to get net sales. Leave it unticked if your prices are shown without VAT." },
    marketplacesPlanTitle: "Amazon and Shopify import is part of the Control plan",
    marketplacesPlanText: "On the Free plan you can enter sales by hand. Upgrade to Control to import Amazon and Shopify files.",
    check: "Check the file",
    checking: "Checking…",
    preview: {
      title: "What we read",
      lead: "Nothing is saved yet. Check the totals below and save the import if they look right.",
      stats: (read, used, months) => `${read} ${read === 1 ? "row" : "rows"} read, ${used} counted, covering ${months} ${months === 1 ? "month" : "months"}.`,
      byCountry: "By destination country",
      byMonth: "By month",
      country: "Country",
      month: "Month",
      amount: "Net sales",
      total: "Total",
      nothingToSave: "Nothing would be added to your counter: no sale in the file counts towards the threshold.",
      leftOut: "Left out of the totals:",
      replaceNote: "Saving replaces what earlier files from this source said about the same months.",
      save: "Save import",
      saving: "Saving…",
      saveAnyway: "Save anyway",
      change: "Choose another file",
    },
    done: (months, rows) => `Imported ${rows} ${rows === 1 ? "row" : "rows"} covering ${months} ${months === 1 ? "month" : "months"}.`,
    duplicate: "This file was already imported. Nothing has changed.",
    skipped: "Left out:",
    skipReason: SKIP_EN,
    warning: {
      refund_month_approximate: "Refunds are counted in the month of the order.",
      tax_column_missing: "The file has no VAT column.",
      b2b_unknown: "The file has no customer-type column. Check that it only lists sales to consumers.",
      multiple_currencies: "The file mixes currencies.",
      partial_period: "The first or last month is not complete.",
    },
    partialTitle: "Some months look incomplete",
    partialText: (p) => `The file does not cover all of ${p}. Importing replaces everything earlier files said about those months, so any sales missing from this file would no longer count.`,
    partialConfirm: "Import anyway",
    departureTitle: "Goods shipped from another EU country",
    departureText: (n) =>
      `${n} ${n === 1 ? "row ships" : "rows ship"} from an EU country other than the one you are established in. Under art. 73 LIVA, the EUR 10,000 limit does not apply to intra-EU distance sales made, even partly, from another Member State, so destination VAT may be due from the first sale. ${n === 1 ? "This row is" : "These rows are"} still counted here. Confirm the position with a tax adviser.`,
    errors: {
      file_too_large: "The file is too large. The limit is 5 MB.",
      too_many_rows: "The file has too many rows. The limit is 50,000. Split it by month.",
      too_many_columns: "The file has too many columns.",
      cell_too_long: "A cell in the file is too long.",
      timeout: "Reading the file took too long. Try a smaller file.",
      aborted: "The upload was cancelled.",
      empty_file: "The file is empty.",
      not_text: "That does not look like a CSV text file.",
      unclosed_quotes: "The file has an unclosed quotation mark. Check the file and try again.",
      header_missing: "The first row must be the column names. Use the template.",
      unknown_format: "The file does not match the template. Use the template's column names.",
      missing_columns: "The file is missing required columns: month, destination_country and net_amount (or their Spanish equivalents in the template).",
      no_usable_rows: "No row in the file could be used. Check the months, countries and amounts against the template.",
      too_many_periods: "The file covers more than 36 months. Split it.",
      too_many_groups: "The file has too many different months and countries. Split it.",
      date_format_ambiguous: "We cannot tell day from month in the dates. Use the format 2026-03-17.",
      bad_input: "We could not read that file.",
      sign_in: "Your session has ended. Sign in again and retry.",
      too_many: "Too many uploads. Wait a minute and try again.",
      forbidden: "You do not have permission to import sales for this company.",
      not_found: "We could not find that company.",
      bad_type: "Send the file as a form upload.",
      too_large: "The file is too large. The limit is 5 MB.",
      empty: "Choose a file first.",
      notice_required: "Confirm that you have read the notice about how we handle your file.",
      plan_limit: "CSV import is part of the Control plan. Upgrade to import files.",
      plan_limit_marketplaces: "Amazon and Shopify import is part of the Control plan. Upgrade to import files.",
      import_limit: "You have reached this month's import limit for your plan. It renews next month or when you change plan.",
      partial_period: "Some months look incomplete. Confirm to import anyway.",
      duplicate: "This file was already imported.",
      unavailable: "Importing is not available right now. Try again in a moment.",
      upload_failed: "The upload did not finish. Try again.",
      failed: "We could not import that file. Try again.",
    },
    marketplaceErrors: ({ mb, rows }) => ({
      file_too_large: `The file is too large. The limit is ${mb} MB. Export it by quarter or by month.`,
      too_large: `The file is too large. The limit is ${mb} MB. Export it by quarter or by month.`,
      too_many_rows: `The file has too many rows. The limit is ${rows.toLocaleString("en-US")}. Export it by quarter or by month.`,
      header_missing: "The first row must be the column names, as the report exports them.",
      unknown_format: "This file does not look like the report you chose. Check the source above and download the report again.",
      missing_columns: "The file is missing columns we need (date, country, currency and amounts). Download the full report again, without removing columns.",
      no_usable_rows: "Nothing in the file counts as a sale to a consumer in another EU country. Check the period, the currency and the source you chose.",
      too_many_groups: "The file has too many different months and countries. Export it by quarter or by month.",
    }),
    noFile: "Choose a file first.",
    noNotice: "Confirm that you have read the notice.",
    seeResult: "See the result below",
  },
  imports: {
    title: "Imports",
    lead: "Each file replaces the earlier ones for the months it covers. Deleting an import also deletes the sales it brought in.",
    caption: "Imported files",
    columns: { periods: "Months covered", source: "Source", imported: "Imported", rows: "Rows used", status: "Status", actions: "Actions" },
    source: "Source",
    sources: { csv_generic: "CSV file", amazon_vtr: "Amazon report", shopify_orders: "Shopify export" },
    status: { completed: "Active", superseded: "Replaced by a newer file" },
    rows: (u, r) => `${u} of ${r}`,
    remove: (label) => `Delete import ${label}`,
    removeButton: "Delete",
    removeAsk: "Delete this import and its sales?",
    removeNote: "Months it covered will have no file data until you import again. A file it replaced does not count again: if you upload that file again it will come back as a duplicate, unless you first delete its “Replaced by a newer file” entry. Your monthly import allowance is not given back.",
    emptyTitle: "No files imported yet",
    emptyText: "When you import a file it will be listed here, by the months it covers.",
    more: (n) => `+${n} more`,
  },
};

const es: SalesCopy = {
  meta: { title: "Ventas" },
  nav: "Ventas",
  page: {
    title: "Ventas",
    lead: (t) => `Sigue tus ventas a consumidores de otros países de la UE frente al umbral de ventas a distancia de ${t}. Escríbelas a mano o importa un archivo CSV.`,
    addCta: "Añadir ventas",
    saved: "Ventas guardadas.",
    removed: "Entrada de ventas borrada.",
    importRemoved: "Importación borrada, con las ventas que trajo.",
    readOnly: "Puedes ver las ventas de esta empresa, pero no cambiarlas. Pide a un propietario, administrador o miembro que las actualice.",
    pagination: { label: "Páginas de ventas", previous: "Anterior", next: "Siguiente", range: (a, b, t) => `${a} a ${b} de ${t}` },
  },
  destinations: {
    title: "Por país de destino",
    lead: (y) => `Lo que cuenta para el umbral en ${y}, país por país.`,
    caption: "Ventas de este año que cuentan, por país de destino",
    columns: { country: "País", amount: "Ventas netas" },
    total: "Total",
  },
  entries: {
    title: "Entradas de ventas",
    lead: "Ventas netas (sin IVA) por mes y país de destino, de este año y del anterior.",
    caption: "Entradas de ventas por mes y país de destino",
    columns: { period: "Periodo", destination: "Destino", amount: "Ventas netas", source: "Origen", actions: "Acciones" },
    annual: (y) => `${y}, año completo`,
    month: (label) => label,
    sourceManual: "A mano",
    sourceCsv: "Archivo CSV",
    sourceAmazon: "Informe de Amazon",
    sourceShopify: "Exportación de Shopify",
    editButton: "Editar",
    edit: (label) => `Editar ${label}`,
    remove: (label) => `Borrar ${label}`,
    fromFile: "Viene de una importación. Borra la importación para quitarla.",
    emptyTitle: "Todavía no has introducido ventas",
    emptyText: "Añade lo que has vendido a consumidores de otros países de la UE y te mostramos cuánto te falta para el umbral.",
    mixNote: "Las entradas a mano y las de archivos se suman. Si importas un archivo de meses que ya habías escrito a mano, borra antes esas entradas o las mismas ventas contarán dos veces.",
  },
  form: {
    addTitle: "Añadir ventas",
    editTitle: "Editar entrada de ventas",
    lead: "Ventas netas a consumidores de un país de la UE en un mes, sin IVA y en euros. Si de un país solo tienes el total del año, elige año completo.",
    year: "Año",
    month: "Mes",
    annualOption: "Año completo (un solo total)",
    monthPlaceholder: "Elige un mes",
    country: "País de destino",
    countryPlaceholder: "Elige un país",
    countryHint: "Solo países de la UE distintos de aquel donde está establecida tu empresa.",
    searchPlaceholder: "Buscar país",
    noResults: "Sin resultados",
    amount: "Ventas netas en euros",
    amountHint: "Sin IVA, por ejemplo 1250,50 o 1250.50.",
    save: "Guardar",
    saving: "Guardando…",
    cancel: "Cancelar",
  },
  errors: {
    year_invalid: "Elige este año o el anterior. El umbral solo mira esos dos.",
    month_invalid: "Elige un mes o el año completo.",
    month_future: "Ese mes todavía no ha llegado.",
    country_required: "Elige el país de destino.",
    country_invalid: "Elige un país de la UE.",
    country_own: "Las ventas al país donde estás establecido no cuentan para este umbral.",
    amount_required: "Escribe las ventas netas.",
    amount_invalid: "Escribe un importe mayor que cero en euros, por ejemplo 1250,50. Los separadores de miles como en 1,234 son ambiguos: escribe 1234.",
    amount_too_large: "Ese importe es demasiado grande.",
  },
  server: {
    notFound: "No hemos encontrado esa entrada.",
    forbidden: "No tienes permiso para cambiar las ventas de esta empresa.",
    duplicate: "Ya tienes una entrada de ese periodo y país. Edítala en su lugar.",
    limit: "Esta empresa ha llegado al máximo de entradas de ventas. Borra las antiguas primero.",
  },
  remove: { button: "Borrar", ask: "¿Borrar esta entrada?", confirm: "Sí, borrar", cancel: "Conservarla", removing: "Borrando…" },
  importCard: {
    title: "Importar ventas desde un archivo",
    lead: "Elige de dónde viene el archivo y súbelo. Los archivos de Amazon y Shopify se revisan primero, para que veas los totales antes de guardar nada. Un archivo nuevo sustituye lo que decían los anteriores de la misma fuente sobre los mismos meses.",
    template: "Descargar la plantilla",
    templateHint: "CSV listo para rellenar",
    columnsTitle: "Columnas",
    columns: [
      { name: "mes", text: "El mes (2026-03) o una fecha completa (2026-03-17)." },
      { name: "pais_destino", text: "Código de país de dos letras, por ejemplo DE o FR." },
      { name: "base_imponible", text: "Ventas netas en euros, sin IVA. Las devoluciones, en negativo." },
      { name: "moneda", text: "Opcional. Solo se admite EUR." },
      { name: "tipo_cliente", text: "Opcional. B2C o B2B; las filas B2B se dejan fuera." },
    ],
    rules: [
      "Incluye solo ventas a consumidores de otros países de la UE. Las ventas al país donde estás establecido se dejan fuera.",
      "Cualquier otra columna se ignora y no se lee.",
      "El mismo archivo no se puede importar dos veces.",
    ],
    fileLabel: "Archivo CSV",
    fileHint: (mb) => `Hasta ${mb} MB. Separado por comas, puntos y comas o tabuladores.`,
    noticeTitle: "Cómo tratamos tu archivo",
    notice: (dpa) => [
      { text: "ECC lee este archivo por cuenta tuya, como encargado del tratamiento, conforme al " },
      { link: { label: "encargo de tratamiento de datos", href: dpa } },
      { text: " que acompaña a las condiciones de la plataforma. El archivo se lee en memoria y no se conserva: guardamos solo los totales por mes y país, una huella del archivo y algunos recuentos. No incluyas nombres, direcciones, correos ni números de pedido. Esas columnas se ignoran, pero eres responsable de lo que subes." },
    ],
    noticeMarketplaces: (dpa) => [
      { text: "ECC lee este archivo por cuenta tuya, como encargado del tratamiento, conforme al " },
      { link: { label: "encargo de tratamiento de datos", href: dpa } },
      { text: " que acompaña a las condiciones de la plataforma. El informe puede traer datos de compradores. Lo leemos en memoria y usamos solo las columnas indicadas arriba: nombres, direcciones, correos, números de IVA y números de pedido se descartan al leer cada fila, y el archivo no se conserva. Guardamos solo los totales por mes y país, una huella del archivo y algunos recuentos. Eres responsable de lo que subes." },
    ],
    noticeCheck: "He leído este aviso y el archivo solo contiene datos de ventas que puedo compartir con ECC.",
    submit: "Importar archivo",
    uploading: "Importando…",
    planTitle: "La importación de CSV es del plan Control",
    planText: "Con el plan Gratis puedes escribir las ventas a mano. Pásate a Control para importar archivos.",
    planCta: "Ver planes",
    sourceLegend: "¿De dónde viene el archivo?",
    sources: {
      csv_generic: { label: "CSV genérico", hint: "Nuestra plantilla: una fila por mes y país." },
      amazon_vtr: { label: "Informe de transacciones de IVA de Amazon", hint: "El informe de Seller Central." },
      shopify_orders: { label: "Exportación de pedidos de Shopify", hint: "El CSV de pedidos del panel de Shopify." },
    },
    help: {
      amazon_vtr: {
        title: "Dónde encontrar este informe",
        steps: [
          "En Seller Central, abre los informes de IVA y descarga el informe de transacciones de IVA (VAT Transactions Report) en CSV para el periodo que necesites. Los nombres de los menús cambian de vez en cuando: busca el nombre del informe.",
          "Si el archivo supera el límite, descárgalo por trimestres o por meses e importa cada archivo por separado.",
        ],
        rules: [
          "Solo cuentan las ventas a consumidores enviadas a otros países de la UE. Se dejan fuera las ventas a empresas (con número de IVA del comprador), las exportaciones, las importaciones, las ventas en tu propio país, los traspasos de stock entre almacenes y las ventas en las que Amazon es el proveedor presunto.",
          "Los importes deben estar en euros. Las otras monedas se dejan fuera y nada se convierte.",
          "Leemos la fecha, el país, los importes, la moneda, el tipo de operación, quién recauda el IVA y si hay un número de IVA del comprador. Nunca se leen ni se guardan nombres, direcciones, números de pedido ni números de IVA de compradores.",
        ],
      },
      shopify_orders: {
        title: "Dónde encontrar esta exportación",
        steps: [
          "En el panel de Shopify, abre Pedidos, exporta en CSV los pedidos que necesites e importa aquí ese archivo. Elige el rango de fechas de los meses que quieras contar.",
          "Si el archivo supera el límite, expórtalo por trimestres o por meses e importa cada archivo por separado.",
        ],
        rules: [
          "Shopify no dice si el comprador es una empresa, así que cada pedido pagado cuenta como venta a un consumidor. Quita antes del archivo los pedidos a empresas.",
          "Los pedidos cancelados y sin pagar se dejan fuera. El envío cuenta como parte de la venta neta. Las devoluciones se cuentan en el mes del pedido original.",
          "Los importes deben estar en euros. Las otras monedas se dejan fuera y nada se convierte. Los pedidos enviados a tu propio país se dejan fuera.",
          "Leemos las fechas de pedido y de pago, el país, la moneda, el subtotal, el envío, los impuestos y las devoluciones. Nunca se leen ni se guardan nombres, correos, direcciones, teléfonos ni números de pedido.",
        ],
      },
    },
    pricesIncludeVat: { label: "Los precios de mi tienda incluyen IVA", hint: "Restamos el IVA del archivo para obtener las ventas netas. Déjalo sin marcar si tus precios se muestran sin IVA." },
    marketplacesPlanTitle: "La importación de Amazon y Shopify es del plan Control",
    marketplacesPlanText: "Con el plan Gratis puedes escribir las ventas a mano. Pásate a Control para importar archivos de Amazon y Shopify.",
    check: "Revisar el archivo",
    checking: "Revisando…",
    preview: {
      title: "Lo que hemos leído",
      lead: "Todavía no se ha guardado nada. Revisa los totales y guarda la importación si te parecen bien.",
      stats: (read, used, months) => `${read} ${read === 1 ? "fila leída" : "filas leídas"}, ${used} ${used === 1 ? "contada" : "contadas"}, de ${months} ${months === 1 ? "mes" : "meses"}.`,
      byCountry: "Por país de destino",
      byMonth: "Por mes",
      country: "País",
      month: "Mes",
      amount: "Ventas netas",
      total: "Total",
      nothingToSave: "No se añadiría nada al contador: ninguna venta del archivo cuenta para el umbral.",
      leftOut: "Fuera de los totales:",
      replaceNote: "Al guardar se sustituye lo que decían los archivos anteriores de esta fuente sobre los mismos meses.",
      save: "Guardar la importación",
      saving: "Guardando…",
      saveAnyway: "Guardar de todos modos",
      change: "Elegir otro archivo",
    },
    done: (months, rows) => `Se ${rows === 1 ? "ha importado 1 fila" : `han importado ${rows} filas`} de ${months} ${months === 1 ? "mes" : "meses"}.`,
    duplicate: "Este archivo ya se había importado. No ha cambiado nada.",
    skipped: "Se han dejado fuera:",
    skipReason: SKIP_ES,
    warning: {
      refund_month_approximate: "Las devoluciones se cuentan en el mes del pedido.",
      tax_column_missing: "El archivo no tiene columna de IVA.",
      b2b_unknown: "El archivo no tiene columna de tipo de cliente. Comprueba que solo incluye ventas a consumidores.",
      multiple_currencies: "El archivo mezcla monedas.",
      partial_period: "El primer o el último mes no está completo.",
    },
    partialTitle: "Algunos meses parecen incompletos",
    partialText: (p) => `El archivo no cubre todo ${p}. Al importar se sustituye lo que decían los archivos anteriores sobre esos meses, así que las ventas que falten en este archivo dejarían de contar.`,
    partialConfirm: "Importar de todos modos",
    departureTitle: "Mercancía enviada desde otro país de la UE",
    departureText: (n) =>
      `${n === 1 ? "1 fila sale" : `${n} filas salen`} de un país de la UE distinto de aquel en el que estás establecido. Según el art. 73 LIVA, el límite de 10.000 € no se aplica a las ventas a distancia intracomunitarias hechas, aunque sea en parte, desde otro Estado miembro, así que el IVA del país de destino puede deberse desde la primera venta. ${n === 1 ? "Esta fila se cuenta" : "Estas filas se cuentan"} igualmente aquí. Confirma tu caso con un asesor fiscal.`,
    errors: {
      file_too_large: "El archivo es demasiado grande. El límite es de 5 MB.",
      too_many_rows: "El archivo tiene demasiadas filas. El límite es de 50.000. Divídelo por meses.",
      too_many_columns: "El archivo tiene demasiadas columnas.",
      cell_too_long: "Una celda del archivo es demasiado larga.",
      timeout: "Leer el archivo ha tardado demasiado. Prueba con uno más pequeño.",
      aborted: "Se ha cancelado la subida.",
      empty_file: "El archivo está vacío.",
      not_text: "Eso no parece un archivo de texto CSV.",
      unclosed_quotes: "El archivo tiene unas comillas sin cerrar. Revísalo e inténtalo de nuevo.",
      header_missing: "La primera fila debe ser el nombre de las columnas. Usa la plantilla.",
      unknown_format: "El archivo no coincide con la plantilla. Usa los nombres de columna de la plantilla.",
      missing_columns: "Faltan columnas obligatorias en el archivo: mes, pais_destino y base_imponible (o sus equivalentes en inglés de la plantilla).",
      no_usable_rows: "No se ha podido usar ninguna fila del archivo. Revisa los meses, los países y los importes con la plantilla.",
      too_many_periods: "El archivo cubre más de 36 meses. Divídelo.",
      too_many_groups: "El archivo tiene demasiados meses y países distintos. Divídelo.",
      date_format_ambiguous: "No podemos distinguir el día del mes en las fechas. Usa el formato 2026-03-17.",
      bad_input: "No hemos podido leer ese archivo.",
      sign_in: "Tu sesión ha terminado. Vuelve a entrar e inténtalo de nuevo.",
      too_many: "Demasiadas subidas. Espera un minuto e inténtalo de nuevo.",
      forbidden: "No tienes permiso para importar ventas de esta empresa.",
      not_found: "No hemos encontrado esa empresa.",
      bad_type: "Envía el archivo como una subida de formulario.",
      too_large: "El archivo es demasiado grande. El límite es de 5 MB.",
      empty: "Elige primero un archivo.",
      notice_required: "Confirma que has leído el aviso sobre cómo tratamos tu archivo.",
      plan_limit: "La importación de CSV es del plan Control. Cambia de plan para importar archivos.",
      plan_limit_marketplaces: "La importación de Amazon y Shopify es del plan Control. Cambia de plan para importar archivos.",
      import_limit: "Has llegado al límite de importaciones de este mes en tu plan. Se renueva el mes que viene o al cambiar de plan.",
      partial_period: "Algunos meses parecen incompletos. Confirma para importar de todos modos.",
      duplicate: "Este archivo ya se había importado.",
      unavailable: "Ahora mismo no se puede importar. Inténtalo de nuevo en un momento.",
      upload_failed: "La subida no se ha completado. Inténtalo de nuevo.",
      failed: "No hemos podido importar ese archivo. Inténtalo de nuevo.",
    },
    marketplaceErrors: ({ mb, rows }) => ({
      file_too_large: `El archivo es demasiado grande. El límite es de ${mb} MB. Expórtalo por trimestres o por meses.`,
      too_large: `El archivo es demasiado grande. El límite es de ${mb} MB. Expórtalo por trimestres o por meses.`,
      too_many_rows: `El archivo tiene demasiadas filas. El límite es de ${rows.toLocaleString("es-ES")}. Expórtalo por trimestres o por meses.`,
      header_missing: "La primera fila debe ser los nombres de las columnas, tal como los exporta el informe.",
      unknown_format: "Este archivo no parece el informe que has elegido. Revisa la fuente de arriba y descarga el informe otra vez.",
      missing_columns: "Al archivo le faltan columnas que necesitamos (fecha, país, moneda e importes). Descarga el informe completo otra vez, sin quitar columnas.",
      no_usable_rows: "Nada del archivo cuenta como venta a un consumidor de otro país de la UE. Revisa el periodo, la moneda y la fuente que has elegido.",
      too_many_groups: "El archivo tiene demasiados meses y países distintos. Expórtalo por trimestres o por meses.",
    }),
    noFile: "Elige primero un archivo.",
    noNotice: "Confirma que has leído el aviso.",
    seeResult: "Mira el resultado más abajo",
  },
  imports: {
    title: "Importaciones",
    lead: "Cada archivo sustituye a los anteriores en los meses que cubre. Borrar una importación borra también las ventas que trajo.",
    caption: "Archivos importados",
    columns: { periods: "Meses que cubre", source: "Origen", imported: "Importado", rows: "Filas usadas", status: "Estado", actions: "Acciones" },
    source: "Origen",
    sources: { csv_generic: "Archivo CSV", amazon_vtr: "Informe de Amazon", shopify_orders: "Exportación de Shopify" },
    status: { completed: "Vigente", superseded: "Sustituido por uno más reciente" },
    rows: (u, r) => `${u} de ${r}`,
    remove: (label) => `Borrar la importación ${label}`,
    removeButton: "Borrar",
    removeAsk: "¿Borrar esta importación y sus ventas?",
    removeNote: "Los meses que cubría quedarán sin datos de archivo hasta que importes de nuevo. Un archivo que esta importación sustituyó no vuelve a contar: si lo subes otra vez, saldrá como duplicado salvo que antes borres su entrada «Sustituido por uno más reciente». Tu cupo mensual de importaciones no se devuelve.",
    emptyTitle: "Todavía no has importado ningún archivo",
    emptyText: "Cuando importes un archivo aparecerá aquí, con los meses que cubre.",
    more: (n) => `+${n} más`,
  },
};

const COPY: Record<PlatformLang, SalesCopy> = { en, es };
export const salesCopy = (lang: PlatformLang): SalesCopy => COPY[lang] ?? COPY.en;
