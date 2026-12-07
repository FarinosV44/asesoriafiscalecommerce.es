/**
 * Catálogo de textos del estado por país, el calendario personal y el contador OSS (docs/APP-DESIGN.md §4.4 y §4.7), en inglés
 * (idioma por defecto de la plataforma, decisión del propietario) y en español de España. Los dos catálogos tienen las mismas
 * claves (lo impone el tipo `StatusCatalog`) y entran en la huella de `status.ts`: cambiar un texto obliga a subir
 * STATUS_VERSION (tests/unit/status-fingerprint.test.ts). La marca de revisión jurídica no se muestra (D-005); las versiones, sí.
 *
 * Puro: sin React, Next ni E/S.
 */
import type { Lang } from "./i18n/core";

export type { Lang };

/** Idioma por defecto de la plataforma. */
export const DEFAULT_LANG: Lang = "en";

export type CountryLight = "green" | "amber" | "red" | "grey";

export type StatusReasonCode =
  | "missing_identified"
  | "missing_possible"
  | "pending_registration"
  | "representative_missing"
  | "registration_expired"
  | "document_expired"
  | "document_expiring"
  | "deadline_soon"
  | "deadline_unconfirmed"
  | "threshold_near"
  | "threshold_exceeded_without_oss"
  | "profile_incomplete";

/** Avisos fijos de un requisito: lo que el despacho no ofrece (D-029, LEGAL-MATRIX 3b, 5 y 6; D-048). */
export type RequirementNote = "ioss_intermediary_not_offered" | "epr_rep_not_offered_directly";

export type ThresholdState = "below" | "near" | "exceeded_current_year" | "exceeded_previous_year" | "not_applicable";

export type ThresholdWarning =
  | "stock_in_other_states"
  | "previous_year_missing"
  | "annual_and_monthly_mixed"
  | "manual_and_csv_same_period"
  | "future_rows_ignored"
  | "invalid_rows_ignored";

/** Textos obligatorios de §4.7. */
export type StatusNoteKey = "status" | "calendar" | "calendarScope" | "oss" | "sheet" | "noFiling";

export type VersionsLike = { rules: string; status: string; calendar: string; vatRates?: string };

export interface StatusCatalog {
  lang: Lang;
  /** Siempre con texto e icono, nunca solo con color (WCAG). */
  light: Record<CountryLight, string>;
  reason: Record<StatusReasonCode, string>;
  requirementNote: Record<RequirementNote, string>;
  /** Un «No necesario» marcado por el cliente cuenta como cubierto, pero se ve así. */
  notRequired: string;
  notes: Record<StatusNoteKey, string>;
  thresholdState: Record<ThresholdState, string>;
  /** Mensaje principal del contador. `month` es el mes (1-12) en que se supera el umbral, si se sabe. */
  thresholdMessage(state: ThresholdState, p: { year: number; percent: number; month?: number }): string;
  thresholdWarning(w: ThresholdWarning, p: { year: number }): string;
  /** Etiquetas de las fuentes del umbral: art. 73 LIVA y art. 59 quater de la Directiva del IVA. */
  thresholdSources: { liva: string; directive: string };
  /** Versiones visibles en el pie de cada estimación (sin la marca de revisión, D-005). */
  versions(v: VersionsLike): string;
}

const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export const statusEn: StatusCatalog = {
  lang: "en",
  light: {
    green: "Nothing pending based on your data",
    amber: "Review",
    red: "Action needed",
    grey: "No data",
  },
  reason: {
    missing_identified: "A registration your data shows you need is missing",
    missing_possible: "You may need this registration: worth reviewing",
    pending_registration: "Registration applied for or in progress",
    representative_missing: "Registration in place, but no representative appointed",
    registration_expired: "The registration's validity has expired",
    document_expired: "Document expired",
    document_expiring: "Document expires in 30 days or less",
    deadline_soon: "Deadline within 14 days, not yet marked",
    deadline_unconfirmed: "Past deadline, not yet confirmed",
    threshold_near: "Your EU distance sales are at 80% of the threshold or more",
    threshold_exceeded_without_oss: "Distance-sales threshold exceeded without an OSS registration",
    profile_incomplete: "Complete the company profile to calculate the status",
  },
  requirementNote: {
    ioss_intermediary_not_offered: "You will usually need an intermediary established in the EU; we do not act as one.",
    epr_rep_not_offered_directly: "We do not currently offer authorised representation for WEEE and batteries directly.",
  },
  notRequired: "Marked by you as not required",
  notes: {
    status: "Indicative status, calculated from the data you have entered. It is an estimate, not a tax return, and it does not replace a professional review of your case.",
    calendar:
      "Indicative last day. If it falls on a Saturday, Sunday or Spanish national holiday it moves to the next working day, except for the OSS and the IOSS. Regional and local holidays are not taken into account, nor are schemes we do not cover (large companies, SII, monthly VAT).",
    calendarScope: "We only calculate deadlines for Spanish tax forms. Deadlines in other countries depend on whoever handles your registrations there.",
    oss: "Indicative counter based on the sales you have entered. It is not a tax return: the app does not file anything with any tax authority.",
    sheet: "This sheet summarises the data you have entered. It is not a certificate and does not prove that you are up to date.",
    noFiling: "Nothing the app calculates creates or files a tax return.",
  },
  thresholdState: {
    below: "Below the threshold",
    near: "Close to the threshold",
    exceeded_current_year: "Threshold exceeded this year",
    exceeded_previous_year: "Threshold exceeded last year",
    not_applicable: "Not applicable",
  },
  thresholdMessage(state, p) {
    switch (state) {
      case "below":
        return "Below the €10,000 threshold: your distance sales to consumers in other EU countries are taxed with your own country's VAT, unless you have opted to apply the destination country's VAT.";
      case "near":
        return `You are at ${p.percent}% of the €10,000 threshold. The sale that exceeds it, and every sale after it, is taxed with the destination country's VAT.`;
      case "exceeded_current_year":
        return p.month
          ? `You exceeded the €10,000 threshold in ${MONTHS_EN[p.month - 1]} ${p.year}, according to your data. From the sale that exceeds it, the destination country's VAT applies.`
          : `You exceeded the €10,000 threshold in ${p.year}. From the sale that exceeds it, the destination country's VAT applies.`;
      case "exceeded_previous_year":
        return `You exceeded the €10,000 threshold in ${p.year - 1}. From 1 January ${p.year} the destination country's VAT applies.`;
      case "not_applicable":
        return "The €10,000 threshold only applies to businesses established in an EU Member State.";
    }
  },
  thresholdWarning(w, p) {
    switch (w) {
      case "stock_in_other_states":
        return "The threshold does not apply if you ship from warehouses in other countries.";
      case "previous_year_missing":
        return `There are no sales recorded for ${p.year - 1}. The threshold is calculated with the current year and the previous one.`;
      case "annual_and_monthly_mixed":
        return "There is an annual total and monthly sales for the same country, year and source: only the annual total has been counted.";
      case "manual_and_csv_same_period":
        return "There are sales for the same country and year from more than one source (entered by hand, CSV, Amazon or Shopify): check that they are not counted twice.";
      case "future_rows_ignored":
        return "Sales for months after the current one have not been counted.";
      case "invalid_rows_ignored":
        return "Rows with invalid data have not been counted.";
    }
  },
  thresholdSources: { liva: "Spanish VAT Act (Ley 37/1992), art. 73", directive: "VAT Directive 2006/112/EC, art. 59c" },
  versions(v) {
    const parts = [`Rules ${v.rules}`, `Status ${v.status}`, `Calendar ${v.calendar}`];
    if (v.vatRates) parts.push(`VAT rates ${v.vatRates}`);
    return `Versions: ${parts.join(" · ")}`;
  },
};

export const statusEs: StatusCatalog = {
  lang: "es",
  light: {
    green: "Sin pendientes según tus datos",
    amber: "Revisar",
    red: "Acción necesaria",
    grey: "Sin datos",
  },
  reason: {
    missing_identified: "Falta un registro que, según tus datos, es obligatorio",
    missing_possible: "Puede que necesites este registro: conviene revisarlo",
    pending_registration: "Registro solicitado o en trámite",
    representative_missing: "Registro hecho, pero sin representante designado",
    registration_expired: "La validez del registro ha vencido",
    document_expired: "Documento caducado",
    document_expiring: "Documento que caduca en 30 días o menos",
    deadline_soon: "Plazo en 14 días o menos sin marcar",
    deadline_unconfirmed: "Vencido sin confirmar",
    threshold_near: "Tus ventas a distancia en la UE están al 80 % del umbral o más",
    threshold_exceeded_without_oss: "Umbral de ventas a distancia superado sin registro en la OSS",
    profile_incomplete: "Completa el perfil de la empresa para calcular el estado",
  },
  requirementNote: {
    ioss_intermediary_not_offered: "Normalmente necesitarás un intermediario establecido en la UE; nosotros no actuamos como tal.",
    epr_rep_not_offered_directly: "La representación autorizada de RAEE y pilas hoy no la ofrecemos directamente.",
  },
  notRequired: "Marcado por ti como no necesario",
  notes: {
    status: "Estado orientativo, calculado según los datos que has introducido. Es una estimación, no una declaración, y no sustituye la revisión profesional de tu caso.",
    calendar:
      "Último día orientativo. Si cae en sábado, domingo o festivo nacional se pasa al siguiente día hábil, salvo la OSS y la IOSS. No tiene en cuenta festivos autonómicos ni locales, ni regímenes que no cubrimos (grandes empresas, SII, IVA mensual).",
    calendarScope: "Solo calculamos los plazos de los modelos españoles. Los de otros países dependen de quien lleve allí tus registros.",
    oss: "Contador orientativo con las ventas que has registrado. No es una declaración: la app no presenta nada ante ninguna Administración.",
    sheet: "Esta ficha resume los datos que has introducido. No es un certificado ni acredita que estés al día.",
    noFiling: "Nada de lo que calcula la app genera ni presenta una declaración.",
  },
  thresholdState: {
    below: "Por debajo del umbral",
    near: "Cerca del umbral",
    exceeded_current_year: "Umbral superado este año",
    exceeded_previous_year: "Umbral superado el año anterior",
    not_applicable: "No aplica",
  },
  thresholdMessage(state, p) {
    switch (state) {
      case "below":
        return "Por debajo del umbral de 10.000 €: tus ventas a distancia a consumidores de otros países de la UE tributan con el IVA de tu país, salvo que hayas optado por aplicar el del país de destino.";
      case "near":
        return `Estás al ${p.percent} % del umbral de 10.000 €. La venta que lo supere y las siguientes tributan con el IVA del país de destino.`;
      case "exceeded_current_year":
        return p.month
          ? `Has superado el umbral de 10.000 € en ${MONTHS_ES[p.month - 1]} de ${p.year}, según tus datos. Desde la venta que lo supera se aplica el IVA del país de destino.`
          : `Has superado el umbral de 10.000 € en ${p.year}. Desde la venta que lo supera se aplica el IVA del país de destino.`;
      case "exceeded_previous_year":
        return `Superaste el umbral de 10.000 € en ${p.year - 1}. Desde el 1 de enero de ${p.year} se aplica el IVA del país de destino.`;
      case "not_applicable":
        return "El umbral de 10.000 € solo se aplica a empresas establecidas en un Estado de la UE.";
    }
  },
  thresholdWarning(w, p) {
    switch (w) {
      case "stock_in_other_states":
        return "El umbral no se aplica si envías desde almacenes de otros países.";
      case "previous_year_missing":
        return `No hay ventas registradas de ${p.year - 1}. El umbral se calcula con el año en curso y el anterior.`;
      case "annual_and_monthly_mixed":
        return "Hay un total anual y ventas mensuales del mismo país, año y origen: se ha contado solo el total anual.";
      case "manual_and_csv_same_period":
        return "Hay ventas del mismo país y año de más de un origen (a mano, CSV, Amazon o Shopify): comprueba que no estén duplicadas.";
      case "future_rows_ignored":
        return "Hay ventas de meses posteriores al actual que no se han contado.";
      case "invalid_rows_ignored":
        return "Hay filas con datos no válidos que no se han contado.";
    }
  },
  thresholdSources: { liva: "Ley 37/1992 del IVA, art. 73", directive: "Directiva 2006/112/CE del IVA, art. 59 quater" },
  versions(v) {
    const parts = [`Reglas ${v.rules}`, `Estado ${v.status}`, `Calendario ${v.calendar}`];
    if (v.vatRates) parts.push(`Tipos de IVA ${v.vatRates}`);
    return `Versiones: ${parts.join(" · ")}`;
  },
};

export const STATUS_CATALOGS: Record<Lang, StatusCatalog> = { en: statusEn, es: statusEs };

/** Catálogo del idioma pedido; inglés por defecto. */
export const statusCatalog = (lang: Lang = DEFAULT_LANG): StatusCatalog => STATUS_CATALOGS[lang];
