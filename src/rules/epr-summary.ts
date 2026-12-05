/**
 * Resumen EPR por país y flujo del área privada (unidad EPR, docs/APP-DESIGN.md §2.8 y §4). Relaciona los registros
 * `epr` de la empresa (`country_registrations`) con las cantidades que ha declarado (`epr_quantities`) y dice, por país y
 * flujo: si hay registro o falta, qué periodos tienen cantidades y cuáles no, y los siguientes pasos genéricos.
 *
 * Reglas del módulo:
 * - Puro y determinista: sin React, Next, Supabase ni E/S; la fecha de hoy (`today`, AAAA-MM-DD) se inyecta (en el servidor,
 *   `todayInMadrid`). Lo comprueba tests/unit/epr-summary-graph.test.ts.
 * - NUNCA importes: ni tasas, ni contribuciones a un sistema colectivo, ni cuotas, ni honorarios. En el repositorio no hay ninguna
 *   tarifa verificada de ningún organismo, y este resumen no las calcula ni las estima (la prueba lo vigila en los textos).
 * - No decide si la empresa está obligada a registrarse: eso lo hacen `engine.ts` y `status.ts`. Si la pantalla les pasa
 *   `expectations` (los requisitos EPR que `planForEntity` ya calcula), se listan como «falta el registro»; si no, solo salen
 *   los flujos con registro o con cantidades.
 * - La periodicidad de la declaración NO está verificada por país y flujo (docs/APP-DESIGN.md §4.5: «a verificar»). Se usa,
 *   por orden: la indicada por quien llama, la que se deduce de las cantidades ya introducidas (la granularidad más fina que
 *   la empresa usa en ese país y flujo) y, sin datos, la anual, marcada como supuesta (`periodicityAssumed`).
 * - Todo texto visible sale del catálogo de este fichero (inglés por defecto, español de España). Cualquier cambio de criterio o
 *   de textos sube EPR_SUMMARY_VERSION y se anota en docs/LEGAL-REVIEW.md; una prueba de huella falla si cambia el criterio y
 *   no la versión (tests/unit/epr-summary-fingerprint.test.ts).
 * - Es un resumen de datos introducidos por la empresa, no una declaración ni un certificado. Revisión jurídica pendiente
 *   (EPR_SUMMARY_REVIEW_STATUS); no se muestra (D-005).
 */
import { compareCountries, countryLabel, isEu27 } from "./countries";
import type { Lang } from "./i18n/core";
import { EPR_STREAMS, type EprStream, type RegistrationKind, type RegistrationStatus } from "./registrations";

export const EPR_SUMMARY_VERSION = "2026.12-e1";
export const EPR_SUMMARY_REVIEW_STATUS: "pending" | "approved" = "pending";
export const DEFAULT_LANG: Lang = "en";

/** Códigos de periodo de `epr_quantities.period`: año, trimestre o mes. */
export const EPR_PERIODS = ["Y", "Q1", "Q2", "Q3", "Q4", "M01", "M02", "M03", "M04", "M05", "M06", "M07", "M08", "M09", "M10", "M11", "M12"] as const;
export type EprPeriod = (typeof EPR_PERIODS)[number];
export const EPR_UNITS = ["kg", "units"] as const;
export type EprUnit = (typeof EPR_UNITS)[number];
export type EprPeriodicity = "annual" | "quarterly" | "monthly";
const PERIODICITIES: readonly EprPeriodicity[] = ["annual", "quarterly", "monthly"];

/** Límites de `epr_quantities.year` en la base de datos. */
export const EPR_MIN_YEAR = 2021;
export const EPR_MAX_YEAR = 2100;

/**
 * Categorías conocidas por flujo. SOLO los envases tienen lista: son los materiales del formulario de presupuesto
 * (`eprFunnelCodes.materials`). Para RAEE, pilas, textiles y otros NO hay lista verificada con las declaraciones oficiales de
 * cada país: el código de categoría lo escribe la empresa (minúsculas, cifras, `_` y `-`; hasta 40 caracteres, como el check
 * de la base de datos). La pantalla no debe inventar una lista.
 */
export const EPR_PACKAGING_CATEGORIES = ["paper", "plastic", "glass", "metal", "wood", "composite"] as const;
export const EPR_CATEGORY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

/* ---------- Entradas (subconjuntos de las filas, mismos nombres de columna) ---------- */

export type EprRegistrationInput = {
  id: string;
  country: string;
  kind: RegistrationKind;
  stream: EprStream | null;
  status: RegistrationStatus;
  valid_until?: string | null;
};

export type EprQuantityInput = {
  country: string;
  stream: EprStream;
  category: string;
  year: number;
  period: EprPeriod;
  unit: EprUnit;
  /** `numeric(14,3)`: número no negativo (PostgREST lo devuelve como número). */
  quantity: number;
};

/** Requisito EPR de `status.ts` (`Requirement` con `kind: "epr"`): país (o `EU` / `OTHER_EU`) y flujo. */
export type EprExpectationLevel = "identified" | "possible" | "review";
export type EprExpectation = { country: string; stream: EprStream; level?: EprExpectationLevel };

export type EprSummaryInput = {
  registrations: readonly EprRegistrationInput[];
  quantities: readonly EprQuantityInput[];
  expectations?: readonly EprExpectation[];
  /** Periodicidad por clave `PAÍS|flujo` (p. ej. `ES|packaging`). */
  periodicity?: Readonly<Record<string, EprPeriodicity>>;
  /** Años que se revisan. Por defecto, el anterior y el actual. */
  years?: readonly number[];
  /** AAAA-MM-DD. Siempre inyectado. */
  today: string;
  lang?: Lang;
};

/* ---------- Salida ---------- */

export type EprRegistrationState = "missing" | "planned" | "in_progress" | "granted" | "expired" | "suspended" | "deregistered" | "not_required";
export type EprPeriodState = "recorded" | "partial" | "missing" | "open";
export type EprWarningCode = "overlapping_periods" | "mixed_units" | "quantities_without_registration";
export type EprStepCode =
  | "register"
  | "registration_planned"
  | "registration_in_progress"
  | "registration_expired"
  | "registration_suspended"
  | "registration_deregistered"
  | "record_quantities"
  | "complete_quantities"
  | "review_overlap"
  | "check_deadlines";

export type EprPeriodStatus = { year: number; period: EprPeriod; label: string; state: EprPeriodState };
export type EprTotal = { year: number; unit: EprUnit; total: number };
export type EprStep = { code: EprStepCode; text: string };
export type EprWarning = { code: EprWarningCode; text: string };

export type EprStreamSummary = {
  /** País ISO o `EU` / `OTHER_EU` (requisito «en cualquier Estado miembro» sin registro). */
  country: string;
  countryName: string;
  stream: EprStream;
  streamName: string;
  registration: { state: EprRegistrationState; label: string; registrationId?: string; validUntil?: string };
  /** `status.ts` lo identifica como requisito (solo si quien llama pasó `expectations`). */
  expected: boolean;
  /** Nivel con que `status.ts` lo identifica, si quien llama lo pasó. */
  expectedLevel?: EprExpectationLevel;
  periodicity: EprPeriodicity;
  /** `true` si no se indicó ni se pudo deducir de las cantidades: se supone anual. */
  periodicityAssumed: boolean;
  periods: EprPeriodStatus[];
  /** Etiquetas de los periodos cerrados sin cantidades (o con una parte). */
  missingPeriods: string[];
  /** Suma por año y unidad (todas las categorías), con tres decimales como mucho. */
  totals: EprTotal[];
  warnings: EprWarning[];
  steps: EprStep[];
};

export type EprSummary = {
  version: string;
  reviewStatus: "pending" | "approved";
  lang: Lang;
  today: string;
  years: number[];
  rows: EprStreamSummary[];
  notice: string;
};

/* ---------- Textos ---------- */

type Text = Record<Lang, string>;
const registrationStateLabel: Record<EprRegistrationState, Text> = {
  missing: { en: "No registration entered", es: "Sin registro" },
  planned: { en: "Planned", es: "Previsto" },
  in_progress: { en: "Applied for or in progress", es: "Solicitado o en trámite" },
  granted: { en: "Granted", es: "Concedido" },
  expired: { en: "Validity date has passed", es: "Fecha de validez superada" },
  suspended: { en: "Suspended", es: "Suspendido" },
  deregistered: { en: "Deregistered", es: "Dado de baja" },
  not_required: { en: "Marked by you as not required", es: "Marcado por ti como no necesario" },
};

const stepText: Record<EprStepCode, Text> = {
  register: {
    en: "There is no registration for this country and stream. Check with the competent body or collective scheme of that country whether you must register as a producer and, if so, start the procedure.",
    es: "No hay registro en este país y flujo. Comprueba con el organismo o el sistema colectivo de ese país si te corresponde registrarte como productor y, si es así, inicia el trámite.",
  },
  registration_planned: {
    en: "The registration is marked as planned. When you apply for it, change its status and note the identifier once you have it.",
    es: "El registro figura como previsto. Cuando lo solicites, cambia su estado y anota el identificador cuando lo tengas.",
  },
  registration_in_progress: {
    en: "The registration is marked as in progress. When it is granted, note the identifier and the grant date.",
    es: "El registro figura en trámite. Cuando lo concedan, anota el identificador y la fecha de concesión.",
  },
  registration_expired: {
    en: "The validity date of the registration has passed. Check its status with the competent body and update the record.",
    es: "La fecha de validez del registro ha pasado. Comprueba su estado con el organismo y actualiza la ficha.",
  },
  registration_suspended: {
    en: "The registration is marked as suspended. Check the reason with the competent body and update the record.",
    es: "El registro figura suspendido. Comprueba el motivo con el organismo y actualiza la ficha.",
  },
  registration_deregistered: {
    en: "The registration is marked as deregistered. If you still place products on this market, check whether you need to register again.",
    es: "El registro figura dado de baja. Si sigues poniendo producto en este mercado, comprueba si te corresponde volver a registrarte.",
  },
  record_quantities: {
    en: "Quantities are missing for: {periods}. Enter them; if you placed nothing on the market in a period, enter 0.",
    es: "Faltan cantidades de: {periods}. Introdúcelas; si no pusiste producto en el mercado en un periodo, introduce 0.",
  },
  complete_quantities: {
    en: "Quantities cover only part of: {periods}. Complete the remaining months.",
    es: "Las cantidades cubren solo una parte de: {periods}. Completa los meses que faltan.",
  },
  review_overlap: {
    en: "Some quantities cover overlapping periods (for example a year and a quarter). Check that nothing is counted twice.",
    es: "Hay cantidades de periodos que se solapan (por ejemplo, un año y un trimestre). Comprueba que nada se cuente dos veces.",
  },
  check_deadlines: {
    en: "Check the reporting calendar with the competent body or collective scheme of that country; this tool does not know it.",
    es: "Consulta el calendario de declaración con el organismo o el sistema colectivo de ese país; esta herramienta no lo conoce.",
  },
};

const warningText: Record<EprWarningCode, Text> = {
  overlapping_periods: {
    en: "Quantities with overlapping periods were found.",
    es: "Hay cantidades con periodos que se solapan.",
  },
  mixed_units: {
    en: "This stream mixes kilograms and units; totals are given per unit.",
    es: "Este flujo mezcla kilos y unidades; los totales se dan por unidad.",
  },
  quantities_without_registration: {
    en: "There are quantities for this country and stream but no registration entered.",
    es: "Hay cantidades en este país y flujo, pero no hay registro anotado.",
  },
};

const noticeText: Text = {
  en: "Summary based on the data you entered. It does not replace the declaration to the competent body.",
  es: "Resumen según los datos que has introducido. No sustituye la declaración ante el organismo competente.",
};

const streamName: Record<Lang, Record<EprStream, string>> = {
  en: { packaging: "Packaging", weee: "Electrical and electronic equipment (WEEE)", batteries: "Batteries", textiles: "Textiles and footwear", other: "Other stream" },
  es: { packaging: "Envases", weee: "Aparatos eléctricos y electrónicos (RAEE)", batteries: "Pilas y baterías", textiles: "Textiles y calzado", other: "Otro flujo" },
};

/** Textos de este módulo, para las pruebas de cobertura de idiomas y de palabras prohibidas. */
export const eprSummaryTexts = () => ({ registrationStateLabel, stepText, warningText, noticeText, streamName });

/* ---------- Fechas y periodos ---------- */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function assertToday(today: string): void {
  const ok = typeof today === "string" && DATE.test(today) && new Date(`${today}T00:00:00Z`).toISOString().slice(0, 10) === today;
  if (!ok) throw new RangeError("epr-summary: `today` debe ser una fecha AAAA-MM-DD válida");
}

/** Meses (1-12, inclusive) que cubre un periodo. */
export function periodMonths(period: EprPeriod): [number, number] {
  if (period === "Y") return [1, 12];
  if (period[0] === "Q") {
    const q = Number(period.slice(1));
    return [(q - 1) * 3 + 1, q * 3];
  }
  const m = Number(period.slice(1));
  return [m, m];
}

/** Último día del periodo, AAAA-MM-DD. */
function periodEnd(year: number, period: EprPeriod): string {
  const last = periodMonths(period)[1];
  return new Date(Date.UTC(year, last, 0)).toISOString().slice(0, 10);
}

export function periodLabel(year: number, period: EprPeriod): string {
  if (period === "Y") return String(year);
  if (period[0] === "Q") return `${year} ${period}`;
  return `${year}-${period.slice(1)}`;
}

const GRANULARITY: Record<EprPeriodicity, number> = { annual: 0, quarterly: 1, monthly: 2 };
const granularityOf = (p: EprPeriod): EprPeriodicity => (p === "Y" ? "annual" : p[0] === "Q" ? "quarterly" : "monthly");
const expectedPeriods = (p: EprPeriodicity): EprPeriod[] =>
  p === "annual" ? ["Y"] : p === "quarterly" ? ["Q1", "Q2", "Q3", "Q4"] : EPR_PERIODS.filter((x): x is EprPeriod => x[0] === "M");

const monthSet = (period: EprPeriod): number[] => {
  const [a, b] = periodMonths(period);
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
};

/* ---------- Validación de entradas ---------- */

function isPeriod(v: unknown): v is EprPeriod {
  return typeof v === "string" && (EPR_PERIODS as readonly string[]).includes(v);
}

function validQuantity(q: EprQuantityInput): boolean {
  return (
    typeof q.country === "string" &&
    /^[A-Z]{2}$/.test(q.country) &&
    (EPR_STREAMS as readonly string[]).includes(q.stream) &&
    typeof q.category === "string" &&
    EPR_CATEGORY_PATTERN.test(q.category) &&
    Number.isInteger(q.year) &&
    q.year >= EPR_MIN_YEAR &&
    q.year <= EPR_MAX_YEAR &&
    isPeriod(q.period) &&
    (EPR_UNITS as readonly string[]).includes(q.unit) &&
    typeof q.quantity === "number" &&
    Number.isFinite(q.quantity) &&
    q.quantity >= 0
  );
}

/* ---------- Cálculo ---------- */

const keyOf = (country: string, stream: EprStream) => `${country}|${stream}`;

function registrationState(r: EprRegistrationInput, today: string): EprRegistrationState {
  switch (r.status) {
    case "planned":
      return "planned";
    case "requested":
    case "in_progress":
      return "in_progress";
    case "suspended":
      return "suspended";
    case "deregistered":
      return "deregistered";
    case "not_required":
      return "not_required";
    case "granted":
      return r.valid_until && DATE.test(r.valid_until) && r.valid_until < today ? "expired" : "granted";
  }
}

/** Dos filas de la misma clave (país, flujo, categoría, año) que cubren algún mes común. */
function hasOverlap(rows: readonly EprQuantityInput[]): boolean {
  const seen = new Map<string, Set<number>>();
  for (const q of rows) {
    const k = `${q.category}|${q.year}`;
    const months = seen.get(k) ?? new Set<number>();
    for (const m of monthSet(q.period)) {
      if (months.has(m)) return true;
      months.add(m);
    }
    seen.set(k, months);
  }
  return false;
}

const fill = (t: string, vars: Record<string, string>) => t.replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? "");

/**
 * Resumen por país y flujo. Filas ordenadas por país (según el idioma) y flujo. Entradas no válidas (cantidades con campos
 * fuera de rango, registros que no son `epr` o sin flujo) se ignoran: la base de datos ya las impide y este módulo no lanza por
 * ellas. Solo lanza con un `today` o unos `years` no válidos (error de programación de quien llama).
 */
export function summariseEpr(input: EprSummaryInput): EprSummary {
  const lang = input.lang ?? DEFAULT_LANG;
  assertToday(input.today);
  const today = input.today;
  const thisYear = Number(today.slice(0, 4));
  const years = [...new Set(input.years ?? [thisYear - 1, thisYear])].sort((a, b) => a - b);
  for (const y of years) if (!Number.isInteger(y) || y < EPR_MIN_YEAR || y > EPR_MAX_YEAR) throw new RangeError("epr-summary: año fuera de rango");

  const regs = new Map<string, EprRegistrationInput>();
  for (const r of input.registrations) {
    if (r.kind !== "epr" || !r.stream || !(EPR_STREAMS as readonly string[]).includes(r.stream) || !/^[A-Z]{2}$/.test(r.country)) continue;
    regs.set(keyOf(r.country, r.stream), r);
  }
  const quantities = new Map<string, EprQuantityInput[]>();
  for (const q of input.quantities) {
    if (!validQuantity(q)) continue;
    const k = keyOf(q.country, q.stream);
    quantities.set(k, [...(quantities.get(k) ?? []), q]);
  }

  // Filas: registros, cantidades y requisitos (los de «cualquier Estado miembro» solo si ningún registro del flujo cubre la UE).
  const rowKeys = new Set<string>([...regs.keys(), ...quantities.keys()]);
  const expectedKeys = new Map<string, EprExpectationLevel | undefined>();
  for (const e of input.expectations ?? []) {
    if (!(EPR_STREAMS as readonly string[]).includes(e.stream)) continue;
    if (e.country === "EU" || e.country === "OTHER_EU") {
      const covered = [...regs.values()].some((r) => r.stream === e.stream && isEu27(r.country) && r.status !== "not_required" && r.status !== "deregistered");
      if (covered) continue;
    } else if (!/^[A-Z]{2}$/.test(e.country)) continue;
    const k = keyOf(e.country, e.stream);
    const rank = { identified: 3, possible: 2, review: 1 } as const;
    const prev = expectedKeys.get(k);
    expectedKeys.set(k, !expectedKeys.has(k) || (e.level && (!prev || rank[e.level] > rank[prev])) ? e.level : prev);
    rowKeys.add(k);
  }

  const rows: EprStreamSummary[] = [];
  for (const k of rowKeys) {
    const [country, streamRaw] = k.split("|");
    const stream = streamRaw as EprStream;
    const reg = regs.get(k);
    const qs = quantities.get(k) ?? [];
    const state: EprRegistrationState = reg ? registrationState(reg, today) : "missing";

    // Periodicidad: indicada > deducida de las cantidades > anual supuesta.
    const given = input.periodicity?.[k];
    let periodicity: EprPeriodicity = "annual";
    let assumed = true;
    if (given && PERIODICITIES.includes(given)) {
      periodicity = given;
      assumed = false;
    } else if (qs.length) {
      periodicity = qs.map((q) => granularityOf(q.period)).reduce((a, b) => (GRANULARITY[b] > GRANULARITY[a] ? b : a));
      assumed = false;
    }

    const covered = new Map<number, Set<number>>(); // año → meses con alguna cantidad
    for (const q of qs) {
      const set = covered.get(q.year) ?? new Set<number>();
      for (const m of monthSet(q.period)) set.add(m);
      covered.set(q.year, set);
    }

    // Sin registro y sin cantidades no hay periodos que reclamar; con un registro marcado «no necesario» o dado de baja, tampoco.
    const tracksPeriods = state !== "not_required" && state !== "deregistered" && (state !== "missing" || qs.length > 0);
    const periods: EprPeriodStatus[] = [];
    if (tracksPeriods) {
      for (const year of years) {
        for (const period of expectedPeriods(periodicity)) {
          const months = monthSet(period);
          const have = covered.get(year) ?? new Set<number>();
          const n = months.filter((m) => have.has(m)).length;
          const closed = periodEnd(year, period) < today;
          const pstate: EprPeriodState = n === months.length ? "recorded" : n > 0 ? "partial" : closed ? "missing" : "open";
          // Un periodo abierto con una parte anotada sigue abierto: aún no se puede decir que falte nada.
          periods.push({ year, period, label: periodLabel(year, period), state: !closed && pstate === "partial" ? "open" : pstate });
        }
      }
    }
    const missing = periods.filter((p) => p.state === "missing" || p.state === "partial");

    const totalsMap = new Map<string, number>();
    for (const q of qs) {
      const tk = `${q.year}|${q.unit}`;
      totalsMap.set(tk, (totalsMap.get(tk) ?? 0) + Math.round(q.quantity * 1000));
    }
    const totals: EprTotal[] = [...totalsMap.entries()]
      .map(([tk, milli]) => {
        const [y, unit] = tk.split("|");
        return { year: Number(y), unit: unit as EprUnit, total: milli / 1000 };
      })
      .sort((a, b) => a.year - b.year || a.unit.localeCompare(b.unit));

    const warnings: EprWarning[] = [];
    const add = (code: EprWarningCode) => warnings.push({ code, text: warningText[code][lang] });
    if (hasOverlap(qs)) add("overlapping_periods");
    if (new Set(qs.map((q) => q.unit)).size > 1) add("mixed_units");
    if (state === "missing" && qs.length) add("quantities_without_registration");

    const steps: EprStep[] = [];
    const step = (code: EprStepCode, vars: Record<string, string> = {}) => steps.push({ code, text: fill(stepText[code][lang], vars) });
    if (state === "missing") step("register");
    else if (state === "planned") step("registration_planned");
    else if (state === "in_progress") step("registration_in_progress");
    else if (state === "expired") step("registration_expired");
    else if (state === "suspended") step("registration_suspended");
    else if (state === "deregistered") step("registration_deregistered");
    const fullyMissing = missing.filter((p) => p.state === "missing").map((p) => p.label);
    const partial = missing.filter((p) => p.state === "partial").map((p) => p.label);
    if (fullyMissing.length) step("record_quantities", { periods: fullyMissing.join(", ") });
    if (partial.length) step("complete_quantities", { periods: partial.join(", ") });
    if (warnings.some((w) => w.code === "overlapping_periods")) step("review_overlap");
    if (state === "granted" || state === "in_progress" || state === "expired" || state === "suspended") step("check_deadlines");

    rows.push({
      country,
      countryName: countryLabel(country, lang),
      stream,
      streamName: streamName[lang][stream],
      registration: {
        state,
        label: registrationStateLabel[state][lang],
        ...(reg ? { registrationId: reg.id } : {}),
        ...(reg?.valid_until ? { validUntil: reg.valid_until } : {}),
      },
      expected: expectedKeys.has(k),
      ...(expectedKeys.get(k) ? { expectedLevel: expectedKeys.get(k) } : {}),
      periodicity,
      periodicityAssumed: assumed,
      periods,
      missingPeriods: missing.map((p) => p.label),
      totals,
      warnings,
      steps,
    });
  }

  rows.sort((a, b) => compareCountries(a.country, b.country, lang) || EPR_STREAMS.indexOf(a.stream) - EPR_STREAMS.indexOf(b.stream));
  return { version: EPR_SUMMARY_VERSION, reviewStatus: EPR_SUMMARY_REVIEW_STATUS, lang, today, years, rows, notice: noticeText[lang] };
}
