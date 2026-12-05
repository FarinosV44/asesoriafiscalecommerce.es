/**
 * Utilidades PURAS de «Encargos» (solicitudes de encargo profesional, advisory_requests) del backoffice: estado,
 * enlace de pago y nota. Sin Next ni Supabase.
 */
export const REQUEST_STATUSES = ["nueva", "contactada", "encargo_enviado", "activa", "cerrada", "descartada"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const REQUEST_STATUS_LABEL: Record<RequestStatus, string> = {
  nueva: "Nueva",
  contactada: "Contactada",
  encargo_enviado: "Hoja de encargo enviada",
  activa: "Activa",
  cerrada: "Cerrada",
  descartada: "Descartada",
};

export const REQUEST_STATUS_TONE: Record<RequestStatus, "coral" | "neutral" | "success"> = {
  nueva: "coral",
  contactada: "neutral",
  encargo_enviado: "neutral",
  activa: "success",
  cerrada: "neutral",
  descartada: "neutral",
};

export function parseRequestStatus(v: unknown): RequestStatus | null {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === "string" && (REQUEST_STATUSES as readonly string[]).includes(s) ? (s as RequestStatus) : null;
}

/** Igual que la restricción de la columna payment_link (migración 20261203220000). */
export const PAYMENT_LINK = /^https:\/\/(buy|checkout)\.stripe\.com\/[A-Za-z0-9_/=-]{1,200}$/;
export const ADMIN_NOTE_MAX = 2000;

/** Enlace de pago de Stripe: vacío (sin enlace) o una URL de Stripe válida. */
export function parsePaymentLink(v: unknown): { ok: true; link: string | null } | { ok: false } {
  if (v === null || v === undefined) return { ok: true, link: null };
  if (typeof v !== "string") return { ok: false };
  const link = v.trim();
  if (!link) return { ok: true, link: null };
  return PAYMENT_LINK.test(link) ? { ok: true, link } : { ok: false };
}

export function parseAdminNote(v: unknown): { ok: true; note: string | null } | { ok: false } {
  if (v === null || v === undefined) return { ok: true, note: null };
  if (typeof v !== "string") return { ok: false };
  const note = v.replace(/\r\n/g, "\n").trim();
  if (note.length > ADMIN_NOTE_MAX) return { ok: false };
  return { ok: true, note: note || null };
}
