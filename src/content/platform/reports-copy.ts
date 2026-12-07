import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de `/app/informes/` y de la ficha imprimible (unidad REPORTS): inglés natural primero (D-066) y español de España. Solo datos y
 * funciones puras, sin imports de servidor (los usa también el generador de informes y las pruebas).
 *
 * Reglas de redacción (docs/APP-DESIGN.md §4.7 y §6): los informes resumen lo que la empresa ha introducido y son estimaciones según esos
 * datos; nunca se dice que la empresa cumpla, que algo esté en regla ni que ECC lo haya revisado, y ninguna cifra se presenta como una
 * declaración ni como asesoramiento. No hay importes escritos a mano: las cifras salen de los módulos de cálculo.
 */
export const REPORT_IDS = ["countries", "registrations", "deadlines", "threshold", "vat", "epr", "gpsr"] as const;
export type ReportId = (typeof REPORT_IDS)[number];

const EN = {
  meta: { title: "Reports", sheetTitle: "Printable summary" },
  page: {
    title: "Reports",
    lead: "Your compliance data in one place: countries and registrations, deadlines, sales and VAT estimate, EPR quantities and the GPSR checklist. Print a summary or download each report as a spreadsheet file.",
    sheet: "Open the printable summary",
    listLabel: "Available reports",
  },
  filters: {
    legend: "Year for sales and VAT",
    year: "Year",
    apply: "Update",
    placeholder: "Choose a year",
    search: "Search…",
    noResults: "No results",
    hint: "The year applies to the VAT estimate. The other reports show your data as it is today.",
  },
  list: {
    rows: (n: number) => `${n} ${n === 1 ? "row" : "rows"}`,
    download: "Download CSV",
    downloadLabel: (title: string) => `Download CSV: ${title}`,
    empty: "Nothing to report yet",
    format: "CSV file for Excel and other spreadsheets",
  },
  omitted: "Some reports are not part of your plan and are left out.",
  upsell: {
    title: "Exportable reports",
    text: "Control adds a printable summary of your compliance data and a spreadsheet file for each report: countries and registrations, deadlines, the sales threshold, the VAT estimate by country and quarter, EPR quantities and the GPSR checklist.",
    limit: "Exportable reports are part of the Control plan.",
    plans: "See plans",
    registrations: "Go to countries and registrations",
    note: "Countries and registrations, the calendar and the threshold counter are included in every plan.",
  },
  sheet: {
    title: "Compliance summary",
    lead: (company: string, date: string) => `${company} · prepared on ${date}`,
    print: "Print or save as PDF",
    back: "Back to reports",
    tip: "In the print window, choose “Save as PDF” to keep a copy.",
    sections: "Sections",
    empty: "Nothing to report yet.",
    footer: (company: string, date: string) => `${company} · ${date}`,
    country: "Establishment",
  },
  footer: {
    generated: (title: string, company: string, date: string) => `${title} · ${company} · generated on ${date}`,
    pending: "Figures come from the data entered in the platform; nothing was checked with any tax authority.",
  },
  labels: {
    yes: "Yes",
    no: "No",
    open: "Open",
    due_soon: "Due soon",
    overdue: "Past due, not confirmed",
    na: "Not applicable",
    custom: "Your own",
    version: (v: string) => `Rules version ${v}`,
  },
  reports: {
    countries: {
      title: "Compliance by country",
      description: "The status of each country we follow for you, with how many requirements are covered and what is still open.",
      columns: ["Country", "Status", "Requirements covered", "Requirements open", "What to look at"],
    },
    registrations: {
      title: "Registrations",
      description: "Every registration you have entered: VAT, OSS, IOSS, EORI, producer registrations and responsible persons.",
      columns: ["Country", "Registration", "Number", "Status", "Requested on", "Granted on", "Valid until", "Handled by", "Representative"],
    },
    deadlines: {
      title: "Deadlines",
      description: "Open deadlines for the next twelve months and any past due that are not confirmed, including your own.",
      columns: ["Date", "Country", "Form", "Period", "Deadline", "Status", "Days left"],
    },
    threshold: {
      title: "Sales and the EUR 10,000 threshold",
      description: "Net sales to consumers in other EU countries and where you stand against the distance-sales threshold.",
      columns: ["Destination country", "Net sales (EUR)"],
      year: (y: number) => `Net sales counted for ${y}`,
      state: "State",
      percent: (p: number) => `${p}% of the threshold reached`,
      total: "Total counted",
      previous: (y: number, amount: string) => `Counted for ${y}: ${amount}`,
    },
    vat: {
      title: "VAT estimate by country and quarter",
      description: "The VAT your sales to other EU countries would carry, quarter by quarter, for the year you choose. An estimate, not a tax return.",
      columns: ["Quarter", "Country", "Regime", "Rate", "Taxable base (EUR)", "Estimated VAT (EUR)", "VAT calculated"],
      total: "Total",
      year: (y: number) => `Year ${y}`,
      partial: "Partly",
      oss: (applied: boolean): string => (applied ? "Calculated as registered for the Union OSS." : "Calculated as not registered for the Union OSS."),
      regime: { domestic: "Domestic", local_stock: "Local (stock in the country)", origin: "Origin country VAT", destination: "Destination country VAT" },
      version: (v: string, rates: string) => `VAT estimate rules version ${v}; VAT rates checked on ${rates}.`,
    },
    epr: {
      title: "EPR quantities",
      description: "The producer registration state and the quantities you have entered for each country and stream.",
      columns: ["Country", "Stream", "Registration", "Reporting", "Year", "Quantity", "Unit", "Periods without quantities"],
      periodicity: { annual: "Annual", quarterly: "Quarterly", monthly: "Monthly" },
      units: { kg: "kg", units: "units" },
    },
    gpsr: {
      title: "GPSR product checklist",
      description: "For each product, how many of the GPSR points are in place, missing or unanswered, from the data you entered.",
      columns: ["Product", "SKU", "Type", "In place", "Missing", "Not answered", "Not applicable"],
      categories: { general: "Physical products in general", electronics: "Electrical or electronic equipment", batteries: "Batteries (including built-in ones)", textiles: "Clothing, footwear or home textiles", toys: "Toys or children's products", cosmetics: "Cosmetics or personal care", food: "Food or supplements" } as Record<string, string>,
    },
  },
};

type Copy = typeof EN;

const ES: Copy = {
  meta: { title: "Informes", sheetTitle: "Ficha imprimible" },
  page: {
    title: "Informes",
    lead: "Tus datos de cumplimiento en un solo sitio: países y registros, plazos, ventas y estimación de IVA, cantidades de EPR y la lista GPSR. Imprime una ficha o descarga cada informe como archivo de hoja de cálculo.",
    sheet: "Abrir la ficha imprimible",
    listLabel: "Informes disponibles",
  },
  filters: {
    legend: "Año de ventas e IVA",
    year: "Año",
    apply: "Actualizar",
    placeholder: "Elige un año",
    search: "Buscar…",
    noResults: "Sin resultados",
    hint: "El año se aplica a la estimación de IVA. Los demás informes enseñan tus datos tal como están hoy.",
  },
  list: {
    rows: (n: number) => `${n} ${n === 1 ? "fila" : "filas"}`,
    download: "Descargar CSV",
    downloadLabel: (title: string) => `Descargar CSV: ${title}`,
    empty: "Todavía no hay nada que informar",
    format: "Archivo CSV para Excel y otras hojas de cálculo",
  },
  omitted: "Algunos informes no forman parte de tu plan y se han dejado fuera.",
  upsell: {
    title: "Informes exportables",
    text: "Control añade una ficha imprimible con tus datos de cumplimiento y un archivo de hoja de cálculo por informe: países y registros, plazos, el umbral de ventas, la estimación de IVA por país y trimestre, las cantidades de EPR y la lista GPSR.",
    limit: "Los informes exportables forman parte del plan Control.",
    plans: "Ver planes",
    registrations: "Ir a países y registros",
    note: "Países y registros, el calendario y el contador del umbral están incluidos en todos los planes.",
  },
  sheet: {
    title: "Resumen de cumplimiento",
    lead: (company: string, date: string) => `${company} · preparado el ${date}`,
    print: "Imprimir o guardar como PDF",
    back: "Volver a informes",
    tip: "En la ventana de impresión, elige «Guardar como PDF» para conservar una copia.",
    sections: "Secciones",
    empty: "Todavía no hay nada que informar.",
    footer: (company: string, date: string) => `${company} · ${date}`,
    country: "Establecimiento",
  },
  footer: {
    generated: (title: string, company: string, date: string) => `${title} · ${company} · generado el ${date}`,
    pending: "Las cifras salen de los datos introducidos en la plataforma; nada se ha comprobado con ninguna Administración tributaria.",
  },
  labels: {
    yes: "Sí",
    no: "No",
    open: "Abierto",
    due_soon: "Próximo",
    overdue: "Vencido sin confirmar",
    na: "No aplica",
    custom: "Propio",
    version: (v: string) => `Versión de las reglas ${v}`,
  },
  reports: {
    countries: {
      title: "Cumplimiento por país",
      description: "El estado de cada país que seguimos por ti, con cuántos requisitos están cubiertos y qué sigue abierto.",
      columns: ["País", "Estado", "Requisitos cubiertos", "Requisitos abiertos", "Qué conviene mirar"],
    },
    registrations: {
      title: "Registros",
      description: "Todos los registros que has introducido: IVA, OSS, IOSS, EORI, registros de productor y personas responsables.",
      columns: ["País", "Registro", "Número", "Estado", "Solicitado el", "Concedido el", "Válido hasta", "Lo lleva", "Representante"],
    },
    deadlines: {
      title: "Plazos",
      description: "Plazos abiertos de los próximos doce meses y los vencidos sin confirmar, incluidos los tuyos.",
      columns: ["Fecha", "País", "Modelo", "Periodo", "Plazo", "Estado", "Días restantes"],
    },
    threshold: {
      title: "Ventas y umbral de 10.000 €",
      description: "Ventas netas a consumidores de otros países de la UE y cómo estás frente al umbral de ventas a distancia.",
      columns: ["País de destino", "Ventas netas (EUR)"],
      year: (y: number) => `Ventas netas contadas en ${y}`,
      state: "Situación",
      percent: (p: number) => `${p} % del umbral alcanzado`,
      total: "Total contado",
      previous: (y: number, amount: string) => `Contado en ${y}: ${amount}`,
    },
    vat: {
      title: "Estimación de IVA por país y trimestre",
      description: "El IVA que llevarían tus ventas a otros países de la UE, trimestre a trimestre, del año que elijas. Una estimación, no una declaración.",
      columns: ["Trimestre", "País", "Régimen", "Tipo", "Base imponible (EUR)", "IVA estimado (EUR)", "IVA calculado"],
      total: "Total",
      year: (y: number) => `Año ${y}`,
      partial: "En parte",
      oss: (applied: boolean): string => (applied ? "Calculado como registrado en el OSS de la Unión." : "Calculado como no registrado en el OSS de la Unión."),
      regime: { domestic: "Nacional", local_stock: "Local (stock en el país)", origin: "IVA del país de origen", destination: "IVA del país de destino" },
      version: (v: string, rates: string) => `Versión de las reglas de estimación de IVA ${v}; tipos de IVA comprobados el ${rates}.`,
    },
    epr: {
      title: "Cantidades de EPR",
      description: "El estado del registro de productor y las cantidades que has introducido por país y flujo.",
      columns: ["País", "Flujo", "Registro", "Periodicidad", "Año", "Cantidad", "Unidad", "Periodos sin cantidades"],
      periodicity: { annual: "Anual", quarterly: "Trimestral", monthly: "Mensual" },
      units: { kg: "kg", units: "unidades" },
    },
    gpsr: {
      title: "Lista GPSR de productos",
      description: "Por producto, cuántos puntos del GPSR constan, faltan o no están contestados, según los datos que introdujiste.",
      columns: ["Producto", "SKU", "Tipo", "Consta", "Falta", "Sin contestar", "No aplica"],
      categories: { general: "Productos físicos en general", electronics: "Aparatos eléctricos o electrónicos", batteries: "Pilas y baterías (también integradas)", textiles: "Ropa, calzado o textil del hogar", toys: "Juguetes o productos infantiles", cosmetics: "Cosméticos o cuidado personal", food: "Alimentación o complementos" } as Record<string, string>,
    },
  },
};

const CATALOGUE: Record<PlatformLang, Copy> = { en: EN, es: ES };
export const reportsCopy = (lang: PlatformLang): Copy => CATALOGUE[lang];
