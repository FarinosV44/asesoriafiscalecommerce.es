import "server-only";
import { z } from "zod";
import { fail } from "./data";
import type { AdminContext } from "./guard";
import { isUuid } from "./query";
import { ENGAGEMENT_STATUSES, type CreateValues, type EngagementStatus, type TransitionValues } from "./engagements-form";

/**
 * Encargos de gestión para el backoffice (D-081, desarrolla D-065). Lecturas con service_role (solo se llega con el AdminContext de
 * requireAdmin()) y escrituras por las funciones SQL de 20261203230000_app_domain.sql, que solo ejecuta service_role, comprueban que
 * quien escribe es admin activo y dejan su fila en `admin_audit_log` en la misma transacción (engagement.create, .update,
 * .transition; solo metadatos). Que un encargo incluya la app (`includes_app`) sube la cuenta del propietario a Control mientras
 * esté ACTIVO y dentro de sus fechas (`app_private.account_has_app_engagement`); al terminar o suspenderse, vuelve a su plan.
 */
const COLUMNS =
  "id, reference, status, entity_id, scopes, countries, mode, collaborator_names, includes_app, starts_on, ends_on, conflict_checked_at, kyc_completed_at, engagement_letter_signed_at, mandate_signed_at, end_reason, created_at, entities(legal_name, billing_owner_id)";

const Row = z.object({
  id: z.string(),
  reference: z.string(),
  status: z.enum(ENGAGEMENT_STATUSES),
  entity_id: z.string(),
  scopes: z.array(z.string()),
  countries: z.array(z.string()),
  mode: z.string(),
  collaborator_names: z.array(z.string()),
  includes_app: z.boolean(),
  starts_on: z.string().nullable(),
  ends_on: z.string().nullable(),
  conflict_checked_at: z.string().nullable(),
  kyc_completed_at: z.string().nullable(),
  engagement_letter_signed_at: z.string().nullable(),
  mandate_signed_at: z.string().nullable(),
  end_reason: z.string().nullable(),
  created_at: z.string(),
  entities: z.object({ legal_name: z.string(), billing_owner_id: z.string() }).nullable(),
});
export type EngagementRow = z.infer<typeof Row>;

export async function listEngagements(admin: AdminContext, f: { status: EngagementStatus | null; limit?: number }): Promise<EngagementRow[]> {
  let q = admin.db.from("engagements").select(COLUMNS).order("created_at", { ascending: false }).limit(Math.min(Math.max(f.limit ?? 100, 1), 200));
  if (f.status) q = q.eq("status", f.status);
  const { data, error } = await q;
  if (error) return fail("los encargos de gestión");
  return z.array(Row).parse(data ?? []);
}

export async function getEngagement(admin: AdminContext, id: string): Promise<EngagementRow | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await admin.db.from("engagements").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) return fail("el encargo de gestión");
  return data ? Row.parse(data) : null;
}

/** Resultado de una escritura: claves cerradas de la pantalla, nunca el texto de la base de datos. */
export type WriteResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : { value: T })) | { ok: false; reason: string };

/** Del mensaje de la excepción SQL (texto propio de las funciones y restricciones, no del sistema) a la clave de la pantalla. */
export function engagementReason(message: string): string {
  if (/engagement_closed/.test(message)) return "cerrado";
  if (/engagement_transition_invalid/.test(message)) return "transicion";
  if (/engagement_end_reason_required/.test(message)) return "motivo";
  if (/eng_acceptance|engagement_acceptor_not_staff/.test(message)) return "aceptacion";
  if (/engagement_mandate_required|eng_rep_mandate/.test(message)) return "mandato";
  if (/engagement_capability_not_confirmed/.test(message)) return "capacidad";
  if (/engagement_has_ecc_registrations|engagement_representation_in_use/.test(message)) return "registros";
  if (/eng_dates/.test(message)) return "fecha";
  if (/foreign key|entity_id_fkey|violates foreign key/i.test(message)) return "empresa";
  return "error";
}

export async function createEngagement(admin: AdminContext, v: CreateValues): Promise<WriteResult<{ id: string }>> {
  const { data, error } = await admin.db.rpc("admin_engagement_create", {
    p_admin: admin.user.id,
    p_admin_email: admin.user.email,
    p_entity: v.entityId,
    p_scopes: v.scopes,
    p_countries: v.countries,
    p_mode: v.mode,
    p_collaborator_names: v.collaboratorNames,
    p_includes_app: v.includesApp,
    p_advisory_request_id: null,
  });
  if (error) return { ok: false, reason: engagementReason(error.message ?? "") };
  const row = z.array(z.object({ id: z.string() })).safeParse(data);
  return row.success && row.data[0] ? { ok: true, value: { id: row.data[0].id } } : { ok: false, reason: "error" };
}

export async function updateEngagement(admin: AdminContext, id: string, patch: Record<string, string | boolean | null>): Promise<WriteResult> {
  if (!isUuid(id)) return { ok: false, reason: "error" };
  const { data, error } = await admin.db.rpc("admin_engagement_update", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_id: id, p_patch: patch });
  if (error) return { ok: false, reason: engagementReason(error.message ?? "") };
  return data === true ? { ok: true } : { ok: false, reason: "error" };
}

export async function transitionEngagement(admin: AdminContext, v: TransitionValues): Promise<WriteResult> {
  const { data, error } = await admin.db.rpc("admin_engagement_transition", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_id: v.id, p_to: v.to, p_end_reason: v.endReason });
  if (error) return { ok: false, reason: engagementReason(error.message ?? "") };
  return data === true ? { ok: true } : { ok: false, reason: "error" };
}
