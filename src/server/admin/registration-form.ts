import { isCompanyType, isItemStatus, ALL_ITEM_IDS, type CompanyType, type ItemStatus } from "@/server/registration/checklist-content";
import { isIsoDay, isPhaseId, isPhaseStatus, parseNote, type PhaseId, type PhaseStatus } from "@/lib/registration/phases";
import { isUuid } from "./query";

/**
 * Entrada de las acciones del seguimiento del alta (D-095), validada ANTES de llamar a la base: uuid, fase y estado de la lista cerrada, fecha real,
 * nota acotada y de una línea, documento de la lista y tipo de empresa. Pura (sin Next ni Supabase) y con resultado cerrado. La base de datos vuelve a
 * exigir lo mismo (admin_registration_*).
 */
type Ok<T> = { ok: true; value: T };
type Err = { ok: false; error: string };

const str = (v: FormDataEntryValue | null): string => (typeof v === "string" ? v : "");

export interface PhaseValues {
  id: string;
  phase: PhaseId;
  status: PhaseStatus;
  on: string | null;
  note: string | null;
  lang: "es" | "en";
}

export function parsePhaseForm(form: FormData, today: string): Ok<PhaseValues> | Err {
  const id = str(form.get("id"));
  if (!isUuid(id)) return { ok: false, error: "reg-id" };
  const phase = str(form.get("phase"));
  const status = str(form.get("to"));
  if (!isPhaseId(phase) || !isPhaseStatus(status)) return { ok: false, error: "reg-fase" };
  const note = parseNote(form.get("note"));
  if (note === undefined) return { ok: false, error: "reg-nota" };
  const rawOn = str(form.get("on")).trim();
  // «Hecho» sin fecha usa hoy (Madrid): un clic. Con otro estado la fecha se ignora.
  const on = status === "done" ? (rawOn === "" ? today : rawOn) : null;
  if (status === "done" && (!isIsoDay(on) || on > today || on < "2000-01-01")) return { ok: false, error: "reg-fecha" };
  const lang = str(form.get("lang")) === "es" ? "es" : "en";
  return { ok: true, value: { id: id.toLowerCase(), phase, status, on, note, lang } };
}

export interface ItemValues {
  id: string;
  item: string;
  status: ItemStatus;
}

export function parseItemForm(form: FormData): Ok<ItemValues> | Err {
  const id = str(form.get("id"));
  if (!isUuid(id)) return { ok: false, error: "reg-id" };
  const item = str(form.get("item"));
  const status = str(form.get("to"));
  if (!ALL_ITEM_IDS.includes(item) || !isItemStatus(status)) return { ok: false, error: "reg-documento" };
  return { ok: true, value: { id: id.toLowerCase(), item, status } };
}

export interface TypeValues {
  id: string;
  type: CompanyType | null;
}

export function parseTypeForm(form: FormData): Ok<TypeValues> | Err {
  const id = str(form.get("id"));
  if (!isUuid(id)) return { ok: false, error: "reg-id" };
  const raw = str(form.get("company_type"));
  if (raw === "") return { ok: true, value: { id: id.toLowerCase(), type: null } };
  if (!isCompanyType(raw)) return { ok: false, error: "reg-tipo" };
  return { ok: true, value: { id: id.toLowerCase(), type: raw } };
}

/** Del mensaje de la excepción SQL (texto propio de las funciones, no del sistema) a la clave cerrada de la pantalla. */
export function registrationReason(message: string): string {
  if (/registration_phase_order/.test(message)) return "reg-orden";
  if (/registration_phase_reopen/.test(message)) return "reg-reabrir";
  if (/registration_phase_na/.test(message)) return "reg-no-aplica";
  if (/registration_phase_date_order/.test(message)) return "reg-fecha-orden";
  if (/registration_phase_date/.test(message)) return "reg-fecha";
  if (/registration_note_invalid|registration_phases_note_check/.test(message)) return "reg-nota";
  if (/registration_engagement_missing/.test(message)) return "reg-no-existe";
  if (/registration_engagement_draft/.test(message)) return "reg-borrador";
  if (/engagement_closed/.test(message)) return "reg-cerrado";
  if (/registration_phase_invalid/.test(message)) return "reg-fase";
  if (/registration_item_invalid/.test(message)) return "reg-documento";
  if (/registration_type_invalid/.test(message)) return "reg-tipo";
  return "reg-error";
}

export const REGISTRATION_MESSAGES = {
  "reg-fase-ok": { tone: "ok", text: "Fase actualizada. Se ha avisado al cliente por correo si el envío está configurado." },
  "reg-fase-ok-sin-aviso": { tone: "ok", text: "Fase actualizada. No se ha enviado correo: solo se avisa cuando cambia el estado de la fase (no por cambiar la fecha o la nota) y si hay correo disponible." },
  "reg-sin-cambio": { tone: "ok", text: "Sin cambios: ya estaba así." },
  "reg-documento-ok": { tone: "ok", text: "Documento actualizado." },
  "reg-tipo-ok": { tone: "ok", text: "Tipo de empresa guardado." },
  "reg-id": { tone: "error", text: "El identificador del encargo no es válido." },
  "reg-fase": { tone: "error", text: "Fase o estado no válidos." },
  "reg-fecha": { tone: "error", text: "La fecha de la fase debe ser AAAA-MM-DD, real y no futura." },
  "reg-nota": { tone: "error", text: "La nota debe ser una sola línea de hasta 300 caracteres, sin caracteres de control." },
  "reg-fecha-orden": { tone: "error", text: "La fecha no puede ser anterior a la de una fase anterior hecha ni posterior a la de una fase posterior hecha." },
  "reg-borrador": { tone: "error", text: "El encargo está en borrador: el seguimiento empieza cuando se envía al cliente." },
  "reg-orden": { tone: "error", text: "Antes hay que completar (o marcar «no aplica») las fases anteriores." },
  "reg-reabrir": { tone: "error", text: "No se puede reabrir esa fase mientras una posterior esté hecha o marcada «no aplica»: reabre antes las posteriores." },
  "reg-no-aplica": { tone: "error", text: "Esa fase no admite «no aplica»." },
  "reg-documento": { tone: "error", text: "Documento o estado no válidos." },
  "reg-tipo": { tone: "error", text: "Tipo de empresa no válido." },
  "reg-cerrado": { tone: "error", text: "El encargo está cerrado: el seguimiento ya no admite cambios." },
  "reg-no-existe": { tone: "error", text: "El encargo ya no existe." },
  "reg-error": { tone: "error", text: "No se ha podido guardar el cambio del seguimiento." },
} as const;
