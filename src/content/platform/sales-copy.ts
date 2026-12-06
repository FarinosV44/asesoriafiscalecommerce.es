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
    noticeCheck: string;
    submit: string;
    uploading: string;
    planTitle: string;
    planText: string;
    planCta: string;
    done: (months: number, rowsUsed: number) => string;
    duplicate: string;
    skipped: string;
    skipReason: Record<SkipReason, string>;
    warning: Record<ImportWarning, string>;
    partialTitle: string;
    partialText: (periods: string) => string;
    partialConfirm: string;
    errors: Record<UiImportCode, string>;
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
    title: "Import a CSV file",
    lead: "Upload a file with your sales by month and destination country. A new file replaces what earlier files said about the same months.",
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
    noticeCheck: "I have read this notice, and the file only contains sales data I am allowed to share with ECC.",
    submit: "Import file",
    uploading: "Importing…",
    planTitle: "CSV import is part of the Control plan",
    planText: "On the Free plan you can enter sales by hand. Upgrade to Control to import files.",
    planCta: "See plans",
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
      import_limit: "You have reached this month's import limit for your plan. It renews next month or when you change plan.",
      partial_period: "Some months look incomplete. Confirm to import anyway.",
      duplicate: "This file was already imported.",
      unavailable: "Importing is not available right now. Try again in a moment.",
      upload_failed: "The upload did not finish. Try again.",
      failed: "We could not import that file. Try again.",
    },
    noFile: "Choose a file first.",
    noNotice: "Confirm that you have read the notice.",
    seeResult: "See the result below",
  },
  imports: {
    title: "Imports",
    lead: "Each file replaces the earlier ones for the months it covers. Deleting an import also deletes the sales it brought in.",
    caption: "Imported files",
    columns: { periods: "Months covered", source: "Source", imported: "Imported", rows: "Rows used", status: "Status", actions: "Actions" },
    source: "CSV file",
    status: { completed: "Active", superseded: "Replaced by a newer file" },
    rows: (u, r) => `${u} of ${r}`,
    remove: (label) => `Delete import ${label}`,
    removeButton: "Delete",
    removeAsk: "Delete this import and its sales?",
    removeNote: "Months it covered will have no file data until you import again. A file it replaced does not count again: if you upload that file again it will come back as a duplicate, unless you first delete its “Replaced by a newer file” entry. Your monthly import allowance is not given back.",
    emptyTitle: "No files imported yet",
    emptyText: "When you import a CSV file it will be listed here, by the months it covers.",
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
    title: "Importar un archivo CSV",
    lead: "Sube un archivo con tus ventas por mes y país de destino. Un archivo nuevo sustituye lo que decían los anteriores sobre los mismos meses.",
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
    noticeCheck: "He leído este aviso y el archivo solo contiene datos de ventas que puedo compartir con ECC.",
    submit: "Importar archivo",
    uploading: "Importando…",
    planTitle: "La importación de CSV es del plan Control",
    planText: "Con el plan Gratis puedes escribir las ventas a mano. Pásate a Control para importar archivos.",
    planCta: "Ver planes",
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
      import_limit: "Has llegado al límite de importaciones de este mes en tu plan. Se renueva el mes que viene o al cambiar de plan.",
      partial_period: "Algunos meses parecen incompletos. Confirma para importar de todos modos.",
      duplicate: "Este archivo ya se había importado.",
      unavailable: "Ahora mismo no se puede importar. Inténtalo de nuevo en un momento.",
      upload_failed: "La subida no se ha completado. Inténtalo de nuevo.",
      failed: "No hemos podido importar ese archivo. Inténtalo de nuevo.",
    },
    noFile: "Elige primero un archivo.",
    noNotice: "Confirma que has leído el aviso.",
    seeResult: "Mira el resultado más abajo",
  },
  imports: {
    title: "Importaciones",
    lead: "Cada archivo sustituye a los anteriores en los meses que cubre. Borrar una importación borra también las ventas que trajo.",
    caption: "Archivos importados",
    columns: { periods: "Meses que cubre", source: "Origen", imported: "Importado", rows: "Filas usadas", status: "Estado", actions: "Acciones" },
    source: "Archivo CSV",
    status: { completed: "Vigente", superseded: "Sustituido por uno más reciente" },
    rows: (u, r) => `${u} de ${r}`,
    remove: (label) => `Borrar la importación ${label}`,
    removeButton: "Borrar",
    removeAsk: "¿Borrar esta importación y sus ventas?",
    removeNote: "Los meses que cubría quedarán sin datos de archivo hasta que importes de nuevo. Un archivo que esta importación sustituyó no vuelve a contar: si lo subes otra vez, saldrá como duplicado salvo que antes borres su entrada «Sustituido por uno más reciente». Tu cupo mensual de importaciones no se devuelve.",
    emptyTitle: "Todavía no has importado ningún archivo",
    emptyText: "Cuando importes un CSV aparecerá aquí, con los meses que cubre.",
    more: (n) => `+${n} más`,
  },
};

const COPY: Record<PlatformLang, SalesCopy> = { en, es };
export const salesCopy = (lang: PlatformLang): SalesCopy => COPY[lang] ?? COPY.en;
