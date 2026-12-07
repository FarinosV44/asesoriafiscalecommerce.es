import type { PlatformLang } from "@/lib/platform-lang";
import { VAT_ESTIMATE_REVIEW_STATUS, VAT_ESTIMATE_TEXT_EN, type CaveatCode, type HintCode, type Regime } from "@/rules/vat-estimate";

/**
 * Textos de `/app/iva/` (unidad VATEST-UI): inglés natural primero (D-066) y español de España. Solo datos y funciones puras, sin imports
 * de servidor.
 *
 * Reglas de redacción (docs/APP-DESIGN.md §4.7, §4.8 y §6): es siempre una estimación orientativa con los datos introducidos, no una
 * declaración; nunca se dice que la empresa cumpla, que algo esté en regla ni que ECC lo haya revisado; no hay importes escritos a mano
 * (las cifras salen del cálculo, y el único importe que aparece en un texto es el umbral legal de 10.000 €, que el módulo ya cita). Los
 * avisos del módulo (`CaveatCode`, `HintCode`) llevan su texto inglés en `VAT_ESTIMATE_TEXT_EN` (una sola fuente) y aquí el español.
 */
/** El texto de «contrástalo con un asesor» solo habla de revisión pendiente mientras el módulo la tenga pendiente. */
const REVIEW_PENDING = VAT_ESTIMATE_REVIEW_STATUS === "pending";

const MONTHS: Record<PlatformLang, readonly string[]> = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
};

const ES_NOTES: Record<CaveatCode | HintCode, string> = {
  estimate_not_a_filing: "Es una estimación con las cifras que has introducido. No es una declaración de IVA, una presentación ni asesoramiento fiscal.",
  rates_pending_review:
    "Los tipos generales de IVA no han sido revisados por un asesor fiscal. Compruébalos en la base TEDB de la Comisión Europea antes de apoyarte en ellos.",
  standard_rate_only: "Solo se aplica el tipo general. Los tipos reducidos dependen del producto y solo se usan cuando se conocen la categoría de bienes y su tipo.",
  reduced_rate_unknown: "Se indicó una categoría de bienes sin un tipo reducido verificado para ese país, así que se aplicó el tipo general.",
  crossing_month_not_split:
    "El mes en que se supera el umbral de 10.000 € tributa entero en destino: el dato mensual no permite saber qué venta lo supera.",
  previous_year_missing: "No hay datos del año anterior: se supone que entonces no se superó el umbral.",
  oss_registration_date_unknown: "Con un registro en el OSS, se aplica el IVA de destino desde el primer mes porque no se conoce la fecha de alta.",
  excluded_b2b: "Las ventas transfronterizas a empresas (B2B) quedan fuera: normalmente se facturan aparte con inversión del sujeto pasivo.",
  excluded_deemed_supplier:
    "Las ventas en las que el mercado es el proveedor presunto quedan fuera: el mercado declara su IVA. Tu propia entrega de los bienes al mercado puede tener que declararse.",
  excluded_non_eur: "Las filas en una moneda distinta del euro quedan fuera porque no hay conversión.",
  excluded_outside_eu: "Las ventas con destino fuera de la UE quedan fuera (exportaciones).",
  excluded_imports: "Las importaciones (por ejemplo, envíos del IOSS de hasta 150 €) no están cubiertas por esta estimación.",
  excluded_stock_transfers: "Los traslados de stock entre tus propios almacenes no son ventas y quedan fuera.",
  excluded_services:
    "Los servicios que no son electrónicos, de telecomunicaciones o de radiodifusión no se estiman: su IVA depende del tipo de servicio y del cliente.",
  invalid_rows_ignored: "Se ignoraron algunas filas porque su país, periodo o importe no es válido.",
  future_rows_ignored: "Se ignoraron las filas con fecha posterior a hoy.",
  marketplace_deemed_supplier_unknown:
    "Algunas filas de mercados no dicen quién cobra el IVA. Comprueba que ninguna sea una importación de hasta 150 €, donde el mercado es el proveedor presunto (art. 14a de la Directiva 2006/112/CE).",
  non_eu_marketplace_deemed_supplier_likely:
    "Para vendedores establecidos fuera de la UE, el mercado que facilita la venta de bienes en la UE a consumidores es el proveedor presunto (art. 14a(2) de la Directiva 2006/112/CE): declara ese IVA, no tú. Las filas de mercados sin cobrador del IVA indicado quedan fuera por ese motivo; comprueba cuáles de tus ventas declara.",
  stock_in_other_state_threshold_nuance:
    "Según el art. 73 de la LIVA, el límite de 10.000 € no rige para las ventas a distancia intracomunitarias hechas, aunque sea en parte, desde un Estado miembro distinto de aquel en el que estás establecido. Con stock en otro Estado miembro, el IVA de destino puede aplicarse desde la primera venta. A confirmar con un asesor fiscal.",
  threshold_not_applicable_foreign_dispatch:
    "Algunas ventas a distancia salieron de un Estado miembro distinto del tuyo, así que, según el art. 73 de la LIVA, el límite de 10.000 € no rige ese año y el IVA de destino se aplica desde enero.",
  tbe_services_not_estimated: "Los servicios electrónicos, de telecomunicaciones y de radiodifusión a consumidores de otros países de la UE no se estiman aquí.",
  b2b_local_reverse_charge_possible:
    "Algunas ventas B2B desde stock en otro Estado miembro se tratan como ventas locales con IVA local. En algunos países (por ejemplo España, Francia, Italia y los Países Bajos) puede proceder, en cambio, la inversión del sujeto pasivo para un vendedor extranjero, y Alemania difiere. Confírmalo con un asesor fiscal.",
  tbe_services_counted_not_estimated:
    "Los servicios electrónicos, de telecomunicaciones y de radiodifusión a consumidores de otros países de la UE cuentan para el umbral de 10.000 € junto con los bienes (art. 59 quater de la Directiva 2006/112/CE), pero su IVA no se estima aquí.",
  threshold_may_be_understated: "Algunas filas quedaron fuera (por ejemplo, en otras monedas), así que el umbral de 10.000 € puede estar infravalorado.",
  invalid_stock_countries_ignored: "Se ignoraron algunos países de stock porque no son códigos válidos de países de la UE (ISO en mayúsculas, por ejemplo PL).",
  reported_vat_differs_from_regime:
    "El IVA que informa la fuente difiere del tipo del régimen aplicado aquí (por ejemplo, se cobró con el tipo de tu propio país cuando corresponde el IVA de destino). Revisa esas líneas antes de apoyarte en ellas.",
  spain_special_territories:
    "Las ventas a Canarias, Ceuta y Melilla están fuera del territorio del IVA de la UE y deben sacarse de «ES» (por código postal) antes de importar; si no, se tratan como ventas a España.",
  northern_ireland_establishment_unverified: "El establecimiento en Irlanda del Norte no está cubierto por esta estimación: confirma el tratamiento con un asesor fiscal.",
  vat_reported_used: "Cuando la fuente informa el IVA, se usa ese importe en lugar de recalcularlo.",
  rate_unavailable: "Nuestra lista no tiene tipo de IVA para algunos destinos (por ejemplo, Irlanda del Norte): no se calcula el IVA de esas ventas.",
  customer_unknown_assumed_b2c: "Algunas filas dicen que el tipo de cliente es desconocido. Se tratan como consumidores (B2C), que es lo prudente.",
  below_threshold_origin_vat:
    "Por debajo del umbral de 10.000 €, las ventas a distancia a consumidores de otros países de la UE tributan con el IVA de tu propio país. Sigue vigilando el umbral.",
  oss_union_or_local_registration:
    "Se aplica el IVA de destino (umbral superado o sin aplicar). Regístrate en el OSS de la Unión o en el IVA de cada país de destino.",
  oss_union_registered: "Estás registrado en el OSS de la Unión: el IVA de destino de las ventas a distancia a consumidores de la UE se declara ahí.",
  local_registration_stock: "Tener stock en otro país de la UE exige un registro de IVA allí, sea cual sea el umbral.",
  non_eu_union_oss_or_local_registration:
    "Para vendedores establecidos fuera de la UE no hay umbral: el IVA se debe en el país de destino desde la primera venta. Las ventas a distancia intracomunitarias a consumidores pueden declararse en el OSS de la Unión (art. 369b de la Directiva 2006/112/CE); las ventas desde stock en un país de la UE necesitan un registro de IVA local allí (puede exigirse un representante fiscal), y el IOSS solo cubre importaciones de envíos de hasta 150 €.",
};

const EN = {
  meta: { title: "VAT estimate by country" },
  page: {
    title: "VAT estimate by country",
    lead: "The VAT your sales to other EU countries would carry, country by country and quarter by quarter, worked out from the sales you have entered. An indicative estimate, not a tax return.",
    sales: "Go to your sales",
  },
  upsell: {
    title: "VAT estimate by country",
    text: "Control adds, for each country whose VAT applies and each quarter, the taxable base, the rate applied and the VAT it would carry, plus where you stand against the EUR 10,000 threshold.",
    limit: "The VAT estimate by country is part of the Control plan.",
    plans: "See plans",
    registrations: "Go to countries and registrations",
    note: "Countries and registrations, the calendar and the threshold counter are included in every plan.",
  },
  empty: {
    heading: "Your sales",
    title: "No sales to estimate yet",
    text: "Once you have entered your monthly sales to consumers in other EU countries, the VAT estimate by country and quarter appears here.",
    cta: "Go to your sales",
  },
  filters: {
    legend: "What to show",
    year: "Year",
    oss: "OSS registration",
    ossOptions: { auto: "As in your registrations", yes: "Assume registered", no: "Assume not registered" },
    ossAuto: (registered: boolean): string => (registered ? "You have a granted Union OSS registration, so destination VAT is applied from January." : "You have no granted Union OSS registration in your registrations."),
    ossForced: { yes: "Destination VAT is applied from January, as if you were registered for the Union OSS.", no: "Destination VAT applies only from the month the threshold is crossed (or from January if it applies for another reason)." },
    hint: "These choices only change this calculation. They are not saved.",
    apply: "Update",
    placeholder: "Choose an option",
    search: "Search…",
    noResults: "No results",
  },
  data: {
    annual: (n: number) => `${n} annual ${n === 1 ? "total is" : "totals are"} not included: a yearly figure has no month or quarter, so it cannot be estimated here. Enter the monthly breakdown to include it.`,
    unreadable: (n: number) => `${n} ${n === 1 ? "sales row" : "sales rows"} could not be read and ${n === 1 ? "was" : "were"} ignored.`,
    overlap: "Some months have amounts entered by hand and from a file for the same country. Both are added, so check you are not counting a sale twice.",
    profile: "Complete your company profile so we can take your stock in other EU countries into account.",
    profileCta: "Complete the profile",
    stock: (names: string) => `Stock in other EU countries, from your profile: ${names}. Sales to those countries are treated as local sales.`,
    stockOtherEu: "Your profile lists stock in \u201cother EU countries\u201d without naming them, so sales to those countries cannot be treated as local sales here.",
    departureImported: (n: number) => `${n} imported ${n === 1 ? "row ships" : "rows ship"} from an EU country other than the one you are established in.`,
    noYear: (year: number) => `No sales to estimate in ${year}.`,
  },
  stats: {
    label: "Summary",
    base: "Taxable base",
    baseHint: (year: number) => `Sales in ${year} without VAT`,
    vat: "Estimated VAT",
    vatHint: "Base times the rate, country by country",
    vatPartial: "Not every country has a rate in our list",
    countries: "Countries whose VAT applies",
    countriesHint: "Your own country counts when its VAT applies",
  },
  byCountry: {
    title: "By VAT country",
    lead: "The VAT each country would carry on your sales of the year, with the regime that applies. A country is listed when its VAT applies: the destination country or, for distance sales below the threshold, your own.",
    caption: "VAT estimate by country",
    country: "Country",
    regime: "Regime",
    base: "Taxable base",
    vat: "Estimated VAT",
    total: "Total",
    notCalculated: "Not calculated",
    partial: "Partial",
  },
  byQuarter: {
    title: "By quarter",
    ossRows: "Only Destination rows can go in the Union OSS return.",
    lead: "The same figures by calendar quarter. Each row is one country and one regime. Only Destination rows can go in the Union OSS return.",
    caption: "VAT estimate by quarter and country",
    quarter: "Quarter",
    country: "Country",
    regime: "Regime",
    rate: "Rate",
    base: "Taxable base",
    vat: "Estimated VAT",
    total: "Quarter total",
  },
  regime: {
    domestic: { label: "Your country", help: "Sales to your own country carry your country's VAT." },
    local_stock: { label: "Local stock", help: "Sales from stock held in the destination country carry local VAT from the first euro." },
    origin: { label: "Origin", help: "Distance sales below the EUR 10,000 threshold carry the VAT of your own country." },
    destination: { label: "Destination", help: "Once the threshold is exceeded, or with an OSS registration, the VAT of the destination country applies." },
  } satisfies Record<Regime, { label: string; help: string }>,
  regimeLegend: "Regimes",
  threshold: {
    title: "EUR 10,000 threshold",
    lead: (year: number) => `Distance sales to consumers in other EU countries in ${year}, against the single EU-wide threshold.`,
    thresholdOf: (a: string, t: string) => `${a} of ${t}`,
    meterLabel: "Share of the EUR 10,000 threshold reached",
    percent: (n: number) => `${n}% of the threshold`,
    facts: {
      sales: "Distance sales to other EU countries",
      crossed: "Threshold exceeded",
      crossedYes: (month: string) => `Yes, in ${month}`,
      crossedNo: "No",
      destinationFrom: "Destination VAT from",
      destinationNone: "Not yet",
      previous: "Previous year exceeded",
      previousYes: "Yes",
      previousNo: "No",
      previousUnknown: "No data (assumed no)",
    },
    foreignDispatch: VAT_ESTIMATE_TEXT_EN.threshold_not_applicable_foreign_dispatch,
    nonEu: "The EUR 10,000 threshold only applies to businesses established in an EU Member State, so there is no threshold for your company.",
    stockDifference: (names: string) =>
      `You hold stock in ${names}. This estimate treats sales to those countries as local sales and leaves them out of the threshold figure, so it can be lower than the counter on the Sales screen, which adds all your sales to other EU countries.`,
    sources: "Sources",
    hintsTitle: "What this means for registration",
    hintCountries: (names: string) => `Countries: ${names}.`,
    months: MONTHS.en,
  },
  excluded: {
    title: "What the estimate leaves out",
    lead: "Sales that are not in the figures above, over all years, and the reasons.",
    rows: (n: number) => `${n} ${n === 1 ? "row" : "rows"}`,
    buckets: {
      b2b: "Sales to businesses in other EU countries",
      outsideEu: "Sales outside the EU",
      imports: "Imports",
      stockTransfers: "Stock transfers between your warehouses",
      services: "Services other than electronic, telecommunications and broadcasting",
      tbeServices: "Electronic, telecommunications and broadcasting services (VAT not estimated)",
      likelyDeemedSupplier: "Marketplace sales, probable deemed supplier",
      deemedSupplier: "Marketplace sales, deemed supplier",
      nonEur: "Rows in another currency",
      invalid: "Rows that are not valid",
      future: "Rows dated after today",
    },
  },
  caveats: {
    title: "Read before relying on these figures",
    lead: "Limits of this estimate and what it assumes.",
  },
  help: {
    title: "What this page is and is not",
    estimate: { title: "An estimate", text: "It applies the standard VAT rate of each country to the sales you entered. It does not take your purchases, returns beyond those entered, reduced rates or special schemes into account." },
    notFiling: { title: "Not a filing", text: "This page does not file a return or a payment with any tax authority and does not say what you must pay. The figures are not an accounting record." },
    adviser: {
      title: "Check it with an adviser",
      text: `${REVIEW_PENDING ? "The rules behind it are pending review by a tax adviser. " : ""}If you want someone to look at your case, tell us and we will tell you whether and how we can help.`,
    },
    cta: "Ask about your case",
  },
  note: {
    version: (v: string, rates: string) => `VAT estimate rules version ${v}; VAT rates checked on ${rates}.`,
  },
  notes: VAT_ESTIMATE_TEXT_EN,
};

type Copy = typeof EN;

const ES: Copy = {
  meta: { title: "Estimación de IVA por país" },
  page: {
    title: "Estimación de IVA por país",
    lead: "El IVA que llevarían tus ventas a otros países de la UE, país por país y trimestre a trimestre, calculado con las ventas que has introducido. Una estimación orientativa, no es una declaración.",
    sales: "Ir a tus ventas",
  },
  upsell: {
    title: "Estimación de IVA por país",
    text: "Control añade, para cada país cuyo IVA se aplica y cada trimestre, la base imponible, el tipo aplicado y el IVA que llevaría, además de cómo estás frente al umbral de 10.000 €.",
    limit: "La estimación de IVA por país está incluida en el plan Control.",
    plans: "Ver planes",
    registrations: "Ir a países y registros",
    note: "Países y registros, el calendario y el contador del umbral están incluidos en todos los planes.",
  },
  empty: {
    heading: "Tus ventas",
    title: "Aún no hay ventas que estimar",
    text: "Cuando hayas introducido tus ventas mensuales a consumidores de otros países de la UE, aquí aparecerá la estimación de IVA por país y trimestre.",
    cta: "Ir a tus ventas",
  },
  filters: {
    legend: "Qué mostrar",
    year: "Año",
    oss: "Registro en el OSS",
    ossOptions: { auto: "Según tus registros", yes: "Suponer registrado", no: "Suponer no registrado" },
    ossAuto: (registered: boolean): string => (registered ? "Tienes un registro concedido en el OSS de la Unión, así que se aplica el IVA de destino desde enero." : "No tienes un registro concedido en el OSS de la Unión entre tus registros."),
    ossForced: { yes: "Se aplica el IVA de destino desde enero, como si estuvieras registrado en el OSS de la Unión.", no: "El IVA de destino solo se aplica desde el mes en que se supera el umbral (o desde enero si rige por otro motivo)." },
    hint: "Estas opciones solo cambian este cálculo. No se guardan.",
    apply: "Actualizar",
    placeholder: "Elige una opción",
    search: "Buscar…",
    noResults: "Sin resultados",
  },
  data: {
    annual: (n: number) => `${n === 1 ? "Un total anual no está incluido" : `${n} totales anuales no están incluidos`}: una cifra anual no tiene mes ni trimestre y no se puede estimar aquí. Introduce el desglose mensual para incluirla.`,
    unreadable: (n: number) => `${n === 1 ? "Una fila de ventas no se pudo leer y se ignoró" : `${n} filas de ventas no se pudieron leer y se ignoraron`}.`,
    overlap: "Hay meses con importes introducidos a mano y desde un archivo para el mismo país. Se suman los dos, así que comprueba que no cuentas una venta dos veces.",
    profile: "Completa el perfil de la empresa para que podamos tener en cuenta tu stock en otros países de la UE.",
    profileCta: "Completar el perfil",
    stock: (names: string) => `Stock en otros países de la UE, según tu perfil: ${names}. Las ventas a esos países se tratan como ventas locales.`,
    stockOtherEu: "Tu perfil indica stock en \u00abotros países de la UE\u00bb sin decir cuáles, así que aquí no se pueden tratar como ventas locales las ventas a esos países.",
    departureImported: (n: number) => `${n === 1 ? "1 fila importada sale" : `${n} filas importadas salen`} de un país de la UE distinto de aquel en el que estás establecido.`,
    noYear: (year: number) => `No hay ventas que estimar en ${year}.`,
  },
  stats: {
    label: "Resumen",
    base: "Base imponible",
    baseHint: (year: number) => `Ventas de ${year} sin IVA`,
    vat: "IVA estimado",
    vatHint: "Base por el tipo, país a país",
    vatPartial: "No todos los países tienen tipo en nuestra lista",
    countries: "Países cuyo IVA se aplica",
    countriesHint: "Tu país cuenta si se aplica su IVA",
  },
  byCountry: {
    title: "Por país del IVA",
    lead: "El IVA que llevaría cada país sobre tus ventas del año, con el régimen que se aplica. Sale cada país cuyo IVA se aplica: el de destino o, en las ventas a distancia por debajo del umbral, el tuyo.",
    caption: "Estimación de IVA por país",
    country: "País",
    regime: "Régimen",
    base: "Base imponible",
    vat: "IVA estimado",
    total: "Total",
    notCalculated: "No calculado",
    partial: "Parcial",
  },
  byQuarter: {
    title: "Por trimestre",
    ossRows: "Solo las filas de Destino pueden ir en la declaración del OSS de la Unión.",
    lead: "Las mismas cifras por trimestre natural. Cada fila es un país y un régimen. Solo las filas de Destino pueden ir en la declaración del OSS de la Unión.",
    caption: "Estimación de IVA por trimestre y país",
    quarter: "Trimestre",
    country: "País",
    regime: "Régimen",
    rate: "Tipo",
    base: "Base imponible",
    vat: "IVA estimado",
    total: "Total del trimestre",
  },
  regime: {
    domestic: { label: "Tu país", help: "Las ventas a tu propio país llevan el IVA de tu país." },
    local_stock: { label: "Stock local", help: "Las ventas desde stock en el país de destino llevan el IVA local desde el primer euro." },
    origin: { label: "Origen", help: "Las ventas a distancia por debajo del umbral de 10.000 € llevan el IVA de tu propio país." },
    destination: { label: "Destino", help: "Superado el umbral, o con un registro en el OSS, se aplica el IVA del país de destino." },
  },
  regimeLegend: "Regímenes",
  threshold: {
    title: "Umbral de 10.000 €",
    lead: (year: number) => `Ventas a distancia a consumidores de otros países de la UE en ${year}, frente al umbral único para toda la UE.`,
    thresholdOf: (a: string, t: string) => `${a} de ${t}`,
    meterLabel: "Parte del umbral de 10.000 € alcanzada",
    percent: (n: number) => `${n} % del umbral`,
    facts: {
      sales: "Ventas a distancia a otros países de la UE",
      crossed: "Umbral superado",
      crossedYes: (month: string) => `Sí, en ${month}`,
      crossedNo: "No",
      destinationFrom: "IVA de destino desde",
      destinationNone: "Todavía no",
      previous: "Superado el año anterior",
      previousYes: "Sí",
      previousNo: "No",
      previousUnknown: "Sin datos (se supone que no)",
    },
    foreignDispatch: ES_NOTES.threshold_not_applicable_foreign_dispatch,
    nonEu: "El umbral de 10.000 € solo se aplica a empresas establecidas en un Estado miembro de la UE, así que tu empresa no tiene umbral.",
    stockDifference: (names: string) =>
      `Tienes stock en ${names}. Esta estimación trata las ventas a esos países como ventas locales y no las suma a la cifra del umbral, así que puede ser menor que la del contador de Ventas, que suma todas tus ventas a otros países de la UE.`,
    sources: "Fuentes",
    hintsTitle: "Qué significa para el registro",
    hintCountries: (names: string) => `Países: ${names}.`,
    months: MONTHS.es,
  },
  excluded: {
    title: "Lo que la estimación deja fuera",
    lead: "Las ventas que no están en las cifras de arriba, de todos los años, y el motivo.",
    rows: (n: number) => `${n} ${n === 1 ? "fila" : "filas"}`,
    buckets: {
      b2b: "Ventas a empresas de otros países de la UE",
      outsideEu: "Ventas fuera de la UE",
      imports: "Importaciones",
      stockTransfers: "Traslados de stock entre tus almacenes",
      services: "Servicios que no son electrónicos, de telecomunicaciones ni de radiodifusión",
      tbeServices: "Servicios electrónicos, de telecomunicaciones y de radiodifusión (IVA sin estimar)",
      likelyDeemedSupplier: "Ventas en mercados, probable proveedor presunto",
      deemedSupplier: "Ventas en mercados, proveedor presunto",
      nonEur: "Filas en otra moneda",
      invalid: "Filas no válidas",
      future: "Filas con fecha posterior a hoy",
    },
  },
  caveats: {
    title: "Léelo antes de fiarte de estas cifras",
    lead: "Límites de esta estimación y lo que da por supuesto.",
  },
  help: {
    title: "Qué es esta pantalla y qué no",
    estimate: { title: "Una estimación", text: "Aplica el tipo general de IVA de cada país a las ventas que has introducido. No tiene en cuenta tus compras, las devoluciones que no hayas introducido, los tipos reducidos ni los regímenes especiales." },
    notFiling: { title: "No es una declaración", text: "Esta pantalla no presenta ninguna declaración ni pago ante ninguna Administración tributaria y no dice lo que tienes que pagar. Las cifras no son un registro contable." },
    adviser: {
      title: "Contrástala con un asesor",
      text: `${REVIEW_PENDING ? "Las reglas en que se apoya están pendientes de revisión por un asesor fiscal. " : ""}Si quieres que alguien mire tu caso, cuéntanoslo y te diremos si podemos ayudarte y cómo.`,
    },
    cta: "Consultar tu caso",
  },
  note: {
    version: (v: string, rates: string) => `Versión de las reglas de estimación de IVA ${v}; tipos de IVA comprobados el ${rates}.`,
  },
  notes: ES_NOTES,
};

const CATALOGUE: Record<PlatformLang, Copy> = { en: EN, es: ES };
export const vatCopy = (lang: PlatformLang): Copy => CATALOGUE[lang];
