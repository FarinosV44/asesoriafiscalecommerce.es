import "server-only";
import { z } from "zod";
import { fail } from "./data";
import type { AdminContext } from "./guard";
import { isUuid } from "./query";

/**
 * Gestor de cuenta del plan Empresa para el backoffice (D-078, `empresa.contact`). Lecturas con service_role (solo se llega con el
 * AdminContext de requireAdmin()) y una única escritura, `admin_set_account_manager`, que solo ejecuta service_role, comprueba que
 * quien escribe es administrador activo, que el gestor es personal activo (admin o professional) y deja su fila de auditoría en la
 * misma transacción (`account_manager.set` / `.clear`, solo ids). El cliente lo lee con `entity_account_manager` (nombre y credencial).
 */
const StaffRow = z.object({ user_id: z.string(), display_name: z.string(), role: z.string() });
export interface ManagerChoice {
  userId: string;
  name: string;
  role: string;
}

/** Personal que puede ser gestor de cuenta: activo y con rol admin o professional. */
export async function listManagerChoices(admin: AdminContext): Promise<ManagerChoice[]> {
  const { data, error } = await admin.db.from("staff").select("user_id, display_name, role").eq("active", true).in("role", ["admin", "professional"]).order("display_name").limit(200);
  if (error) return fail("el personal");
  return z.array(StaffRow).parse(data ?? []).map((r) => ({ userId: r.user_id, name: r.display_name, role: r.role }));
}

/** Gestor asignado a cada empresa (id de empresa → id del personal). Las empresas sin gestor no aparecen. */
export async function managersOf(admin: AdminContext, entityIds: readonly string[]): Promise<Map<string, string>> {
  const ids = entityIds.filter(isUuid);
  if (ids.length === 0) return new Map();
  const { data, error } = await admin.db.from("entity_account_managers").select("entity_id, staff_user_id").in("entity_id", ids);
  if (error) return fail("los gestores de cuenta");
  return new Map(z.array(z.object({ entity_id: z.string(), staff_user_id: z.string() })).parse(data ?? []).map((r) => [r.entity_id, r.staff_user_id]));
}

const Unmanaged = z.object({ entity_id: z.string(), legal_name: z.string(), billing_owner_id: z.string() });
export interface UnmanagedCompany {
  entityId: string;
  legalName: string;
  ownerId: string;
}

/** Empresas del plan Empresa aún sin gestor (aviso del panel). */
export async function listUnmanagedEmpresa(admin: AdminContext, limit = 50): Promise<UnmanagedCompany[]> {
  const { data, error } = await admin.db.rpc("admin_empresa_without_manager", { p_admin: admin.user.id, p_limit: limit });
  if (error) return fail("las empresas sin gestor");
  return z.array(Unmanaged).parse(data ?? []).map((r) => ({ entityId: r.entity_id, legalName: r.legal_name, ownerId: r.billing_owner_id }));
}

export type ManagerResult = { ok: true } | { ok: false; reason: "empresa" | "personal" | "error" };

/** `staffId` null quita el gestor. */
export async function setAccountManager(admin: AdminContext, entityId: string, staffId: string | null): Promise<ManagerResult> {
  if (!isUuid(entityId) || (staffId !== null && !isUuid(staffId))) return { ok: false, reason: "error" };
  const { data, error } = await admin.db.rpc("admin_set_account_manager", { p_admin: admin.user.id, p_admin_email: admin.user.email, p_entity: entityId, p_staff: staffId });
  if (error) return { ok: false, reason: /account_manager_not_staff/.test(error.message ?? "") ? "personal" : "error" };
  return data === true ? { ok: true } : { ok: false, reason: "empresa" };
}
