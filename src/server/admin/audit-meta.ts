/**
 * Metadatos de una entrada de auditoría: solo valores simples y cortos (filtros usados, nº de filas).
 * Nunca datos fiscales ni correos: el texto de búsqueda se registra solo como longitud.
 */
export type AuditMeta = Record<string, string | number | boolean | null | undefined>;

const MAX_KEYS = 12;
const MAX_STRING = 80;

export function sanitizeAuditMeta(meta: AuditMeta | undefined): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (!meta) return out;
  for (const [k, v] of Object.entries(meta).slice(0, MAX_KEYS)) {
    if (!/^[a-z][a-z0-9_]{0,30}$/.test(k) || v === undefined) continue;
    out[k] = typeof v === "string" ? v.slice(0, MAX_STRING) : v;
  }
  return out;
}

/** Acciones que el backoffice deja en admin_audit_log (filtro de /admin/auditoria/). Las de escritura en SQL llevan su fila. */
export const AUDIT_ACTIONS = [
  "overview.view",
  "leads.list",
  "lead.view",
  "lead.status",
  "lead.erase",
  "leads.retry_emails",
  "users.list",
  "users.export",
  "user.view",
  "subscriptions.list",
  "cases.list",
  "case.view",
  "case.reply",
  "case.status",
  "case.assign",
  "case.email_marked",
  "requests.list",
  "request.view",
  "advisory.update",
  "engagements.list",
  "engagement.view",
  "companies.search",
  "content.view",
  "seo.view",
  "replies.view",
  "settings.view",
  "plans.view",
  "system.view",
  "audit.view",
  // Escritas por logAdmin desde /admin/planes/ (U8b): comprobación en seco contra Stripe y reprocesado de eventos fallidos.
  "billing.reconcile",
  "billing.events_retry",
  // Escritas por las funciones SQL de la migración 20261206160000 (U8b): cierre de un desajuste y descarte de un evento.
  "discrepancy.resolve",
  "billing.event_discard",
  // Escritas por las funciones SQL de los dominios (U1 encargos y documentos, U7 planes): se listan para poder filtrarlas.
  "capability.set",
  "registration.hand_back",
  "document.retention",
  "engagement.create",
  "engagement.update",
  "engagement.transition",
  "engagement.app_toggle",
  "account_manager.set",
  "account_manager.clear",
  "plan.config_set",
  "plan.config_reset",
  "plan.override_set",
  "plan.override_deleted",
  "plan.enforcement_set",
  "offer.create",
  "offer.update",
  "offer.send",
  "offer.resend",
  "offer.cancel",
  "offer.decline",
  "offer.list",
  "offer.detail",
  "offer.anonymise",
  "offer.sub_cancel",
  "offer.refund_requested",
  "offer.sub_cancel_stripe",
  "offer.session_expired",
  "offer.expire_sweep",
  "offer.purge",
  // Escritas por admin_backup_record (migración 20261207210000, D-085): contraseña de emergencia del segundo factor. Nunca llevan la contraseña.
  "admin.backup.ok",
  "admin.backup.fail",
  "admin.backup.locked",
  // Escritas por el seguimiento de altas (migración 20261208160000_registration_tracker): tipo, fase y elemento de la lista.
  "registration.type",
  "registration.phase",
  "registration.item",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
