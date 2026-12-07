import { servicesCopy } from "@/content/platform/services-copy";
import { isUuid } from "./query";

/**
 * Formularios de /admin/gestion/ (encargos de gestión, D-081): módulo puro, sin Next ni Supabase. Validan lo que llega del navegador
 * con las mismas reglas que las restricciones de `engagements` (alcances de la lista cerrada, países ISO, nombres de 1 a 160
 * caracteres, fechas válidas); la base de datos lo vuelve a comprobar.
 *
 * `includes_app` es SIEMPRE un booleano explícito (casilla marcada o no): `admin_engagement_create` exige el valor (D-065) y un
 * encargo puntual no debe dar el plan Control sin que el personal lo decida.
 */
export const ENGAGEMENT_SCOPES: readonly string[] = Object.keys(servicesCopy("es").scopes);
export const ENGAGEMENT_MODES = ["direct", "collaborator", "mixed"] as const;
export type EngagementMode = (typeof ENGAGEMENT_MODES)[number];
export const ENGAGEMENT_MODE_LABEL: Record<EngagementMode, string> = { direct: "Directo", collaborator: "Con colaborador", mixed: "Mixto" };

export const ENGAGEMENT_STATUSES = ["draft", "sent", "accepted", "active", "suspended", "ended", "declined", "cancelled"] as const;
export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number];
export const ENGAGEMENT_STATUS_LABEL: Record<EngagementStatus, string> = {
  draft: "Borrador",
  sent: "Enviado",
  accepted: "Aceptado",
  active: "Activo",
  suspended: "Suspendido",
  ended: "Terminado",
  declined: "Rechazado",
  cancelled: "Cancelado",
};
export const END_REASONS = ["client", "ecc_withdrawal", "completed", "non_payment", "other"] as const;
export type EndReason = (typeof END_REASONS)[number];
export const END_REASON_LABEL: Record<EndReason, string> = { client: "A petición del cliente", ecc_withdrawal: "Renuncia de ECC", completed: "Trabajo completado", non_payment: "Impago", other: "Otro motivo" };

/** Ciclo de `admin_engagement_transition` (espejo de la función SQL: la base decide). */
export const NEXT_STATUSES: Record<EngagementStatus, readonly EngagementStatus[]> = {
  draft: ["sent", "cancelled"],
  sent: ["draft", "accepted", "declined", "cancelled"],
  accepted: ["active", "cancelled"],
  active: ["suspended", "ended"],
  suspended: ["active", "ended"],
  ended: [],
  declined: [],
  cancelled: [],
};

export const parseStatus = (v: unknown): EngagementStatus | null => (typeof v === "string" && (ENGAGEMENT_STATUSES as readonly string[]).includes(v) ? (v as EngagementStatus) : null);
const parseMode = (v: unknown): EngagementMode | null => (typeof v === "string" && (ENGAGEMENT_MODES as readonly string[]).includes(v) ? (v as EngagementMode) : null);
const text = (v: FormDataEntryValue | null): string => (typeof v === "string" ? v : "");
/** Una casilla HTML marcada llega como «on» (o el value que tenga); sin marcar, no llega. */
const checked = (v: FormDataEntryValue | null): boolean => typeof v === "string" && v !== "" && v !== "0" && v !== "false";

/** Avisos de /admin/gestion/ por clave de `?r=` (cada clave la fijan las acciones; nunca texto del navegador ni de la base). */
export const RESULT_MESSAGES = {
  creado: { tone: "ok", text: "Encargo creado en borrador. Completa los hitos y pásalo a «Enviado», «Aceptado» y «Activo»." },
  ok: { tone: "ok", text: "Cambios guardados." },
  "estado-ok": { tone: "ok", text: "Estado actualizado." },
  empresa: { tone: "error", text: "La empresa no existe o el identificador no es válido." },
  "gestor-ok": { tone: "ok", text: "Gestor de cuenta asignado." },
  "gestor-quitado": { tone: "ok", text: "Gestor de cuenta quitado." },
  "gestor-personal": { tone: "error", text: "El gestor debe ser una persona activa del personal con rol de administrador o profesional." },
  "gestor-error": { tone: "error", text: "No se ha podido guardar el gestor de cuenta." },
  alcance: { tone: "error", text: "Elige entre 1 y 20 alcances de la lista, sin repetir." },
  modo: { tone: "error", text: "Modo no válido." },
  paises: { tone: "error", text: "Países: códigos ISO de dos letras separados por comas, sin repetir (máximo 30)." },
  colaboradores: { tone: "error", text: "Un nombre por línea (máximo 10, 160 caracteres). Con colaborador o mixto hace falta al menos uno." },
  fecha: { tone: "error", text: "Fechas no válidas: usa AAAA-MM-DD y que el fin no sea anterior al inicio." },
  estado: { tone: "error", text: "Estado no válido." },
  motivo: { tone: "error", text: "Para terminar un encargo elige el motivo." },
  cerrado: { tone: "error", text: "El encargo ya está cerrado: no admite cambios." },
  transicion: { tone: "error", text: "Ese cambio de estado no está permitido desde el estado actual." },
  aceptacion: { tone: "error", text: "Para aceptarlo hacen falta marcados el conflicto de intereses, el KYC y la hoja de encargo firmada." },
  mandato: { tone: "error", text: "Una representación vigente necesita el mandato firmado." },
  capacidad: { tone: "error", text: "La capacidad del despacho para esa representación no está confirmada (Sistema, capacidades)." },
  registros: { tone: "error", text: "Hay registros que ECC gestiona o representa con este encargo: devuélvelos al cliente antes de cerrarlo o quitar el alcance." },
  error: { tone: "error", text: "No se han podido guardar los cambios." },
} as const;

/** Texto de búsqueda de empresa: de 3 a 100 caracteres sin controles; null = no se busca. */
export function parseCompanyQuery(v: unknown): string | null {
  const s = (Array.isArray(v) ? v[0] : v);
  if (typeof s !== "string") return null;
  // eslint-disable-next-line no-control-regex
  // `*` también es comodín de `ilike` en PostgREST (además de `%`, que escapeLike ya escapa): se quita para buscar literal.
  const q = s.replace(/[\u0000-\u001f\u007f*]/g, " ").trim().replace(/\s+/g, " ");
  return q.length >= 3 && q.length <= 100 ? q : null;
}

/** Escapa los comodines de LIKE (% _ \) para que el texto se busque literal. */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

/** «DE, fr it» → ["DE","FR","IT"]; sin repetidos, ISO alfa-2, como mucho 30. */
export function parseCountries(raw: string): Parsed<string[]> {
  const parts = raw.split(/[\s,;]+/).map((p) => p.trim().toUpperCase()).filter(Boolean);
  if (parts.length > 30 || parts.some((p) => !/^[A-Z]{2}$/.test(p)) || new Set(parts).size !== parts.length) return { ok: false, error: "paises" };
  return { ok: true, value: parts };
}

/** Un nombre por línea, de 1 a 160 caracteres, como mucho 10. */
export function parseNames(raw: string): Parsed<string[]> {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 10 || lines.some((l) => l.length > 160)) return { ok: false, error: "colaboradores" };
  return { ok: true, value: lines };
}

export function parseDate(raw: string): Parsed<string | null> {
  const s = raw.trim();
  if (s === "") return { ok: true, value: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false, error: "fecha" };
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return { ok: false, error: "fecha" };
  return { ok: true, value: s };
}

export interface CreateValues {
  entityId: string;
  scopes: string[];
  countries: string[];
  mode: EngagementMode;
  collaboratorNames: string[];
  includesApp: boolean;
}

export function parseCreateForm(form: FormData): Parsed<CreateValues> {
  const entityId = text(form.get("entity_id")).trim();
  if (!isUuid(entityId)) return { ok: false, error: "empresa" };
  const scopes = form.getAll("scopes").filter((s): s is string => typeof s === "string");
  if (scopes.length < 1 || scopes.length > 20 || new Set(scopes).size !== scopes.length || scopes.some((s) => !ENGAGEMENT_SCOPES.includes(s))) return { ok: false, error: "alcance" };
  const mode = parseMode(form.get("mode"));
  if (!mode) return { ok: false, error: "modo" };
  const countries = parseCountries(text(form.get("countries")));
  if (!countries.ok) return countries;
  const names = parseNames(text(form.get("collaborator_names")));
  if (!names.ok) return names;
  if (mode !== "direct" && names.value.length < 1) return { ok: false, error: "colaboradores" };
  return { ok: true, value: { entityId, scopes, countries: countries.value, mode, collaboratorNames: names.value, includesApp: checked(form.get("includes_app")) } };
}

/** Los hitos del encargo que el personal marca a mano: casilla actual + estado anterior (campo oculto «_was»). */
const MILESTONES = [
  ["conflict", "conflict_checked_at"],
  ["kyc", "kyc_completed_at"],
  ["letter", "engagement_letter_signed_at"],
  ["mandate", "mandate_signed_at"],
] as const;

/**
 * Parche de `admin_engagement_update` desde la ficha: `includes_app` siempre (booleano explícito), fechas de inicio y fin y los
 * hitos que cambian (marcar fija la hora actual, desmarcar la borra). Lo que no cambia no se envía.
 */
export function parseEditForm(form: FormData, now: Date = new Date()): Parsed<Record<string, string | boolean | null>> {
  const patch: Record<string, string | boolean | null> = {};
  const starts = parseDate(text(form.get("starts_on")));
  const ends = parseDate(text(form.get("ends_on")));
  if (!starts.ok) return starts;
  if (!ends.ok) return ends;
  if (starts.value && ends.value && ends.value < starts.value) return { ok: false, error: "fecha" };
  // `includes_app` (quién concede Control) y las fechas (cuándo) solo se envían si cambian respecto al estado con el que se pintó la ficha
  // (campos ocultos `*_was`), igual que los hitos: así la auditoría de la base solo registra lo que alguien tocó de verdad. Sin el campo
  // `*_was` (otro cliente del formulario) se envía el valor explícito, como antes.
  const app = checked(form.get("includes_app"));
  if (!form.has("includes_app_was") || app !== checked(form.get("includes_app_was"))) patch.includes_app = app;
  for (const [key, value] of [["starts_on", starts.value], ["ends_on", ends.value]] as const) {
    const was = form.has(`${key}_was`) ? parseDate(text(form.get(`${key}_was`))) : null;
    if (!was || !was.ok || was.value !== value) patch[key] = value;
  }
  for (const [key, column] of MILESTONES) {
    const now1 = checked(form.get(key));
    const was = checked(form.get(`${key}_was`));
    if (now1 && !was) patch[column] = now.toISOString();
    else if (!now1 && was) patch[column] = null;
  }
  return { ok: true, value: patch };
}

export interface TransitionValues {
  id: string;
  to: EngagementStatus;
  endReason: EndReason | null;
}

export function parseTransitionForm(form: FormData): Parsed<TransitionValues> {
  const id = text(form.get("id")).trim();
  if (!isUuid(id)) return { ok: false, error: "id" };
  const to = parseStatus(form.get("to"));
  if (!to) return { ok: false, error: "estado" };
  const raw = text(form.get("end_reason"));
  const closing = to === "ended" || to === "declined" || to === "cancelled";
  const reason = (END_REASONS as readonly string[]).includes(raw) ? (raw as EndReason) : null;
  if (to === "ended" && !reason) return { ok: false, error: "motivo" };
  return { ok: true, value: { id, to, endReason: closing ? reason : null } };
}
