import { cleanCaseText } from "@/lib/app/case-text";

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

/**
 * Respuesta del formulario con el MISMO criterio que los mensajes del cliente y que el CHECK `case_messages_body_check` de la base
 * (`cleanCaseText`: recortada, sin controles ni caracteres de dirección, tope en caracteres), o un motivo para mostrar.
 */
export function parseReplyBody(v: unknown): { ok: true; body: string } | { ok: false; reason: string } {
  const r = cleanCaseText(v, CASE_REPLY_MAX);
  if (r.ok) return { ok: true, body: r.value };
  return { ok: false, reason: REPLY_BODY_TEXT[replyBodyResult(v) ?? "vacio"] };
}

/** Motivo de una respuesta rechazada, por clave de resultado (`?r=` de la ficha del panel). */
export const REPLY_BODY_TEXT = {
  vacio: "Escribe una respuesta.",
  caracteres: "La respuesta tiene caracteres invisibles o de control que no se admiten. Quítalos (suelen venir al copiar de un correo o un PDF) y vuelve a enviarla.",
  largo: `La respuesta no puede superar ${CASE_REPLY_MAX.toLocaleString("es-ES")} caracteres.`,
} as const;
export type ReplyBodyProblem = keyof typeof REPLY_BODY_TEXT;

/**
 * Clave de resultado de una respuesta que parseReplyBody rechaza (`caracteres`, `largo` o `vacio`), o null si es válida: el panel
 * dice el motivo real en lugar de «Escribe una respuesta» (re-auditoría D9, I1).
 */
export function replyBodyResult(v: unknown): ReplyBodyProblem | null {
  const r = cleanCaseText(v, CASE_REPLY_MAX);
  if (r.ok) return null;
  return r.reason === "chars" ? "caracteres" : r.reason === "too_long" ? "largo" : "vacio";
}
