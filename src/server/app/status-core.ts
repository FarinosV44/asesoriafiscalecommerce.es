import { compareCountries, isIsoCountry, normaliseCountry } from "@/rules/countries";
import { DOCUMENT_CATEGORIES, EPR_STREAMS, MANAGED_BY, REGISTRATION_KINDS, REGISTRATION_STATUSES, REPRESENTATIVES, type EprStream, type ManagedBy, type RegistrationKind, type RegistrationStatus, type Representative } from "@/rules/registrations";
import {
  DEADLINE_KEY_PATTERN,
  answersForEntity,
  countryStatuses,
  ossThreshold,
  personalCalendar,
  versions,
  type CountryStatus,
  type CustomDeadlineSnapshot,
  type DeadlineMarkSnapshot,
  type DocumentSnapshot,
  type EntitySnapshot,
  type Lang,
  type OssSaleRow,
  type RegistrationSnapshot,
  type ThresholdStatus,
  type Versions,
} from "@/rules/status";
import type { EntityDetail } from "./entity";
import type { EntityRef } from "./entity-core";

/**
 * Lógica de la pantalla de Inicio y de Países y registros (unidad D5): convierte las filas de la base de datos en las entradas de
 * `src/rules/status.ts` (D2) y compone el resultado que pinta la interfaz. Pura: sin Next ni Supabase, con `today` inyectado
 * (en el servidor, `todayInMadrid`). El criterio (semáforo, calendario, umbral) NO se redefine aquí: lo calcula el módulo de D2.
 * El resultado es una estimación según los datos introducidos, no una declaración (docs/APP-DESIGN.md §4.7).
 */

/** Ventana de «próximos plazos» de Inicio (docs/APP-DESIGN.md §1.2). */
export const UPCOMING_DAYS = 45;

/** Motivos que se enseñan en cada tarjeta de país (los más graves primero: `reasons` ya viene ordenado por gravedad). */
export const REASONS_ON_CARD = 3;

/**
 * La pantalla del contador de ventas (D7) aún no existe. Hasta que exista, Inicio no enlaza a `/app/ventas/`. D7 pone esta constante
 * a `true`; una prueba exige entonces que la página esté (mismo patrón que `PLAN_TAB_ENABLED`).
 */
export const SALES_ROUTE_READY = false;

/* ---------- Filas de la base de datos → entradas de status.ts (se descartan las malformadas) ---------- */

type Row = Record<string, unknown>;
const rowsOf = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => !!x && typeof x === "object") : []);
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);
const strOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);

export function registrationSnapshots(data: unknown): RegistrationSnapshot[] {
  const out: RegistrationSnapshot[] = [];
  for (const r of rowsOf(data)) {
    if (typeof r.id !== "string" || typeof r.country !== "string" || !isIsoCountry(r.country)) continue;
    if (!isOneOf(REGISTRATION_KINDS, r.kind) || !isOneOf(REGISTRATION_STATUSES, r.status) || !isOneOf(REPRESENTATIVES, r.representative)) continue;
    const stream = r.stream == null ? null : isOneOf(EPR_STREAMS, r.stream) ? r.stream : undefined;
    if (stream === undefined) continue;
    out.push({ id: r.id, country: r.country, kind: r.kind, stream, status: r.status, granted_on: strOrNull(r.granted_on), valid_until: strOrNull(r.valid_until), representative: r.representative });
  }
  return out;
}

export function markSnapshots(data: unknown): DeadlineMarkSnapshot[] {
  const out: DeadlineMarkSnapshot[] = [];
  for (const r of rowsOf(data)) if (typeof r.deadline_key === "string" && DEADLINE_KEY_PATTERN.test(r.deadline_key) && (r.state === "filed" || r.state === "not_applicable")) out.push({ deadline_key: r.deadline_key, state: r.state });
  return out;
}

export type CustomDeadline = CustomDeadlineSnapshot & { title: string };

export function customDeadlines(data: unknown): CustomDeadline[] {
  const out: CustomDeadline[] = [];
  for (const r of rowsOf(data)) {
    if (typeof r.id !== "string" || typeof r.due_on !== "string" || typeof r.title !== "string") continue;
    out.push({ id: r.id, due_on: r.due_on, title: r.title, country: strOrNull(r.country), done_at: strOrNull(r.done_at) });
  }
  return out;
}

export function ossSaleRows(data: unknown): OssSaleRow[] {
  const out: OssSaleRow[] = [];
  for (const r of rowsOf(data)) {
    if (typeof r.destination_country !== "string" || (r.source !== "manual" && r.source !== "csv_generic")) continue;
    const month = r.month == null ? null : Number(r.month);
    // PostgREST devuelve los bigint como número JSON; una cifra no válida la descarta `ossThreshold` con su aviso, no se redondea.
    out.push({ year: Number(r.year), month, destination_country: r.destination_country, net_amount_cents: Number(r.net_amount_cents), source: r.source });
  }
  return out;
}

export function documentSnapshots(data: unknown): DocumentSnapshot[] {
  const out: DocumentSnapshot[] = [];
  for (const r of rowsOf(data)) if (typeof r.id === "string" && isOneOf(DOCUMENT_CATEGORIES, r.category)) out.push({ id: r.id, category: r.category, country: strOrNull(r.country), registration_id: strOrNull(r.registration_id), expires_on: strOrNull(r.expires_on) });
  return out;
}

/** Fila de la lista de registros tal como la pinta «Países y registros». */
export interface RegistrationDisplay {
  id: string;
  country: string;
  kind: RegistrationKind;
  stream: EprStream | null;
  identifier: string | null;
  status: RegistrationStatus;
  notRequiredReason: string | null;
  requestedOn: string | null;
  grantedOn: string | null;
  validUntil: string | null;
  deregisteredOn: string | null;
  managedBy: ManagedBy;
  managedByName: string | null;
  representative: Representative;
  representativeName: string | null;
  notes: string | null;
  /** El cliente puede editarla y borrarla: la llevan él o un tercero, sin ECC (RLS de `country_registrations`). */
  editable: boolean;
  /** Concedido y con la validez vencida a `today`. */
  expired: boolean;
}

/** Filas de `country_registrations` → lista de pantalla, ordenada por país (según el idioma), tipo y flujo. Se descartan las malformadas. */
export function displayRegistrations(data: unknown, today: string, lang: Lang): RegistrationDisplay[] {
  const out: RegistrationDisplay[] = [];
  for (const r of rowsOf(data)) {
    if (typeof r.id !== "string" || typeof r.country !== "string" || !isIsoCountry(r.country)) continue;
    if (!isOneOf(REGISTRATION_KINDS, r.kind) || !isOneOf(REGISTRATION_STATUSES, r.status) || !isOneOf(MANAGED_BY, r.managed_by) || !isOneOf(REPRESENTATIVES, r.representative)) continue;
    const stream = r.stream == null ? null : isOneOf(EPR_STREAMS, r.stream) ? r.stream : undefined;
    if (stream === undefined) continue;
    const validUntil = strOrNull(r.valid_until);
    out.push({
      id: r.id,
      country: r.country,
      kind: r.kind,
      stream,
      identifier: strOrNull(r.identifier),
      status: r.status,
      notRequiredReason: strOrNull(r.not_required_reason),
      requestedOn: strOrNull(r.requested_on),
      grantedOn: strOrNull(r.granted_on),
      validUntil,
      deregisteredOn: strOrNull(r.deregistered_on),
      managedBy: r.managed_by,
      managedByName: strOrNull(r.managed_by_name),
      representative: r.representative,
      representativeName: strOrNull(r.representative_name),
      notes: strOrNull(r.notes),
      // Editable solo si la base de datos dejará escribir: filas del cliente o de terceros y SIN encargo vinculado (RLS oculta lo demás). Sin la columna, no.
      editable: (r.managed_by === "client" || r.managed_by === "third_party") && (r.representative === "none" || r.representative === "third_party") && r.engagement_id === null,
      expired: r.status === "granted" && validUntil !== null && validUntil < today,
    });
  }
  return out.sort((a, b) => compareCountries(a.country, b.country, lang) || REGISTRATION_KINDS.indexOf(a.kind) - REGISTRATION_KINDS.indexOf(b.kind) || (a.stream ? EPR_STREAMS.indexOf(a.stream) : -1) - (b.stream ? EPR_STREAMS.indexOf(b.stream) : -1) || a.id.localeCompare(b.id));
}

/** Datos de la empresa para `status.ts`. */
export function entitySnapshot(entity: Pick<EntityRef, "country" | "vatNumber" | "createdAt">, detail: Pick<EntityDetail, "complianceProfile" | "intraEuOperations" | "intrastatObliged">): EntitySnapshot {
  return {
    country_of_establishment: entity.country,
    compliance_profile: detail.complianceProfile,
    intra_eu_operations: detail.intraEuOperations,
    intrastat_obliged: detail.intrastatObliged,
    vat_number: entity.vatNumber,
    created_at: entity.createdAt || null,
  };
}

/* ---------- Vista ---------- */

export interface UpcomingDeadline {
  /** `Deadline.key` de `calendar.ts`, o el id del recordatorio propio. */
  id: string;
  source: "calendar" | "custom";
  /** AAAA-MM-DD. */
  date: string;
  title: string;
  /** Modelo (303, 349, OSS…) de un plazo del calendario. */
  model?: string;
  period?: string;
  /** País del plazo: ES en los del calendario (solo se calculan modelos españoles); el que haya puesto la persona en un recordatorio. */
  country: string | null;
  daysLeft: number;
  /** `due_soon` = a 14 días o menos (`DEADLINE_SOON_DAYS`). */
  soon: boolean;
}

export interface StatusView {
  today: string;
  lang: Lang;
  /** El perfil de cumplimiento está completo: con él se calculan los requisitos por país. */
  profileComplete: boolean;
  statuses: CountryStatus[];
  /** Plazos de los próximos `UPCOMING_DAYS` días, por fecha. */
  upcoming: UpcomingDeadline[];
  threshold: ThresholdStatus;
  versions: Versions;
}

export interface StatusViewInput {
  entity: Pick<EntityRef, "country" | "vatNumber" | "createdAt">;
  detail: Pick<EntityDetail, "complianceProfile" | "intraEuOperations" | "intrastatObliged">;
  registrations: readonly RegistrationSnapshot[];
  marks?: readonly DeadlineMarkSnapshot[];
  custom?: readonly CustomDeadline[];
  sales?: readonly OssSaleRow[];
  documents?: readonly DocumentSnapshot[];
  /** AAAA-MM-DD en Madrid (`todayInMadrid`). */
  today: string;
  lang: Lang;
}

const DAY_MS = 86_400_000;
function utc(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const t = Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
  // Date.UTC admite el mes 13 y el día 40 (los reajusta): solo vale si el día vuelve a ser el mismo.
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== iso ? null : t;
}

/** Días de `from` a `to` (AAAA-MM-DD), con signo; null si alguna no es una fecha real. */
export function daysBetween(from: string, to: string): number | null {
  const a = utc(from);
  const b = utc(to);
  return a === null || b === null ? null : Math.round((b - a) / DAY_MS);
}

export function buildStatusView(input: StatusViewInput): StatusView {
  const { today, lang } = input;
  const entity = entitySnapshot(input.entity, input.detail);
  const regs = [...input.registrations];
  const marks = [...(input.marks ?? [])];
  const custom = [...(input.custom ?? [])];
  const sales = [...(input.sales ?? [])];
  const threshold = ossThreshold({ entity, registrations: regs, sales, today, lang });
  const statuses = countryStatuses({ entity, registrations: regs, documents: input.documents, deadlineMarks: marks, customDeadlines: custom, threshold, today, lang });

  const Y = Number(today.slice(0, 4));
  const upcoming: UpcomingDeadline[] = [];
  // 45 días desde diciembre llegan a enero: el calendario del año siguiente también cuenta.
  for (const d of [Y, Y + 1].flatMap((y) => personalCalendar(y, entity, regs, marks, today, lang))) {
    if ((d.state === "upcoming" || d.state === "due_soon") && d.daysLeft >= 0 && d.daysLeft <= UPCOMING_DAYS) {
      upcoming.push({ id: d.key, source: "calendar", date: d.date, title: d.title, model: d.model, period: d.period, country: d.country, daysLeft: d.daysLeft, soon: d.state === "due_soon" });
    }
  }
  for (const c of custom) {
    const left = c.done_at ? null : daysBetween(today, c.due_on);
    if (left === null || left < 0 || left > UPCOMING_DAYS) continue;
    upcoming.push({ id: c.id, source: "custom", date: c.due_on, title: c.title, country: c.country ? normaliseCountry(c.country) : null, daysLeft: left, soon: left <= 14 });
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date) || (a.source === b.source ? 0 : a.source === "calendar" ? -1 : 1) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

  return { today, lang, profileComplete: answersForEntity(entity) !== null, statuses, upcoming, threshold, versions: versions() };
}

/** Etiqueta que se muestra en la píldora: el gris con el perfil completo no es «Sin datos» (docs/APP-DESIGN.md §4.2, nota para D4/D5). */
export type LightLabel = "green" | "amber" | "red" | "no_data" | "nothing_to_track" | "not_tracked";

export function lightLabel(s: Pick<CountryStatus, "light" | "reasons" | "tracked">): LightLabel {
  if (s.light !== "grey") return s.light;
  if (s.reasons.some((r) => r.code === "profile_incomplete")) return "no_data";
  return s.tracked ? "nothing_to_track" : "not_tracked";
}

/** Dónde está un requisito (hallazgo → registro) para quien lo lee: lo que dice D2 (`satisfied`, `via`, el registro enlazado) en una sola clave. */
export type RequirementStateKey = "covered" | "covered_by_vat" | "not_required" | "missing" | "planned" | "pending" | "suspended" | "deregistered" | "expired" | "representative_missing";

export function requirementState(entry: CountryStatus["requirements"][number], today: string): RequirementStateKey {
  if (entry.satisfied === "user_says_not_required") return "not_required";
  if (entry.satisfied === true) return entry.via === "entity_vat_number" ? "covered_by_vat" : "covered";
  const reg = entry.registration;
  if (!reg) return "missing";
  switch (reg.status) {
    case "planned":
      return "planned";
    case "requested":
    case "in_progress":
      return "pending";
    case "suspended":
      return "suspended";
    case "deregistered":
      return "deregistered";
    case "granted":
      return reg.valid_until !== null && reg.valid_until < today ? "expired" : "representative_missing";
    default:
      return "missing";
  }
}

/** Ruta de detalle de un país de la lista de estado (`/app/paises/DE/`, `/app/paises/OTHER_EU/`). */
export const countryHref = (code: string): string => `/app/paises/${encodeURIComponent(code)}/`;

/** Código de la ruta → fila de estado de ese país, o `undefined` (la ruta no inventa países: solo los que el estado calcula). */
export function statusForRoute(statuses: readonly CountryStatus[], param: string): CountryStatus | undefined {
  let code = param;
  try {
    code = decodeURIComponent(param);
  } catch {
    return undefined;
  }
  code = normaliseCountry(code.toUpperCase());
  return statuses.find((s) => s.country === code);
}

export const REGISTRATIONS_PAGE_SIZE = 10;

/** Una página de una lista (de 1 en adelante). Un número que no es entero positivo o que se pasa del final se lleva a la primera o la última página. */
export function paginate<T>(rows: readonly T[], requested: unknown, size = REGISTRATIONS_PAGE_SIZE): { items: T[]; page: number; pages: number; from: number; to: number; total: number } {
  const total = rows.length;
  const pages = Math.max(1, Math.ceil(total / size));
  const n = typeof requested === "string" && /^\d{1,6}$/.test(requested) ? Number(requested) : 1;
  const page = Math.min(Math.max(n, 1), pages);
  const start = (page - 1) * size;
  const items = rows.slice(start, start + size);
  return { items, page, pages, from: total === 0 ? 0 : start + 1, to: start + items.length, total };
}
