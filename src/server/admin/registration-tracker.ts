import "server-only";
import { z } from "zod";
import type { PhaseId, PhaseStatus } from "@/lib/registration/phases";
import type { CompanyType, ItemStatus } from "@/server/registration/checklist-content";
import { isMissingTable, parseTracker, type TrackerView } from "@/server/registration/data";
import { fail } from "./data";
import type { AdminContext } from "./guard";
import { isUuid } from "./query";
import { registrationReason } from "./registration-form";

/**
 * Seguimiento del alta de un encargo para el backoffice (D-095). Lecturas con service_role (solo se llega con el AdminContext de requireAdmin()) y
 * escrituras por las funciones SQL de 20261208160000_registration_tracker.sql, que solo ejecuta service_role, comprueban que quien escribe es
 * administrador activo, rechazan un encargo cerrado, imponen el orden de las fases y dejan su fila en `admin_audit_log` en la misma transacción
 * (solo ids y estados; nunca la nota). El resultado vuelve como clave cerrada de la pantalla, nunca como texto de la base de datos.
 *
 * TODO(VIES): la fase `vies_active` la marca hoy el personal. Cuando exista el comprobador/monitor de VIES (otra unidad), puede llamar a `setPhase`
 * con `vies_active` (el servidor, con service_role y el id de un administrador de sistema) sin tocar nada más: el orden, el correo y la auditoría
 * ya salen de ahí. Aquí no se importa ni se toca código de VIES.
 */
export async function getTracker(admin: AdminContext, engagementId: string, engagement: { id: string; reference: string; status: string }): Promise<TrackerView | null> {
  if (!isUuid(engagementId)) return fail("el seguimiento");
  const [t, p, c] = await Promise.all([
    admin.db.from("registration_trackers").select("engagement_id,company_type").eq("engagement_id", engagementId).maybeSingle(),
    admin.db.from("registration_phases").select("phase,status,occurred_on,note,revision").eq("engagement_id", engagementId).limit(20),
    admin.db.from("registration_checklist").select("item,status").eq("engagement_id", engagementId).limit(100),
  ]);
  // Migración sin aplicar: la ficha del encargo se pinta igual, sin el panel (null).
  if (isMissingTable(t.error) || isMissingTable(p.error) || isMissingTable(c.error)) return null;
  if (t.error || p.error || c.error) return fail("el seguimiento");
  return parseTracker(engagement, t.data, p.data, c.data);
}

export type WriteResult<T = undefined> = ({ ok: true } & (T extends undefined ? object : { value: T })) | { ok: false; reason: string };

export async function setCompanyType(admin: AdminContext, engagementId: string, type: CompanyType | null): Promise<WriteResult<{ changed: boolean }>> {
  if (!isUuid(engagementId)) return { ok: false, reason: "reg-id" };
  const { data, error } = await admin.db.rpc("admin_registration_type_set", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_engagement: engagementId, p_type: type });
  if (error) return { ok: false, reason: registrationReason(error.message ?? "") };
  return typeof data === "boolean" ? { ok: true, value: { changed: data } } : { ok: false, reason: "reg-error" };
}

const PhaseResult = z.array(z.object({ o_changed: z.boolean(), o_revision: z.number().int().min(0), o_status_changed: z.boolean() })).min(1);

export interface PhaseChange {
  changed: boolean;
  revision: number;
  /** Cambió el ESTADO de la fase (no solo la fecha o la nota): es lo único que avisa al cliente por correo. */
  statusChanged: boolean;
}

/** Cambia una fase. `changed` es falso si la fase ya estaba exactamente así (nada se escribe, nada se audita y no debe salir ningún correo); `statusChanged`, si cambió el estado. */
export async function setPhase(
  admin: AdminContext,
  v: { engagementId: string; phase: PhaseId; status: PhaseStatus; on: string | null; note: string | null },
): Promise<WriteResult<PhaseChange>> {
  if (!isUuid(v.engagementId)) return { ok: false, reason: "reg-id" };
  const { data, error } = await admin.db.rpc("admin_registration_phase_set", {
    p_admin: admin.user.id,
    p_admin_email: admin.user.email,
    p_engagement: v.engagementId,
    p_phase: v.phase,
    p_status: v.status,
    p_on: v.on,
    p_note: v.note,
  });
  if (error) return { ok: false, reason: registrationReason(error.message ?? "") };
  const row = PhaseResult.safeParse(data);
  return row.success ? { ok: true, value: { changed: row.data[0].o_changed, revision: row.data[0].o_revision, statusChanged: row.data[0].o_status_changed } } : { ok: false, reason: "reg-error" };
}

export async function setItem(admin: AdminContext, engagementId: string, item: string, status: ItemStatus): Promise<WriteResult<{ changed: boolean }>> {
  if (!isUuid(engagementId)) return { ok: false, reason: "reg-id" };
  const { data, error } = await admin.db.rpc("admin_registration_item_set", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_engagement: engagementId, p_item: item, p_status: status });
  if (error) return { ok: false, reason: registrationReason(error.message ?? "") };
  return typeof data === "boolean" ? { ok: true, value: { changed: data } } : { ok: false, reason: "reg-error" };
}
