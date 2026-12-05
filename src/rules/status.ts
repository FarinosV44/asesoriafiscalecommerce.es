/**
 * Estado de cumplimiento por país del área privada (unidad D2, docs/APP-DESIGN.md §4). Criterio nuevo, separado del motor:
 * relaciona los hallazgos de `engine.ts` con los registros de la empresa, calcula el semáforo por país, el calendario
 * personal (sobre `calendar.ts`) y el contador del umbral OSS.
 *
 * Reglas del módulo:
 * - Solo servidor: es puro, pero arrastra el catálogo inglés de reglas (`i18n/en.ts`, para los títulos de los plazos) y el
 *   contenido de las herramientas (`inputs.ts`). No se importa desde componentes de cliente; la interfaz recibe el resultado.
 * - Puro y determinista: sin React, Next, Supabase ni E/S; la fecha de hoy (`today`, AAAA-MM-DD) siempre se inyecta
 *   (en el servidor, `todayInMadrid` de `today.ts` con el instante actual). Lo comprueba tests/unit/status-graph.test.ts.
 * - Todo texto visible sale de status-text.ts (inglés por defecto, español de España). Cualquier cambio de criterio o de esos
 *   textos sube STATUS_VERSION y se anota en docs/LEGAL-REVIEW.md. Una prueba de huella falla si cambia el criterio y no
 *   la versión (tests/unit/status-fingerprint.test.ts).
 * - No cambia `engine.ts` ni `calendar.ts`: RULES_VERSION y CALENDAR_VERSION siguen igual.
 * - El resultado es una estimación según los datos introducidos, no una declaración ni un certificado (§4.7).
 * - Revisión jurídica pendiente (STATUS_REVIEW_STATUS); no se muestra (D-005).
 */
import { buildCalendar, CALENDAR_VERSION, type CalendarInput, type Deadline } from "./calendar";
import { compareCountries, isEu27, isIsoCountry, isTrackedCountry, normaliseCountry } from "./countries";
import { evaluateAll, RULES_VERSION, type Answers, type Finding, type Level } from "./engine";
import { localiseDeadline } from "./i18n";
import { answersFieldsFor, answersFromInput, answersInputFor } from "./inputs";
import { todayInMadrid } from "./today";
import { markets as catalogMarkets, type EstablishmentCode } from "@/content/catalog";
import type {
  DeadlineMarkState,
  DocumentCategory,
  EprStream,
  OssSaleSource,
  RegistrationKind,
  RegistrationStatus,
  Representative,
} from "./registrations";
import {
  DEFAULT_LANG,
  statusCatalog,
  type CountryLight,
  type Lang,
  type RequirementNote,
  type StatusReasonCode,
  type ThresholdState,
  type ThresholdWarning,
} from "./status-text";

export type { CountryLight, Lang, RequirementNote, StatusReasonCode, ThresholdState, ThresholdWarning } from "./status-text";
export type { EprStream, RegistrationKind } from "./registrations";

export const STATUS_VERSION = "2026.12-s1";
export const STATUS_REVIEW_STATUS: "pending" | "approved" = "pending";

/* ---------- Constantes de criterio (todas entran en la huella) ---------- */

/** Umbral de ventas a distancia intracomunitarias y servicios TBE a consumidores: 10.000 € (art. 73 LIVA). En céntimos. */
export const OSS_THRESHOLD_CENTS = 1_000_000;
/** «Cerca» del umbral desde este porcentaje (§4.4). */
export const OSS_NEAR_PERCENT = 80;
/** Plazo sin marcar a este número de días o menos: ámbar (§4.4). */
export const DEADLINE_SOON_DAYS = 14;
/** Documento que caduca en este número de días o menos: ámbar (§4.4). */
export const DOCUMENT_EXPIRING_DAYS = 30;
/**
 * Ventana de los vencidos sin marcar en el semáforo: cuentan desde el más tardío de (hoy − 365 días, alta de la entidad en la
 * app). Más atrás, el calendario los sigue mostrando como «Vencido sin confirmar», pero el país no se queda en ámbar para
 * siempre. En cada fila salen agregados en un único motivo con `count`. Criterio propio, a revisar.
 */
export const OVERDUE_LOOKBACK_DAYS = 365;

/** Fuentes del umbral; las etiquetas salen del catálogo de textos (`thresholdSources`). */
export const OSS_THRESHOLD_SOURCE_URLS = {
  liva: "https://www.boe.es/buscar/act.php?id=BOE-A-1992-28740",
  directive: "https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32006L0112",
} as const;

/** Formato de `Deadline.key` (contrato con `deadline_marks.deadline_key`, mismo patrón que el `check` SQL). */
export const DEADLINE_KEY_PATTERN = /^(303|349|oss|ioss|intrastat|390)-[0-9]{4}(-[0-9]{1,2})?$/;

/* ---------- Tipos de entrada (subconjuntos de las filas de la base de datos, mismos nombres de columna) ---------- */

export type EntitySnapshot = {
  country_of_establishment: string;
  /** Respuestas del evaluador integral sin `establishment`. Se validan al leer: si no pasan, el perfil está incompleto. */
  compliance_profile: unknown;
  intra_eu_operations: boolean | null;
  intrastat_obliged: boolean | null;
  /** NIF-IVA declarado. Una empresa establecida en España con NIF-IVA cuenta como «IVA español» (ver `assess`). */
  vat_number?: string | null;
  /** Alta de la entidad en la app (timestamptz). Los vencidos anteriores no cuentan en el semáforo. */
  created_at?: string | null;
};

export type RegistrationSnapshot = {
  id: string;
  country: string;
  kind: RegistrationKind;
  stream: EprStream | null;
  status: RegistrationStatus;
  granted_on: string | null;
  valid_until: string | null;
  representative: Representative;
};

export type DocumentSnapshot = {
  id: string;
  category: DocumentCategory;
  country: string | null;
  registration_id: string | null;
  expires_on: string | null;
};

export type DeadlineMarkSnapshot = { deadline_key: string; state: DeadlineMarkState };

export type CustomDeadlineSnapshot = { id: string; due_on: string; country: string | null; done_at: string | null };

export type OssSaleRow = {
  year: number;
  /** null = total anual introducido a mano. */
  month: number | null;
  destination_country: string;
  net_amount_cents: number;
  source: OssSaleSource;
};

/* ---------- Tipos de salida ---------- */

export type Requirement = {
  findingId: string;
  level: Level;
  /** País ISO; `EU` = cualquier Estado miembro; `OTHER_EU` = tarjeta «Otros países de la UE». */
  country: string | "EU" | "OTHER_EU";
  kind: RegistrationKind;
  stream?: EprStream;
  needsRepresentative?: boolean;
  service?: string;
  link?: string;
  notes?: RequirementNote[];
};

/** Qué hace la app con cada hallazgo del motor (§4.3). */
export type FindingDisposition = "registration" | "review" | "informative" | "proposal";

/** Hallazgo que no se convierte en registro: revisión sin registro concreto, informativo o propuesta para el perfil. */
export type FindingItem = {
  findingId: string;
  level: Level;
  disposition: FindingDisposition | "unknown";
  country?: string;
  /** `stock-transfers`: proponer `intra_eu_operations = true`. */
  proposal?: { intraEuOperations: true };
  service?: string;
  link?: string;
};

export type ReasonSeverity = "red" | "amber" | "grey";
/** `count` solo en `deadline_unconfirmed`, que se agrega por fila (`ref` = el vencido más reciente). */
export type StatusReason = { code: StatusReasonCode; ref?: string; severity: ReasonSeverity; count?: number };

export type RequirementStatus = {
  req: Requirement;
  registration?: RegistrationSnapshot;
  satisfied: boolean | "user_says_not_required";
  /** Cubierto sin fila de registro: empresa establecida en España con NIF-IVA en la ficha de la entidad. */
  via?: "entity_vat_number";
  /** OSS posible y ventas registradas por debajo del umbral: solo informativo, no pone el país en ámbar. */
  info?: "below_threshold";
};

export type CountryStatus = {
  country: string;
  light: CountryLight;
  reasons: StatusReason[];
  requirements: RequirementStatus[];
  nextDeadline?: Deadline;
  /** Registros de la empresa en ese país (en las filas `EU` y `OTHER_EU`, los que cubren sus requisitos). */
  registrations: RegistrationSnapshot[];
  /**
   * `false` en países fuera de la UE y del Reino Unido (también el de establecimiento de una empresa extranjera) y en la fila
   * `NON_EU`: «no lo seguimos aquí». Esas filas van al final, en gris, y solo conservan el perfil incompleto y la caducidad
   * de documentos (`UNTRACKED_REASONS`), que sí colorean la fila.
   */
  tracked: boolean;
};

export type Versions = { rules: string; status: string; calendar: string; vatRates?: string };

export const versions = (): Versions => ({ rules: RULES_VERSION, status: STATUS_VERSION, calendar: CALENDAR_VERSION });

export type PersonalDeadlineState = "filed" | "not_applicable" | "upcoming" | "due_soon" | "overdue_unconfirmed";
export type PersonalDeadline = Deadline & { country: "ES"; state: PersonalDeadlineState; daysLeft: number };

export type StatusInput = {
  entity: EntitySnapshot;
  registrations: readonly RegistrationSnapshot[];
  documents?: readonly DocumentSnapshot[];
  deadlineMarks?: readonly DeadlineMarkSnapshot[];
  customDeadlines?: readonly CustomDeadlineSnapshot[];
  /** Resultado de `ossThreshold` con los mismos datos. */
  threshold?: ThresholdStatus;
  today: string;
  /** Idioma de los títulos de los plazos y del orden de las filas; inglés por defecto. */
  lang?: Lang;
};

export type ThresholdInput = {
  entity: Pick<EntitySnapshot, "country_of_establishment" | "compliance_profile">;
  registrations: readonly RegistrationSnapshot[];
  sales: readonly OssSaleRow[];
  today: string;
  /** Idioma de `message`, `note` y `sources`; inglés por defecto. */
  lang?: Lang;
};

export type ExcludedCents = { ownCountry: number; outsideEu: number };

export type ThresholdStatus = {
  /** Siempre una estimación según los datos introducidos (§4.7). */
  estimate: true;
  lang: Lang;
  state: ThresholdState;
  year: number;
  thresholdCents: number;
  currentYearCents: number;
  previousYearCents: number;
  /** Porcentaje del umbral alcanzado este año, redondeado hacia abajo. */
  percent: number;
  /** Mes (1-12) del año en curso en que se supera el umbral, si se sabe por datos mensuales. */
  crossedInMonth?: number;
  byDestination: { country: string; cents: number }[];
  excludedCents: { currentYear: ExcludedCents; previousYear: ExcludedCents };
  hasOssRegistration: boolean;
  warnings: ThresholdWarning[];
  message: string;
  note: string;
  /** Art. 73 LIVA primero para empresas españolas; art. 59 quater de la Directiva primero para el resto. */
  sources: readonly { label: string; url: string }[];
  versions: Versions;
};

/* ---------- Fechas (UTC, AAAA-MM-DD) ---------- */

const DAY_MS = 86_400_000;

function parseDate(s: string | null | undefined): number | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return new Date(t).toISOString().slice(0, 10) === s ? t : null;
}

/**
 * Día civil en Madrid de un timestamptz (`2026-12-03T10:00:00Z` o `2026-12-03 10:00:00+00`). Pasa por `todayInMadrid` (único sitio
 * que convierte un instante en día de Madrid): a las 23:30 UTC del 12 de enero ya es el 13 en Madrid. `null` si no es un instante.
 */
const parseMadridDay = (s: string | null | undefined): number | null => {
  if (typeof s !== "string") return null;
  const v = s.trim();
  // Forma ISO estricta: sin ella `new Date` acepta cosas como «1», «Jan 12 2027» o «12/01/2027» según el motor.
  if (!/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?\s*(?:Z|[+-]\d{2}(?::?\d{2})?)?$/.test(v)) return null;
  if (parseDate(v.slice(0, 10)) === null) return null;
  // Postgres: `2026-12-03 10:00:00+00` (espacio y desfase corto). Sin desfase se lee como UTC, no como hora del servidor.
  // Solo la parte horaria lleva desfase: «2027-01-13» termina en «-13», que no es un desfase.
  const time = v.slice(10).trim().replace(/^T/, "").replace(/\s+(?=Z|[+-]\d{2})/, "");
  const [clock, zone] = time ? (time.match(/^([\d:.]+)(.*)$/) ?? ["", "", ""]).slice(1) : ["00:00:00", "Z"];
  const offset = !zone ? "Z" : /^[+-]\d{2}$/.test(zone) ? zone + ":00" : /^[+-]\d{2}\d{2}$/.test(zone) ? zone.slice(0, 3) + ":" + zone.slice(3) : zone;
  const iso = v.slice(0, 10) + "T" + clock + offset;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : parseDate(todayInMadrid(at));
};

function requireToday(today: string): number {
  const t = parseDate(today);
  if (t === null) throw new RangeError(`today no es una fecha AAAA-MM-DD válida: ${String(today)}`);
  return t;
}

const daysFrom = (from: number, to: number) => Math.round((to - from) / DAY_MS);

/* ---------- Normalización de países (EL → GR) ---------- */

const normReg = (r: RegistrationSnapshot): RegistrationSnapshot => {
  const c = normaliseCountry(r.country);
  return c === r.country ? r : { ...r, country: c };
};
const normEntity = <E extends Pick<EntitySnapshot, "country_of_establishment">>(e: E): E => {
  const c = normaliseCountry(e.country_of_establishment);
  return c === e.country_of_establishment ? e : { ...e, country_of_establishment: c };
};

/* ---------- Perfil ---------- */

const INTEGRAL_TOOL = "evaluador-obligaciones-ecommerce";
const MARKET_CODES: ReadonlySet<string> = new Set(catalogMarkets.map((m) => m.code));

/** ES, otro Estado de la UE, Reino Unido o fuera de la UE, a partir del país de establecimiento. */
export function establishmentFor(country: string): Exclude<EstablishmentCode, "NONE"> {
  const c = normaliseCountry(country);
  if (c === "ES") return "ES";
  if (c === "GB") return "GB";
  return isEu27(c) ? "EU" : "NON_EU";
}

let profileSchema: ReturnType<typeof answersInputFor> | undefined;
let profileFields: readonly string[] | undefined;
function getProfile() {
  profileSchema ??= answersInputFor(INTEGRAL_TOOL).omit({ establishment: true });
  profileFields ??= answersFieldsFor(INTEGRAL_TOOL).filter((f) => f !== "establishment");
  return { schema: profileSchema, fields: profileFields };
}

/**
 * Respuestas del evaluador integral para la entidad, con `establishment` derivado del país. `null` = perfil incompleto: falta
 * alguna respuesta del evaluador (no se rellenan con los valores por defecto de la herramienta, que suponen stock en España) o
 * alguna no es válida.
 */
export function answersForEntity(e: Pick<EntitySnapshot, "country_of_establishment" | "compliance_profile">): Answers | null {
  const country = normaliseCountry(e.country_of_establishment);
  if (!isIsoCountry(country)) return null;
  const p = e.compliance_profile;
  if (typeof p !== "object" || p === null || Array.isArray(p)) return null;
  const { schema, fields } = getProfile();
  if (!fields.every((f) => Object.prototype.hasOwnProperty.call(p, f))) return null;
  const parsed = schema.safeParse(p);
  if (!parsed.success) return null;
  return answersFromInput({ ...(parsed.data as Partial<Answers>), establishment: establishmentFor(country) });
}

/* ---------- Hallazgo → registro (§4.3) ---------- */

const INFORMATIVE = new Set([
  "dac7",
  "paneu",
  "paneu-storage",
  "efn",
  "gpsr-listing",
  "gpsr-manufacturer",
  "ce-elec",
  "toys",
  "cosm",
  "food",
  "legal-shop",
]);
const REGISTRATION = new Set(["vat-es", "vat-gb", "vat-other", "oss", "rep-es", "ioss", "eori", "ppwr-ar", "weee", "batt", "textile", "gpsr-operator"]);

/** Disposición de un id de hallazgo; `undefined` si la app no lo conoce (una prueba impide que llegue a producción). */
export function classifyFinding(id: string): FindingDisposition | undefined {
  if (REGISTRATION.has(id) || /^vat-[A-Z]{2}$/.test(id) || /^pack-[A-Za-z_]+$/.test(id)) return "registration";
  if (id === "non-eu-seller") return "review";
  if (id === "stock-transfers") return "proposal";
  if (INFORMATIVE.has(id) || /-na$/.test(id)) return "informative";
  return undefined;
}

const LEVEL_RANK: Record<Level, number> = { identified: 3, possible: 2, review: 1, not_applicable: 0 };

/** Mercados del perfil que son de la UE: el código ISO o `OTHER_EU`. Reino Unido y `NON_EU` quedan fuera. */
function euTargets(markets: readonly string[], exclude?: string): string[] {
  const out: string[] = [];
  for (const m of markets) {
    const t = m === "OTHER_EU" ? "OTHER_EU" : isEu27(m) ? m : null;
    if (t && t !== exclude && !out.includes(t)) out.push(t);
  }
  return out;
}

/** País del sufijo de `pack-*`: `pack-es` y compañía van en minúscula, las plantillas `pack-{M}` en mayúscula. */
function packCountry(id: string): string {
  const s = id.slice("pack-".length);
  return s === "OTHER_EU" ? s : s.toUpperCase();
}

/**
 * Requisitos de registro que se derivan de los hallazgos. `markets` son los mercados del perfil (`Answers.markets`):
 * hacen falta para `ppwr-ar`, `weee` y `batt`, que se piden por mercado. Los hallazgos `not_applicable` no generan nada.
 * Requisitos repetidos (mismo país, tipo, flujo y representación) se funden con el nivel más alto.
 */
export function requirementsFromFindings(f: readonly Finding[], ctx: { establishmentCountry: string; markets: readonly string[] }): Requirement[] {
  const est = normaliseCountry(ctx.establishmentCountry);
  const estEu = isEu27(est);
  const out: Requirement[] = [];
  const add = (finding: Finding, r: Omit<Requirement, "findingId" | "level" | "service" | "link">) => {
    const req: Requirement = { findingId: finding.id, level: finding.level, ...r };
    if (finding.service) req.service = finding.service;
    if (finding.link) req.link = finding.link;
    out.push(req);
  };
  for (const x of f) {
    if (x.level === "not_applicable" || classifyFinding(x.id) !== "registration") continue;
    const id = x.id;
    if (id === "vat-es") add(x, { country: "ES", kind: "vat" });
    else if (id === "vat-gb") add(x, { country: "GB", kind: "vat" });
    else if (id === "vat-other") add(x, { country: "OTHER_EU", kind: "vat" });
    else if (/^vat-[A-Z]{2}$/.test(id)) add(x, { country: id.slice(4), kind: "vat" });
    else if (id === "oss") add(x, { country: estEu ? est : "EU", kind: "oss_union" });
    else if (id === "rep-es") add(x, { country: "ES", kind: "vat", needsRepresentative: true });
    else if (id === "ioss") add(x, estEu ? { country: est, kind: "ioss" } : { country: "EU", kind: "ioss", notes: ["ioss_intermediary_not_offered"] });
    else if (id === "eori") {
      if (estEu) add(x, { country: est, kind: "eori" });
      add(x, { country: "GB", kind: "eori" });
    } else if (id.startsWith("pack-")) add(x, { country: packCountry(id), kind: "epr", stream: "packaging" });
    else if (id === "ppwr-ar") for (const m of euTargets(ctx.markets, est)) add(x, { country: m, kind: "epr", stream: "packaging", needsRepresentative: true });
    else if (id === "weee" || id === "batt") {
      const stream: EprStream = id === "weee" ? "weee" : "batteries";
      for (const m of euTargets(ctx.markets))
        add(x, m === est ? { country: m, kind: "epr", stream } : { country: m, kind: "epr", stream, notes: ["epr_rep_not_offered_directly"] });
    } else if (id === "textile") {
      if (x.level === "identified") add(x, { country: "FR", kind: "epr", stream: "textiles" });
    } else if (id === "gpsr-operator") add(x, { country: "EU", kind: "gpsr_rp" });
  }
  // Fusión: misma clave, nivel más alto; a igualdad, el primero.
  const byKey = new Map<string, Requirement>();
  for (const r of out) {
    const key = `${r.country}|${r.kind}|${r.stream ?? ""}|${r.needsRepresentative ? 1 : 0}`;
    const prev = byKey.get(key);
    if (!prev || LEVEL_RANK[r.level] > LEVEL_RANK[prev.level]) byKey.set(key, r);
  }
  return [...byKey.values()];
}

/**
 * Hallazgos que no generan registro: revisión, informativos, propuestas y, si los hubiera, ids desconocidos. `textile` deja
 * siempre una revisión de los demás mercados (la EPR textil se está implantando), también cuando genera el registro francés.
 */
export function findingItems(f: readonly Finding[]): FindingItem[] {
  const out: FindingItem[] = [];
  for (const x of f) {
    const d = classifyFinding(x.id);
    const textileReview = x.id === "textile" && x.level !== "not_applicable";
    if (d === "registration" && !textileReview) continue;
    const item: FindingItem = { findingId: x.id, level: x.level, disposition: textileReview ? "review" : (d ?? "unknown") };
    if (x.id === "non-eu-seller" || textileReview) item.country = "EU";
    if (x.id === "stock-transfers") item.proposal = { intraEuOperations: true };
    if (x.service) item.service = x.service;
    if (x.link) item.link = x.link;
    out.push(item);
  }
  return out;
}

/** Requisitos y mercados de la entidad (`null` = perfil incompleto). Lo usa `countryStatuses`; útil para las pantallas. */
export function planForEntity(entity: Pick<EntitySnapshot, "country_of_establishment" | "compliance_profile">): StatusPlan {
  const e = normEntity(entity);
  const answers = answersForEntity(e);
  if (!answers) return null;
  return {
    requirements: requirementsFromFindings(evaluateAll(answers), { establishmentCountry: e.country_of_establishment, markets: answers.markets }),
    markets: answers.markets,
    stockMarkets: answers.stockMarkets,
  };
}

/* ---------- Calendario personal (§4.5) ---------- */

const granted = (r: RegistrationSnapshot) => r.status === "granted";
const findReg = (regs: readonly RegistrationSnapshot[], country: string, kinds: readonly RegistrationKind[]) =>
  regs.find((r) => r.country === country && kinds.includes(r.kind) && granted(r));

/**
 * Entrada de `calendar.ts` para la entidad. Solo modelos españoles (los de la AEAT). El 303 y el 390 solo para empresas no
 * establecidas en España con IVA español (D-044: nada del 303 nacional de las establecidas). El 349 e Intrastat españoles
 * exigen IVA español (establecida en España o registro (ES, vat) concedido): una empresa alemana sin NIF-IVA español los
 * presenta en Alemania, no aquí (desviación de §4.5, anotada en APP-DESIGN y LEGAL-REVIEW).
 */
export function calendarInputFor(entity: EntitySnapshot, registrations: readonly RegistrationSnapshot[]): CalendarInput {
  const e = normEntity(entity);
  const regs = registrations.map(normReg);
  const estES = e.country_of_establishment === "ES";
  const esVat = !!findReg(regs, "ES", ["vat"]);
  const spanishVat = estES || esVat;
  return {
    esVatNonResident: !estES && esVat,
    oss: !!findReg(regs, "ES", ["oss_union", "oss_non_union"]),
    ioss: !!findReg(regs, "ES", ["ioss"]),
    intraEu: spanishVat && e.intra_eu_operations === true,
    intrastat: spanishVat && e.intrastat_obliged === true,
  };
}

/** Último día del periodo de una clave (`303-2027-1` → 2027-03-31; `ioss-2027-2` → 2027-02-28; `390-2026` → 2026-12-31). */
function periodEnd(key: string): number | null {
  const m = /^([a-z0-9]+)-(\d{4})(?:-(\d{1,2}))?$/.exec(key);
  if (!m) return null;
  const y = Number(m[2]);
  if (m[3] === undefined) return Date.UTC(y, 11, 31);
  const n = Number(m[3]);
  const monthly = m[1] === "ioss" || m[1] === "intrastat";
  const lastMonth = monthly ? n : n * 3;
  return Date.UTC(y, lastMonth, 0);
}

/** Primer día del trimestre que contiene `t` (el propio `t` si ya es el primer día de un trimestre). */
const quarterStartOf = (t: number) => {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), Math.floor(d.getUTCMonth() / 3) * 3, 1);
};

/**
 * Desde cuándo aplica cada prefijo, según el registro español que lo origina. OSS: `granted_on` se lee como fecha de efecto y
 * se parte del trimestre que la contiene, sea o no su primer día. Por la regla general (art. 57 quinquies del Reglamento de
 * Ejecución (UE) 282/2011) un registro con efecto a mitad de trimestre solo obligaría desde el siguiente; se incluye el
 * trimestre en curso por el lado seguro (un plazo de más se marca «no aplica», uno oculto no se ve) hasta que lo confirme la
 * revisión jurídica (docs/LEGAL-REVIEW.md). IOSS y el resto: desde la concesión.
 */
function startFor(prefix: string, e: EntitySnapshot, regs: readonly RegistrationSnapshot[]): number | null {
  const g = (kinds: RegistrationKind[]) => parseDate(findReg(regs, "ES", kinds)?.granted_on);
  switch (prefix) {
    case "303":
    case "390":
      return g(["vat"]);
    case "oss": {
      const start = g(["oss_union", "oss_non_union"]);
      return start === null ? null : quarterStartOf(start);
    }
    case "ioss":
      return g(["ioss"]);
    default:
      return e.country_of_establishment === "ES" ? null : g(["vat"]);
  }
}

/**
 * Plazos españoles que vencen en `year`, con su estado para la entidad y los títulos en `lang` (inglés por defecto). Se quitan
 * los de periodos que terminaron antes de que aplicara el registro que los origina (`startFor`). Las claves son las de
 * `calendar.ts` (contrato con `deadline_marks`).
 */
export function personalCalendar(
  year: number,
  entity: EntitySnapshot,
  registrations: readonly RegistrationSnapshot[],
  marks: readonly DeadlineMarkSnapshot[],
  today: string,
  lang: Lang = DEFAULT_LANG,
): PersonalDeadline[] {
  const t = requireToday(today);
  const e = normEntity(entity);
  const regs = registrations.map(normReg);
  const marked = new Map(marks.map((m) => [m.deadline_key, m.state]));
  const out: PersonalDeadline[] = [];
  for (const d of buildCalendar(year, calendarInputFor(e, regs))) {
    const start = startFor(d.key.split("-")[0], e, regs);
    const end = periodEnd(d.key);
    if (start !== null && end !== null && end < start) continue;
    const daysLeft = daysFrom(t, parseDate(d.date)!);
    const mark = marked.get(d.key);
    const state: PersonalDeadlineState = mark
      ? mark
      : daysLeft < 0
        ? "overdue_unconfirmed"
        : daysLeft <= DEADLINE_SOON_DAYS
          ? "due_soon"
          : "upcoming";
    const { key, date, model, title, period } = localiseDeadline(d, lang);
    out.push({ key, date, model, title, period, country: "ES", state, daysLeft });
  }
  return out;
}

/* ---------- Umbral OSS (§4.6) ---------- */

/** Registro OSS de la Unión solicitado, en trámite o concedido: con él no se avisa del umbral. */
const hasOss = (regs: readonly RegistrationSnapshot[]) =>
  regs.some((r) => r.kind === "oss_union" && (r.status === "granted" || r.status === "requested" || r.status === "in_progress"));

const WARNING_ORDER: readonly ThresholdWarning[] = [
  "stock_in_other_states",
  "previous_year_missing",
  "annual_and_monthly_mixed",
  "manual_and_csv_same_period",
  "future_rows_ignored",
  "invalid_rows_ignored",
];

/** Irlanda del Norte: sigue en el territorio del IVA de la UE para las entregas de bienes (Protocolo/Marco de Windsor). */
const NORTHERN_IRELAND = "XI";
/**
 * Destino de una venta para el umbral de 10.000 EUR: EL → GR; Mónaco cuenta como Francia (art. 7 de la Directiva 2006/112/CE);
 * XI se conserva y cuenta como destino de la UE. Pendiente de revisión jurídica: docs/LEGAL-REVIEW.md.
 */
const ossDestination = (code: string): string => {
  const c = normaliseCountry(code);
  return c === "MC" ? "FR" : c;
};

/**
 * Contador del umbral de 10.000 € (art. 73 LIVA; art. 59 quater de la Directiva 2006/112/CE): ventas a distancia a
 * consumidores de otros Estados de la UE del año en curso y del anterior. Solo para establecidos en la UE. No cuentan las
 * ventas al propio país ni fuera de la UE; las B2B y las del proveedor presunto no llegan a `oss_sales` (las excluye la
 * importación). Un total anual (`month = null`) sustituye a las filas mensuales del mismo país, año y origen.
 */
export function ossThreshold(input: ThresholdInput): ThresholdStatus {
  const t = requireToday(input.today);
  const now = new Date(t);
  const Y = now.getUTCFullYear();
  const M = now.getUTCMonth() + 1;
  const entity = normEntity(input.entity);
  const est = entity.country_of_establishment;
  const lang = input.lang ?? DEFAULT_LANG;
  const text = statusCatalog(lang);
  const liva = { label: text.thresholdSources.liva, url: OSS_THRESHOLD_SOURCE_URLS.liva };
  const directive = { label: text.thresholdSources.directive, url: OSS_THRESHOLD_SOURCE_URLS.directive };
  const warnings = new Set<ThresholdWarning>();
  const zero = (): ExcludedCents => ({ ownCountry: 0, outsideEu: 0 });
  const base = {
    estimate: true as const,
    lang,
    year: Y,
    thresholdCents: OSS_THRESHOLD_CENTS,
    hasOssRegistration: hasOss(input.registrations.map(normReg)),
    note: text.notes.oss,
    sources: est === "ES" ? [liva, directive] : [directive, liva],
    versions: versions(),
  };
  if (!isEu27(est)) {
    return {
      ...base,
      state: "not_applicable",
      currentYearCents: 0,
      previousYearCents: 0,
      percent: 0,
      byDestination: [],
      excludedCents: { currentYear: zero(), previousYear: zero() },
      warnings: [],
      message: text.thresholdMessage("not_applicable", { year: Y, percent: 0 }),
    };
  }

  const answers = answersForEntity(entity);
  if (answers && answers.stockMarkets.some((m) => m === "OTHER_EU" || (isEu27(m) && m !== est))) warnings.add("stock_in_other_states");

  const excluded = { currentYear: zero(), previousYear: zero() };
  // (año|destino|origen) → { anual, mensual[1..12] }
  const groups = new Map<string, { year: number; dest: string; source: OssSaleSource; annual: number | null; monthly: number[] }>();
  let previousYearRows = 0;
  for (const raw of input.sales) {
    // `entered` es el país tal como se introdujo (MC sigue siendo MC) y agrupa; `dest` (MC → FR) solo sirve para el propio país y los totales por destino.
    const entered = typeof raw.destination_country === "string" ? normaliseCountry(raw.destination_country) : "";
    const dest = ossDestination(entered);
    const valid =
      Number.isInteger(raw.year) &&
      (raw.month === null || (Number.isInteger(raw.month) && raw.month >= 1 && raw.month <= 12)) &&
      Number.isSafeInteger(raw.net_amount_cents) &&
      raw.net_amount_cents >= 0 &&
      isIsoCountry(entered) &&
      (raw.source === "manual" || raw.source === "csv_generic");
    if (!valid) {
      warnings.add("invalid_rows_ignored");
      continue;
    }
    if (raw.year > Y || (raw.year === Y && raw.month !== null && raw.month > M)) {
      warnings.add("future_rows_ignored");
      continue;
    }
    if (raw.year < Y - 1) continue;
    if (raw.year === Y - 1) previousYearRows++;
    const ex = raw.year === Y ? excluded.currentYear : excluded.previousYear;
    if (dest === est) {
      ex.ownCountry += raw.net_amount_cents;
      continue;
    }
    if (!isEu27(dest) && dest !== NORTHERN_IRELAND) {
      ex.outsideEu += raw.net_amount_cents;
      continue;
    }
    const key = `${raw.year}|${entered}|${raw.source}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { year: raw.year, dest, source: raw.source, annual: null, monthly: new Array(13).fill(0) }));
    if (raw.month === null) g.annual = (g.annual ?? 0) + raw.net_amount_cents;
    else g.monthly[raw.month] += raw.net_amount_cents;
  }
  if (previousYearRows === 0) warnings.add("previous_year_missing");

  let current = 0;
  let previous = 0;
  let currentHasAnnual = false;
  const cumulativeByMonth = new Array(13).fill(0);
  const byDest = new Map<string, number>();
  const sourcesPerYearDest = new Map<string, Set<OssSaleSource>>();
  for (const g of groups.values()) {
    const monthlySum = g.monthly.reduce((a, b) => a + b, 0);
    if (g.annual !== null && monthlySum > 0) warnings.add("annual_and_monthly_mixed");
    const total = g.annual ?? monthlySum;
    if (total === 0) continue;
    const yd = `${g.year}|${g.dest}`;
    const set = sourcesPerYearDest.get(yd) ?? new Set<OssSaleSource>();
    set.add(g.source);
    sourcesPerYearDest.set(yd, set);
    if (g.year === Y) {
      current += total;
      byDest.set(g.dest, (byDest.get(g.dest) ?? 0) + total);
      if (g.annual !== null) currentHasAnnual = true;
      else for (let m = 1; m <= 12; m++) cumulativeByMonth[m] += g.monthly[m];
    } else previous += total;
  }
  for (const s of sourcesPerYearDest.values()) if (s.size > 1) warnings.add("manual_and_csv_same_period");

  let crossedInMonth: number | undefined;
  if (current > OSS_THRESHOLD_CENTS && !currentHasAnnual) {
    let acc = 0;
    for (let m = 1; m <= 12 && crossedInMonth === undefined; m++) {
      acc += cumulativeByMonth[m];
      if (acc > OSS_THRESHOLD_CENTS) crossedInMonth = m;
    }
  }

  const percent = Math.floor((current * 100) / OSS_THRESHOLD_CENTS);
  const state: ThresholdState =
    previous > OSS_THRESHOLD_CENTS
      ? "exceeded_previous_year"
      : current > OSS_THRESHOLD_CENTS
        ? "exceeded_current_year"
        : current * 100 >= OSS_THRESHOLD_CENTS * OSS_NEAR_PERCENT
          ? "near"
          : "below";

  const status: ThresholdStatus = {
    ...base,
    state,
    currentYearCents: current,
    previousYearCents: previous,
    percent,
    byDestination: [...byDest.entries()].map(([country, cents]) => ({ country, cents })).sort((a, b) => b.cents - a.cents || compareCountries(a.country, b.country, lang)),
    excludedCents: excluded,
    warnings: WARNING_ORDER.filter((w) => warnings.has(w)),
    message: text.thresholdMessage(state, { year: Y, percent, month: state === "exceeded_current_year" ? crossedInMonth : undefined }),
  };
  if (state === "exceeded_current_year" && crossedInMonth !== undefined) status.crossedInMonth = crossedInMonth;
  return status;
}

/* ---------- Semáforo por país (§4.4) ---------- */

const expired = (r: RegistrationSnapshot, t: number) => {
  const v = parseDate(r.valid_until);
  return r.status === "granted" && v !== null && v < t;
};

/** Orden de preferencia entre registros candidatos: un concedido vencido queda por debajo de uno solicitado. */
function rankOf(r: RegistrationSnapshot, t: number): number {
  switch (r.status) {
    case "granted":
      return expired(r, t) ? 3.5 : 7;
    case "not_required":
      return 6;
    case "in_progress":
      return 5;
    case "requested":
      return 4;
    case "planned":
      return 3;
    case "suspended":
      return 2;
    case "deregistered":
      return 1;
  }
}

function countryMatches(reqCountry: string, regCountry: string): boolean {
  if (reqCountry === "EU") return isEu27(regCountry);
  if (reqCountry === "OTHER_EU") return isEu27(regCountry) && !MARKET_CODES.has(regCountry);
  return reqCountry === regCountry;
}

function registrationFor(req: Requirement, regs: readonly RegistrationSnapshot[], t: number): RegistrationSnapshot | undefined {
  let best: RegistrationSnapshot | undefined;
  for (const r of regs) {
    if (r.kind !== req.kind || (req.kind === "epr" && r.stream !== req.stream) || !countryMatches(req.country, r.country)) continue;
    // Desempate estable e independiente del idioma: por código de país.
    if (!best || rankOf(r, t) > rankOf(best, t) || (rankOf(r, t) === rankOf(best, t) && r.country < best.country)) best = r;
  }
  return best;
}

/**
 * NIF-IVA español por su forma (sin dígito de control): prefijo `ES` opcional y NIF de persona física (8 cifras y letra), NIE
 * (X/Y/Z, 7 cifras y letra) o persona jurídica (letra, 7 cifras y cifra o letra). Se ignoran espacios, guiones y puntos.
 */
export function isSpanishVatNumber(v: string | null | undefined): boolean {
  if (typeof v !== "string") return false;
  const s = v.toUpperCase().replace(/[\s.-]/g, "").replace(/^ES/, "");
  return /^([0-9]{8}[A-Z]|[XYZ][0-9]{7}[A-Z]|[A-HJNP-SUVW][0-9]{7}[0-9A-J])$/.test(s);
}

/**
 * NIF-IVA de la ficha con el prefijo del país de establecimiento (el de IVA, no el ISO: `EL` para Grecia): `DE` + 2 a 12 caracteres
 * alfanuméricos. Solo comprueba la forma, sin dígito de control ni VIES. Se ignoran espacios, guiones y puntos.
 */
function hasVatPrefixOf(country: string, v: string | null | undefined): boolean {
  if (typeof v !== "string") return false;
  const prefix = country === "GR" ? "EL" : country;
  return new RegExp("^" + prefix + "[A-Z0-9]{2,12}$").test(v.toUpperCase().replace(/[\s.-]/g, ""));
}

/**
 * Empresa establecida en un Estado de la UE con su NIF-IVA en la ficha: el IVA de ese país está cubierto aunque no haya fila de
 * registro. España acepta además la forma del NIF sin prefijo (`isSpanishVatNumber`); los demás exigen su prefijo.
 */
function entityVatCoversEstablishment(entity: EntitySnapshot, country: string): boolean {
  const est = normaliseCountry(entity.country_of_establishment);
  if (!isEu27(est) || country !== est) return false;
  return est === "ES" ? isSpanishVatNumber(entity.vat_number) : hasVatPrefixOf(est, entity.vat_number);
}

type Assessment = { satisfied: RequirementStatus["satisfied"]; reason?: StatusReason; via?: RequirementStatus["via"] };

function assess(req: Requirement, reg: RegistrationSnapshot | undefined, t: number, entity: EntitySnapshot): Assessment {
  const sev: ReasonSeverity = req.level === "identified" ? "red" : "amber";
  const missing = (): StatusReason =>
    req.level === "identified" ? { code: "missing_identified", ref: req.findingId, severity: "red" } : { code: "missing_possible", ref: req.findingId, severity: "amber" };
  if (!reg) {
    // Empresa de la UE con el NIF-IVA de su país de establecimiento en la ficha: ese IVA está cubierto aunque no haya fila de
    // registro (D4/D5 la proponen). Solo sin fila: una fila (país, vat) en cualquier estado (planificada, suspendida, baja…) manda sobre la ficha.
    if (req.kind === "vat" && !req.needsRepresentative && entityVatCoversEstablishment(entity, req.country)) return { satisfied: true, via: "entity_vat_number" };
    return { satisfied: false, reason: missing() };
  }
  switch (reg.status) {
    case "not_required":
      return { satisfied: "user_says_not_required" };
    case "granted":
      if (expired(reg, t)) return { satisfied: false, reason: { code: "registration_expired", ref: reg.id, severity: "red" } };
      if (req.needsRepresentative && reg.representative === "none") return { satisfied: false, reason: { code: "representative_missing", ref: reg.id, severity: sev } };
      return { satisfied: true };
    case "requested":
    case "in_progress":
      return { satisfied: false, reason: { code: "pending_registration", ref: reg.id, severity: "amber" } };
    default:
      return { satisfied: false, reason: missing() };
  }
}

const REASON_ORDER: readonly StatusReasonCode[] = [
  "missing_identified",
  "registration_expired",
  "representative_missing",
  "document_expired",
  "missing_possible",
  "pending_registration",
  "document_expiring",
  "deadline_unconfirmed",
  "deadline_soon",
  "threshold_exceeded_without_oss",
  "threshold_near",
  "profile_incomplete",
];
const SEVERITY_RANK: Record<ReasonSeverity, number> = { red: 0, amber: 1, grey: 2 };
const KIND_ORDER: readonly RegistrationKind[] = ["vat", "oss_union", "oss_non_union", "ioss", "eori", "epr", "gpsr_rp"];
const STREAM_ORDER: readonly EprStream[] = ["packaging", "weee", "batteries", "textiles", "other"];

/**
 * Motivos que se mantienen en las filas no seguidas (`tracked: false`): el aviso de perfil incompleto (con una empresa de
 * fuera de la UE sin mercados, es la única fila) y la caducidad de los documentos que ha subido el cliente, en especial
 * mandatos y poderes. El resto (requisitos, plazos, registros) no se evalúa fuera de la UE y del Reino Unido.
 */
const UNTRACKED_REASONS: ReadonlySet<StatusReasonCode> = new Set(["profile_incomplete", "document_expired", "document_expiring"]);

/** Documentos de representación: su caducidad es roja (§4.4: «un mandato o poder de una representación caducado»). */
const REPRESENTATION_DOCS: ReadonlySet<DocumentCategory> = new Set(["mandate", "power_of_attorney"]);

/** Perfil ya resuelto: requisitos y mercados. `null` = perfil incompleto. */
export type StatusPlan = { requirements: readonly Requirement[]; markets: readonly string[]; stockMarkets: readonly string[] } | null;

/** Estado por país a partir del perfil, los registros, documentos, marcas de plazos y el umbral OSS. */
export function countryStatuses(input: StatusInput): CountryStatus[] {
  return statusesFromPlan(input, planForEntity(input.entity));
}

type Row = { reasons: StatusReason[]; requirements: RequirementStatus[]; registrations: RegistrationSnapshot[]; overdue: { ref: string; date: string }[]; nextDeadline?: Deadline };

/**
 * Núcleo del semáforo con los requisitos ya calculados (lo usa `countryStatuses`; separado para probar el criterio de estado
 * sin depender del motor).
 */
export function statusesFromPlan(input: StatusInput, plan: StatusPlan): CountryStatus[] {
  const t = requireToday(input.today);
  const lang = input.lang ?? DEFAULT_LANG;
  const entity = normEntity(input.entity);
  const est = entity.country_of_establishment;
  const validEst = isIsoCountry(est);
  const regs = input.registrations.map(normReg);
  const rows = new Map<string, Row>();
  const row = (c: string) => {
    let r = rows.get(c);
    if (!r) rows.set(c, (r = { reasons: [], requirements: [], registrations: [], overdue: [] }));
    return r;
  };

  if (validEst) row(est);
  if (plan) for (const m of [...plan.markets, ...plan.stockMarkets]) row(m === "OTHER_EU" || m === "NON_EU" || isIsoCountry(m) ? m : "NON_EU");
  for (const r of regs) row(r.country).registrations.push(r);

  // Registros concedidos con validez vencida: rojo en su país.
  for (const r of regs) if (expired(r, t)) row(r.country).reasons.push({ code: "registration_expired", ref: r.id, severity: "red" });

  // Requisitos. Si el registro que se toma está en otra fila (UE, «otros países»), el motivo va también a la del requisito.
  const th = input.threshold;
  // OSS posible y ventas por debajo del umbral (sin llegar al 80 %): informativo, no ámbar. Solo si el dato es fiable: hay
  // ventas que cuentan este año, consta el año anterior y no hay stock en otros Estados (el umbral no aplicaría).
  const belowWithData =
    th?.state === "below" &&
    th.currentYearCents > 0 &&
    !th.warnings.includes("previous_year_missing") &&
    !th.warnings.includes("stock_in_other_states");
  for (const req of plan?.requirements ?? []) {
    const reg = registrationFor(req, regs, t);
    const a = assess(req, reg, t, entity);
    const target = row(req.country);
    const entry: RequirementStatus = { req, satisfied: a.satisfied };
    if (reg) entry.registration = reg;
    if (a.via) entry.via = a.via;
    let reason = a.reason;
    if (reason?.code === "missing_possible" && req.kind === "oss_union" && req.level === "possible" && belowWithData) {
      entry.info = "below_threshold";
      reason = undefined;
    }
    target.requirements.push(entry);
    if (reg && (req.country === "EU" || req.country === "OTHER_EU") && !target.registrations.includes(reg)) target.registrations.push(reg);
    if (reason) target.reasons.push(reason);
  }

  // Documentos con caducidad. Uno caducado no cuenta si hay otro posterior de la misma categoría y el mismo ámbito.
  const docs = (input.documents ?? []).map((d) => (d.country && normaliseCountry(d.country) !== d.country ? { ...d, country: normaliseCountry(d.country) } : d));
  const regCountry = new Map(regs.map((r) => [r.id, r.country]));
  const scopeOf = (d: DocumentSnapshot) => (d.registration_id ? `r:${d.registration_id}` : d.country ? `c:${d.country}` : null);
  for (const d of docs) {
    const exp = parseDate(d.expires_on);
    const country = d.country ?? (d.registration_id ? regCountry.get(d.registration_id) : undefined);
    if (exp === null || !country) continue;
    const left = daysFrom(t, exp);
    if (left < 0) {
      const superseded = docs.some((o) => o !== d && o.category === d.category && scopeOf(o) === scopeOf(d) && (parseDate(o.expires_on) ?? -Infinity) > exp);
      if (!superseded) row(country).reasons.push({ code: "document_expired", ref: d.id, severity: REPRESENTATION_DOCS.has(d.category) ? "red" : "amber" });
    } else if (left <= DOCUMENT_EXPIRING_DAYS) row(country).reasons.push({ code: "document_expiring", ref: d.id, severity: "amber" });
  }

  // Ventana de vencidos: desde el más tardío de (hoy − OVERDUE_LOOKBACK_DAYS, alta de la entidad).
  const created = parseMadridDay(entity.created_at);
  const windowStart = Math.max(t - OVERDUE_LOOKBACK_DAYS * DAY_MS, created ?? -Infinity);

  // Plazos españoles: año anterior, actual y siguiente (para los vencimientos de enero vistos desde diciembre).
  const Y = new Date(t).getUTCFullYear();
  const marks = input.deadlineMarks ?? [];
  const deadlines = [Y - 1, Y, Y + 1].flatMap((y) => personalCalendar(y, entity, regs, marks, input.today, lang));
  if (deadlines.length) {
    const es = row("ES");
    for (const d of deadlines) {
      if (d.state === "due_soon") es.reasons.push({ code: "deadline_soon", ref: d.key, severity: "amber" });
      else if (d.state === "overdue_unconfirmed" && parseDate(d.date)! >= windowStart) es.overdue.push({ ref: d.key, date: d.date });
    }
    const next = deadlines.filter((d) => d.state === "due_soon" || d.state === "upcoming").sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))[0];
    if (next) es.nextDeadline = { key: next.key, date: next.date, model: next.model, title: next.title, period: next.period };
  }

  // Recordatorios propios con país.
  for (const c of input.customDeadlines ?? []) {
    const due = parseDate(c.due_on);
    if (c.done_at || due === null || !c.country) continue;
    const country = normaliseCountry(c.country);
    const left = daysFrom(t, due);
    if (left >= 0 && left <= DEADLINE_SOON_DAYS) row(country).reasons.push({ code: "deadline_soon", ref: c.id, severity: "amber" });
    else if (left < 0 && due >= windowStart) row(country).overdue.push({ ref: c.id, date: c.due_on });
  }

  // Vencidos sin confirmar: un único motivo por fila, con el número y el más reciente como referencia.
  for (const r of rows.values()) {
    if (!r.overdue.length) continue;
    const latest = [...r.overdue].sort((a, b) => b.date.localeCompare(a.date) || a.ref.localeCompare(b.ref))[0];
    r.reasons.push({ code: "deadline_unconfirmed", ref: latest.ref, severity: "amber", count: r.overdue.length });
  }

  // Umbral OSS: en el país de establecimiento, solo si no hay registro OSS.
  if (th && !th.hasOssRegistration && validEst) {
    if (th.state === "near") row(est).reasons.push({ code: "threshold_near", severity: "amber" });
    else if (th.state === "exceeded_current_year" || th.state === "exceeded_previous_year") row(est).reasons.push({ code: "threshold_exceeded_without_oss", severity: "amber" });
  }

  if (!plan) for (const r of rows.values()) r.reasons.push({ code: "profile_incomplete", severity: "grey" });

  const out: CountryStatus[] = [];
  for (const [country, r] of rows) {
    const tracked = isTrackedCountry(country);
    const reasons = dedupeReasons(tracked ? r.reasons : r.reasons.filter((x) => UNTRACKED_REASONS.has(x.code)));
    const covered = r.requirements.some((x) => x.satisfied !== false) || r.registrations.some((x) => x.status === "granted" && !expired(x, t));
    const light: CountryLight = reasons.some((x) => x.severity === "red")
      ? "red"
      : reasons.some((x) => x.severity === "amber")
        ? "amber"
        : !tracked || !plan
          ? "grey"
          : covered
            ? "green"
            : "grey";
    const status: CountryStatus = {
      country,
      light,
      reasons,
      requirements: r.requirements.sort(
        (a, b) =>
          LEVEL_RANK[b.req.level] - LEVEL_RANK[a.req.level] ||
          KIND_ORDER.indexOf(a.req.kind) - KIND_ORDER.indexOf(b.req.kind) ||
          (a.req.stream ? STREAM_ORDER.indexOf(a.req.stream) : -1) - (b.req.stream ? STREAM_ORDER.indexOf(b.req.stream) : -1) ||
          Number(!!a.req.needsRepresentative) - Number(!!b.req.needsRepresentative),
      ),
      registrations: r.registrations,
      tracked,
    };
    if (r.nextDeadline) status.nextDeadline = r.nextDeadline;
    out.push(status);
  }
  // Primero las filas seguidas (el establecimiento delante); al final, las no seguidas.
  const group = (s: CountryStatus) => (!s.tracked ? 2 : s.country === est ? 0 : 1);
  return out.sort((a, b) => group(a) - group(b) || compareCountries(a.country, b.country, lang));
}

function dedupeReasons(list: StatusReason[]): StatusReason[] {
  const seen = new Set<string>();
  const out: StatusReason[] = [];
  for (const r of list) {
    const k = `${r.code}|${r.ref ?? ""}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out.sort(
    (a, b) =>
      SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] ||
      REASON_ORDER.indexOf(a.code) - REASON_ORDER.indexOf(b.code) ||
      (a.ref ?? "").localeCompare(b.ref ?? ""),
  );
}
