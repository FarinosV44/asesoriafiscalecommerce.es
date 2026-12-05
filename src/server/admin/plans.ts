import "server-only";
import { z } from "zod";
import { parseLimits, type PartialLimits } from "@/content/plan-limits";
import { fail } from "./data";
import type { AdminContext } from "./guard";
import { PartialLimitsSchema, PlanIdSchema, type OverrideValues } from "./plans-form";

/**
 * Planes, cortesías e interruptor de límites para el backoffice (U8b). Cada operación llama a una función SQL de la migración
 * 20261204100000_billing.sql que solo ejecuta service_role, comprueba que quien escribe es admin activo y deja su fila de
 * `admin_audit_log` EN LA MISMA TRANSACCIÓN (plan.config_set, plan.config_reset, plan.override_set, plan.override_deleted,
 * plan.enforcement_set; la nota de una cortesía nunca va a la auditoría, solo su longitud). Reciben el AdminContext: no se pueden
 * usar sin haber superado requireAdmin(). Los datos de entrada se vuelven a validar con zod aquí (la base de datos lo hace también).
 */
const PlanConfigRow = z.object({ plan_id: z.string(), limits: z.unknown(), updated_at: z.string() });
export interface PlanConfigView {
  plan_id: string;
  limits: PartialLimits;
  updated_at: string;
}

const OverrideRow = z.object({
  user_id: z.string(),
  email: z.string().nullable(),
  plan_override: z.string().nullable(),
  limits: z.unknown(),
  note: z.string().nullable(),
  expires_at: z.string().nullable(),
  updated_at: z.string(),
});
export interface OverrideView {
  user_id: string;
  email: string | null;
  plan_override: string | null;
  limits: PartialLimits;
  note: string | null;
  expires_at: string | null;
  updated_at: string;
}

export async function listPlanConfig(admin: AdminContext): Promise<PlanConfigView[]> {
  const { data, error } = await admin.db.rpc("admin_list_plan_config");
  if (error) return fail("la configuración de planes");
  return z.array(PlanConfigRow).parse(data ?? []).map((r) => ({ ...r, limits: parseLimits(r.limits) }));
}

export async function listOverrides(admin: AdminContext): Promise<OverrideView[]> {
  const { data, error } = await admin.db.rpc("admin_list_user_overrides", { p_limit: 200 });
  if (error) return fail("las cortesías");
  return z.array(OverrideRow).parse(data ?? []).map((r) => ({ ...r, limits: parseLimits(r.limits) }));
}

export async function getEnforcement(admin: AdminContext): Promise<boolean> {
  const { data, error } = await admin.db.rpc("admin_get_billing_enforcement");
  if (error) return fail("el interruptor de límites");
  return data === true;
}

/** `propia`, `personal` y `sin-confirmar` son los rechazos de la base de datos al conceder una cortesía (migración 20261206160000). */
export type WriteOutcome = { ok: true } | { ok: false; reason: "usuario" | "propia" | "personal" | "sin-confirmar" | "error" };

/** Del mensaje de la excepción SQL (texto propio de la función, nunca el del sistema) a la clave de resultado de la página. */
function overrideReason(message: string): "usuario" | "propia" | "personal" | "sin-confirmar" | "error" {
  if (/usuario no encontrado/.test(message)) return "usuario";
  if (/tu propia cuenta/.test(message)) return "propia";
  if (/cuenta de personal/.test(message)) return "personal";
  if (/no ha confirmado su correo/.test(message)) return "sin-confirmar";
  return "error";
}

/** Fija los límites propios de un plan (sustituye a los anteriores). Vacío = ninguno propio: se restablece. */
export async function setPlanConfig(admin: AdminContext, plan: string, limits: PartialLimits): Promise<WriteOutcome> {
  const p = PlanIdSchema.safeParse(plan);
  const l = PartialLimitsSchema.safeParse(limits);
  if (!p.success || !l.success) return { ok: false, reason: "error" };
  const { error } = await admin.db.rpc("admin_set_plan_config", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_plan: p.data, p_limits: l.data });
  return error ? { ok: false, reason: "error" } : { ok: true };
}

export async function resetPlanConfig(admin: AdminContext, plan: string): Promise<WriteOutcome> {
  const p = PlanIdSchema.safeParse(plan);
  if (!p.success) return { ok: false, reason: "error" };
  const { error } = await admin.db.rpc("admin_reset_plan_config", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_plan: p.data });
  return error ? { ok: false, reason: "error" } : { ok: true };
}

export async function setEnforcement(admin: AdminContext, enabled: boolean): Promise<WriteOutcome> {
  const { error } = await admin.db.rpc("admin_set_billing_enforcement", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_enabled: enabled });
  return error ? { ok: false, reason: "error" } : { ok: true };
}

/** Concede (o actualiza) la cortesía de una cuenta existente, localizada por su correo. */
export async function setOverride(admin: AdminContext, v: OverrideValues): Promise<WriteOutcome> {
  const l = PartialLimitsSchema.safeParse(v.limits);
  if (!l.success) return { ok: false, reason: "error" };
  const { error } = await admin.db.rpc("admin_set_user_override", {
    p_admin: admin.user.id,
    p_admin_email: admin.user.email,
    p_user_email: v.email,
    p_plan_override: v.planOverride,
    p_limits: l.data,
    p_note: v.note,
    p_expires: v.expiresAt,
  });
  if (error) return { ok: false, reason: overrideReason(error.message) };
  return { ok: true };
}

export async function deleteOverride(admin: AdminContext, userId: string): Promise<WriteOutcome> {
  const { error } = await admin.db.rpc("admin_delete_user_override", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_user: userId });
  return error ? { ok: false, reason: "error" } : { ok: true };
}
