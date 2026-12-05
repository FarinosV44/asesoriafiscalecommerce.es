/**
 * Utilidades PURAS de «Expedientes» del backoffice (estados, etiquetas, límites). Sin Next ni Supabase.
 */
type Raw = string | string[] | undefined | null;
const first = (v: Raw) => (Array.isArray(v) ? v[0] : (v ?? undefined));

export const CASE_STATUSES = ["requested", "quoted", "accepted", "in_progress", "waiting_client", "closed", "cancelled"] as const;
export type CaseStatus = (typeof CASE_STATUSES)[number];

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  requested: "Solicitado",
  quoted: "Presupuestado",
  accepted: "Aceptado",
  in_progress: "En curso",
  waiting_client: "Esperando al cliente",
  closed: "Cerrado",
  cancelled: "Cancelado",
};

export function parseCaseStatus(v: Raw): CaseStatus | null {
  const s = first(v);
  return (CASE_STATUSES as readonly string[]).includes(s ?? "") ? (s as CaseStatus) : null;
}

/** Estados que puede fijar una respuesta del admin (coincide con admin_reply_case). */
export const REPLY_STATUSES = ["waiting_client", "in_progress", "closed"] as const;
export type ReplyStatus = (typeof REPLY_STATUSES)[number];

export function parseReplyStatus(v: unknown): ReplyStatus | null {
  return typeof v === "string" && (REPLY_STATUSES as readonly string[]).includes(v) ? (v as ReplyStatus) : null;
}

/** Destinos de un cambio de estado sin mensaje (coincide con admin_set_case_status: nunca «requested»). */
export const SET_STATUSES = ["quoted", "accepted", "in_progress", "waiting_client", "closed", "cancelled"] as const;
export type SetStatus = (typeof SET_STATUSES)[number];

export function parseSetStatus(v: unknown): SetStatus | null {
  return typeof v === "string" && (SET_STATUSES as readonly string[]).includes(v) ? (v as SetStatus) : null;
}

export const isOpenCase = (status: string) => status !== "closed" && status !== "cancelled";

export const CASE_REPLY_MAX = 10_000;

/** Respuesta del formulario: recortada y no vacía, o un motivo para mostrar. */
export function parseReplyBody(v: unknown): { ok: true; body: string } | { ok: false; reason: string } {
  if (typeof v !== "string") return { ok: false, reason: "Escribe una respuesta." };
  const body = v.replace(/\r\n/g, "\n").trim();
  if (body.length === 0) return { ok: false, reason: "Escribe una respuesta." };
  if (body.length > CASE_REPLY_MAX) return { ok: false, reason: `La respuesta no puede superar ${CASE_REPLY_MAX.toLocaleString("es-ES")} caracteres.` };
  return { ok: true, body };
}
