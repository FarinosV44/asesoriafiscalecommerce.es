/**
 * Fases del alta de un encargo (D-095): lista, orden y reglas de transición. Módulo PURO (sin Next, Supabase ni E/S): lo usan el panel, el
 * área privada y las pruebas. La base de datos (supabase/migrations/20261208160000_registration_tracker.sql) impone las mismas reglas; una
 * prueba ata las dos listas (tests/unit/registration-phases.test.ts, registration-tracker-migration.test.ts).
 *
 * Orden de las fases (el del correo y el de la pantalla):
 *   documentos recibidos → NIF provisional → NIF definitivo → alta en IVA (036) → ROI solicitado → activo en VIES → listo para recibir stock
 *
 * Reglas:
 *  - Una fase solo pasa a «hecha» (done) o «no aplica» (not_applicable) si TODAS las anteriores están hechas o no aplican.
 *  - Una fase solo se reabre (pending) si NINGUNA posterior está hecha ni es «no aplica»: se reabre de atrás hacia delante.
 *  - «Hecha» lleva fecha (la del hito, no futura); «pendiente» y «no aplica» no llevan fecha.
 *  - Solo pueden no aplicar el NIF provisional, el NIF definitivo, el alta en IVA y el ROI (p. ej. una empresa de la UE que ya tiene NIF español).
 *  - «Activo en VIES» no se marca solo: lo pone el personal. TODO(VIES): cuando exista el comprobador/monitor de VIES (otra unidad), puede
 *    llamar a la misma función de escritura (`setPhase`, src/server/admin/registration-tracker.ts) con `vies_active`; no se ha tocado código de VIES.
 */

export const PHASES = ["documents_received", "nif_provisional", "nif_definitive", "vat_registration", "roi_requested", "vies_active", "ready_for_stock"] as const;
export type PhaseId = (typeof PHASES)[number];

export const PHASE_STATUSES = ["pending", "done", "not_applicable"] as const;
export type PhaseStatus = (typeof PHASE_STATUSES)[number];

/** Fases que pueden no aplicar (espejo del CHECK `registration_phase_na_only`). */
export const NA_PHASES: readonly PhaseId[] = ["nif_provisional", "nif_definitive", "vat_registration", "roi_requested"];

export const NOTE_MAX = 300;

/** Alcances de un encargo (ids de servicesCopy().scopes) que llevan un alta fiscal y, por tanto, un seguimiento del alta. */
export const REGISTRATION_SCOPES: readonly string[] = ["vat-registration", "fiscal-representation", "oss-registration", "ioss-registration", "roi-registration"];

/** ¿El encargo incluye algún alta? Solo entonces el cliente ve el enlace al seguimiento (el personal puede abrirlo en cualquier encargo). */
export const isRegistrationEngagement = (scopes: readonly string[]): boolean => scopes.some((s) => REGISTRATION_SCOPES.includes(s));

export const isPhaseId = (v: unknown): v is PhaseId => typeof v === "string" && (PHASES as readonly string[]).includes(v);
export const isPhaseStatus = (v: unknown): v is PhaseStatus => typeof v === "string" && (PHASE_STATUSES as readonly string[]).includes(v);

export interface PhaseState {
  status: PhaseStatus;
  /** AAAA-MM-DD; solo con status = done. */
  on: string | null;
  note: string | null;
}

export type PhaseMap = Partial<Record<PhaseId, PhaseState>>;

const settled = (s: PhaseStatus | undefined) => s === "done" || s === "not_applicable";

export type TransitionError = "invalid" | "na" | "date" | "date_order" | "order" | "reopen" | "note";

/** Controles de dirección de texto y de formato que no se admiten en una nota (mismo conjunto que el CHECK de la base de datos). */
// eslint-disable-next-line no-control-regex
const UNSAFE_NOTE = /[\u0001-\u001f\u007f-\u009f\u200e\u200f\u061c\u2028\u2029\u202a-\u202e\u2066-\u2069\ufeff]/;

/** Nota recortada, de una línea y de hasta NOTE_MAX caracteres; null si está vacía. `undefined` = no válida. */
export function parseNote(raw: unknown): string | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "string") return undefined;
  const v = raw.trim();
  if (v === "") return null;
  if (v.length > NOTE_MAX || UNSAFE_NOTE.test(v)) return undefined;
  return v;
}

/** AAAA-MM-DD real (sin fechas imposibles como 2026-02-30). */
export function isIsoDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Hoy en Madrid (AAAA-MM-DD), la misma referencia que usa la base de datos. */
export function madridDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/**
 * ¿Se puede poner `phase` en `to` (con esa fecha) dado el estado actual? Devuelve null si sí, o el motivo. Es la copia en TypeScript de las
 * comprobaciones de `admin_registration_phase_set`: el panel la usa para no llamar a la base con algo que esta va a rechazar.
 */
export function checkTransition(current: PhaseMap, phase: PhaseId, to: PhaseStatus, on: string | null, today: string = madridDay()): TransitionError | null {
  if (!isPhaseId(phase) || !isPhaseStatus(to)) return "invalid";
  if (to === "done" && (!isIsoDay(on) || on > today || on < "2000-01-01")) return "date";
  if (to === "not_applicable" && !NA_PHASES.includes(phase)) return "na";
  const idx = PHASES.indexOf(phase);
  if (to === "done" || to === "not_applicable") {
    for (const earlier of PHASES.slice(0, idx)) if (!settled(current[earlier]?.status)) return "order";
    // Cronología: una fase hecha no lleva fecha anterior a la de una anterior hecha ni posterior a la de una posterior hecha.
    if (to === "done" && on !== null) {
      for (const other of PHASES) {
        const o = current[other];
        if (other === phase || o?.status !== "done" || !o.on) continue;
        if (PHASES.indexOf(other) < idx ? o.on > on : o.on < on) return "date_order";
      }
    }
  } else {
    for (const later of PHASES.slice(idx + 1)) if (settled(current[later]?.status)) return "reopen";
  }
  return null;
}

/** Fase «actual» (aria-current): la primera que aún no está hecha ni «no aplica»; null si todas están cerradas. */
export function currentPhase(current: PhaseMap): PhaseId | null {
  return PHASES.find((p) => !settled(current[p]?.status)) ?? null;
}

/** Estados de las fases como mapa completo (lo que falta es «pendiente»). */
export function fullMap(current: PhaseMap): Record<PhaseId, PhaseState> {
  const out = {} as Record<PhaseId, PhaseState>;
  for (const p of PHASES) out[p] = current[p] ?? { status: "pending", on: null, note: null };
  return out;
}
