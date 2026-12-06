import type { CaseStatus, CopyMode, EngagementStatus, FeeUnit } from "@/content/platform/services-copy";

/**
 * Filas de la base → vistas para las pantallas de `/app/servicios/` y los bloques de Inicio (unidad D9). Módulo puro: la base no es
 * una frontera de confianza para lo que se pinta (listas cerradas de estado y modo, enlace de pago comprobado de nuevo, textos
 * recortados), y una fila que no valida se descarta en lugar de enseñarse a medias.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CASE_STATUSES: readonly CaseStatus[] = ["requested", "quoted", "accepted", "in_progress", "waiting_client", "closed", "cancelled"];
const ENGAGEMENT_STATUSES: readonly EngagementStatus[] = ["sent", "accepted", "active", "suspended", "ended", "declined", "cancelled"];
const MODES: readonly CopyMode[] = ["direct", "collaborator", "mixed"];
const UNITS: readonly FeeUnit[] = ["month", "quarter", "year"];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const REFERENCE_RE = /^ECC-E-\d{4}-\d{4,6}$/;
/** Mismo patrón que el CHECK de `engagements.payment_link`: solo Stripe, por https. */
const PAYMENT_LINK_RE = /^https:\/\/(buy|checkout)\.stripe\.com\/[A-Za-z0-9_/=-]{1,200}$/;

const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.length > 0 && v.length <= max ? v : null);
const strList = (v: unknown, maxItems: number, maxLen: number): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= maxLen).slice(0, maxItems) : []);
const iso = (v: unknown): string | null => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);
const day = (v: unknown): string | null => (typeof v === "string" && DAY_RE.test(v) ? v : null);

export interface CaseView {
  id: string;
  serviceId: string;
  title: string;
  status: CaseStatus;
  /** Si lo abrió la propia persona (solo entonces puede leer los mensajes). */
  own: boolean;
  createdAt: string;
  updatedAt: string;
}

export function parseCase(row: unknown, userId: string): CaseView | null {
  const r = row as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  const id = str(r.id, 36);
  const status = CASE_STATUSES.find((s) => s === r.status);
  const created = iso(r.created_at);
  const updated = iso(r.updated_at) ?? created;
  const serviceId = str(r.service_id, 60);
  if (!id || !UUID_RE.test(id) || !status || !created || !updated || !serviceId) return null;
  return { id: id.toLowerCase(), serviceId, title: str(r.title, 200) ?? serviceId, status, own: r.client_id === userId, createdAt: created, updatedAt: updated };
}

/**
 * Aviso sin autor que la base escribe en el hilo cuando un expediente abierto pasa al owner porque quien lo abrió sale de la empresa
 * (migración 20261207160000_services.sql, decisión del propietario del 06/12/2026). Se guarda en español (lo lee el equipo en el panel);
 * la pantalla lo enseña en el idioma de la persona. Una prueba comprueba que es el mismo texto que la migración.
 */
export const CASE_TRANSFER_NOTE = "Este expediente ha pasado al propietario de la empresa porque quien lo abrió ya no forma parte de ella.";

/** Quién escribió: tú, el equipo de ECC, quien abrió la solicitud (si ya no eres tú: expediente traspasado) o un aviso del sistema. */
export type MessageFrom = "you" | "team" | "requester" | "notice";

export interface MessageView {
  id: string;
  from: MessageFrom;
  fromYou: boolean;
  /** Aviso conocido que la pantalla traduce; null si es otro aviso (se enseña su texto). */
  notice: "transferred" | null;
  body: string;
  createdAt: string;
}

export function parseMessage(row: unknown, userId: string): MessageView | null {
  const r = row as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  const id = str(r.id, 36);
  const body = typeof r.body === "string" && r.body.length > 0 && r.body.length <= 10_000 ? r.body : null;
  const created = iso(r.created_at);
  if (!id || !body || !created) return null;
  // `author_kind` lo fija la base al insertar. Sin él (respuesta sin la columna), lo que no es tuyo se toma por del equipo.
  const from: MessageFrom = r.author_id === userId ? "you" : r.author_kind === "client" ? "requester" : r.author_kind === "system" ? "notice" : "team";
  const notice = from === "notice" && body === CASE_TRANSFER_NOTE ? "transferred" : null;
  return { id, from, fromYou: from === "you", notice, body, createdAt: created };
}

export interface EngagementView {
  id: string;
  reference: string;
  status: EngagementStatus;
  scopes: string[];
  countries: string[];
  mode: CopyMode;
  collaboratorNames: string[];
  includesApp: boolean;
  letterSignedAt: string | null;
  startsOn: string | null;
  endsOn: string | null;
  feeCents: number | null;
  feeUnit: FeeUnit | null;
  paymentLink: string | null;
}

export function parseEngagement(row: unknown): EngagementView | null {
  const r = row as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  const id = str(r.id, 36);
  const reference = str(r.reference, 20);
  const status = ENGAGEMENT_STATUSES.find((s) => s === r.status);
  const mode = MODES.find((m) => m === r.mode);
  if (!id || !reference || !REFERENCE_RE.test(reference) || !status || !mode) return null;
  const cents = typeof r.recurring_fee_cents === "number" && Number.isInteger(r.recurring_fee_cents) && r.recurring_fee_cents >= 0 ? r.recurring_fee_cents : null;
  const unit = UNITS.find((u) => u === r.recurring_unit) ?? null;
  const link = typeof r.payment_link === "string" && PAYMENT_LINK_RE.test(r.payment_link) ? r.payment_link : null;
  return {
    id,
    reference,
    status,
    scopes: strList(r.scopes, 20, 60),
    countries: strList(r.countries, 30, 2),
    mode,
    collaboratorNames: strList(r.collaborator_names, 10, 120),
    includesApp: r.includes_app === true,
    letterSignedAt: iso(r.engagement_letter_signed_at),
    startsOn: day(r.starts_on),
    endsOn: day(r.ends_on),
    feeCents: cents !== null && unit ? cents : null,
    feeUnit: cents !== null && unit ? unit : null,
    // El enlace de pago solo se ofrece mientras el encargo puede cobrarse.
    paymentLink: link && ["accepted", "active"].includes(status) ? link : null,
  };
}

/** Un colaborador nombrado es obligatorio si el modo no es directo; sin nombres, el modo se muestra como directo solo si lo es. */
export function engagementModeView(e: Pick<EngagementView, "mode" | "collaboratorNames">): { mode: CopyMode; names: string[] } {
  return e.mode !== "direct" && e.collaboratorNames.length === 0 ? { mode: "direct", names: [] } : { mode: e.mode, names: e.collaboratorNames };
}

export interface HomeTask {
  id: string;
  title: string;
  hint: string;
  href: string;
  /** Trozo del título que no se corta al pasar de línea (la referencia de un encargo, `ECC-E-2026-0001`). */
  keepTogether?: string;
}

const ENDING_DAYS = 30;

/** Día de calendario de hoy en Madrid (`AAAA-MM-DD`). */
export function madridToday(now: Date): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return p;
}

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export interface TaskCopy {
  waiting: (title: string) => string;
  waitingHint: string;
  proposed: (ref: string) => string;
  proposedHint: string;
  ending: (ref: string, date: string) => string;
  endingHint: string;
  profile: string;
  profileHint: string;
  date: (d: string) => string;
}

/**
 * Tareas de Inicio que salen de servicios y encargos (§1.2): solicitudes que esperan tu respuesta, encargos propuestos que revisar,
 * encargos que terminan pronto y perfil de cumplimiento vacío. Las demás tareas (registros, plazos, documentos) las aportan sus
 * unidades por `extraTasks`. Orden estable: lo que espera a la persona primero.
 */
export function buildServiceTasks(input: { cases: readonly CaseView[]; engagements: readonly EngagementView[]; profileMissing: boolean; today: string }, c: TaskCopy): HomeTask[] {
  const tasks: HomeTask[] = [];
  for (const k of input.cases) {
    if (k.status === "waiting_client" && k.own) tasks.push({ id: `case:${k.id}`, title: c.waiting(k.title), hint: c.waitingHint, href: `/app/servicios/expedientes/${k.id}/` });
  }
  for (const e of input.engagements) {
    if (e.status === "sent") tasks.push({ id: `eng-sent:${e.id}`, title: c.proposed(e.reference), keepTogether: e.reference, hint: c.proposedHint, href: "/app/servicios/#encargos" });
  }
  for (const e of input.engagements) {
    if ((e.status === "active" || e.status === "accepted") && e.endsOn) {
      const left = dayDiff(input.today, e.endsOn);
      if (left >= 0 && left <= ENDING_DAYS) tasks.push({ id: `eng-end:${e.id}`, title: c.ending(e.reference, c.date(e.endsOn)), keepTogether: e.reference, hint: c.endingHint, href: "/app/servicios/#encargos" });
    }
  }
  if (input.profileMissing) tasks.push({ id: "profile", title: c.profile, hint: c.profileHint, href: "/app/ajustes/empresa/" });
  return tasks;
}

/** Fecha (instante ISO o día `AAAA-MM-DD`) en el idioma de la persona y hora de Madrid: «6 Dec 2026» / «6 dic 2026». */
export function formatDay(value: string, lang: "en" | "es"): string {
  const date = DAY_RE.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return hardSpaces(new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", year: "numeric" }).format(date));
}

/** Espacios duros (U+00A0) en una fecha: «6 dic 2026» no se parte al final de una línea. */
const hardSpaces = (s: string) => s.replace(/ /g, "\u00a0");

/** Fecha y hora (Madrid) de un mensaje. */
export function formatDateTime(value: string, lang: "en" | "es"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return hardSpaces(new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date));
}

/** Página `n` (desde 1) de una lista paginada en el servidor: acota valores raros de la URL. */
export function pageParam(raw: unknown, total: number, size: number): number {
  const v = Array.isArray(raw) ? raw[0] : raw;
  const n = typeof v === "string" && /^\d{1,4}$/.test(v) ? Number(v) : 1;
  const pages = Math.max(1, Math.ceil(total / size));
  return Math.min(Math.max(1, n), pages);
}
