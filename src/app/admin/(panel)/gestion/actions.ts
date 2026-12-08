"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { setAccountManager } from "@/server/admin/account-managers";
import { createEngagement, transitionEngagement, updateEngagement } from "@/server/admin/engagements";
import { parseCreateForm, parseEditForm, parseTransitionForm } from "@/server/admin/engagements-form";
import { requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";
import { getUserDetail } from "@/server/admin/data";
import { getEngagement } from "@/server/admin/engagements";
import { parseItemForm, parsePhaseForm, parseTypeForm } from "@/server/admin/registration-form";
import { setCompanyType, setItem, setPhase } from "@/server/admin/registration-tracker";
import { liveDeliverDeps } from "@/server/email/account-emails";
import { madridDay } from "@/lib/registration/phases";
import { sendRegistrationPhaseEmail } from "@/server/registration/phase-email";

/**
 * Acciones de /admin/gestion/ (encargos de gestión, D-081). Cada una (1) comprueba el origen propio, (2) requireAdmin() en el
 * servidor, (3) valida la entrada (uuid, alcances de la lista cerrada, países, fechas, estado y motivo) y (4) escribe con
 * service_role por las funciones SQL admin_engagement_*, que auditan en la misma transacción. El resultado vuelve en `?r=` como
 * clave cerrada, nunca como texto de la base de datos.
 */
function back(path: string, result: string): never {
  revalidatePath("/admin/gestion/", "layout");
  redirect(`${path}?r=${result}`);
}

export async function createEngagementAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const parsed = parseCreateForm(form);
  if (!parsed.ok) back("/admin/gestion/", parsed.error);
  const res = await createEngagement(admin, parsed.value);
  if (!res.ok) back("/admin/gestion/", res.reason);
  back(`/admin/gestion/${res.value.id}/`, "creado");
}

export async function updateEngagementAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const raw = form.get("id");
  const id = typeof raw === "string" ? raw : "";
  if (!isUuid(id)) notFound();
  const path = `/admin/gestion/${id}/`;
  const parsed = parseEditForm(form);
  if (!parsed.ok) back(path, parsed.error);
  // Nada cambió respecto a la ficha que se pintó: no se llama a la base (ni se audita un cambio que no existe).
  if (Object.keys(parsed.value).length === 0) back(path, "ok");
  const res = await updateEngagement(admin, id, parsed.value);
  if (!res.ok) back(path, res.reason);
  back(path, "ok");
}

/**
 * Asigna o quita el gestor de cuenta de una empresa (plan Empresa, D-081). `staff_id` vacío quita el gestor; `from_user` (uuid, opcional)
 * es la ficha de usuario desde la que se envió y adonde se vuelve.
 */
export async function setAccountManagerAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const entity = form.get("entity_id");
  const staff = form.get("staff_id");
  const from = form.get("from_user");
  const path = typeof from === "string" && isUuid(from) ? `/admin/usuarios/${from}/` : "/admin/gestion/";
  if (typeof entity !== "string" || !isUuid(entity)) back(path, "empresa");
  const staffId = typeof staff === "string" && staff !== "" ? staff : null;
  if (staffId !== null && !isUuid(staffId)) back(path, "gestor-personal");
  const res = await setAccountManager(admin, entity as string, staffId);
  if (!res.ok) back(path, res.reason === "empresa" ? "empresa" : res.reason === "personal" ? "gestor-personal" : "gestor-error");
  back(path, staffId ? "gestor-ok" : "gestor-quitado");
}

/**
 * Seguimiento del alta de un encargo (D-095): tipo de empresa, fases y documentos de la lista. Mismas guardas que el resto (origen propio,
 * requireAdmin(), validación pura de la entrada, escritura por funciones SQL auditadas). Una fase solo avisa al cliente por correo si la base
 * dice que hubo un cambio real (repetir el mismo estado no envía nada); el envío nunca rompe la acción (sendRegistrationPhaseEmail no lanza).
 */
function backRegistration(id: string, result: string): never {
  revalidatePath("/admin/gestion/", "layout");
  redirect(`/admin/gestion/${id}/?r=${result}#seguimiento`);
}

const idOf = (form: FormData): string => {
  const raw = form.get("id");
  const id = typeof raw === "string" ? raw : "";
  if (!isUuid(id)) notFound();
  return id.toLowerCase();
};

export async function setRegistrationTypeAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  const parsed = parseTypeForm(form);
  if (!parsed.ok) backRegistration(id, parsed.error);
  const res = await setCompanyType(admin, id, parsed.value.type);
  if (!res.ok) backRegistration(id, res.reason);
  backRegistration(id, res.value.changed ? "reg-tipo-ok" : "reg-sin-cambio");
}

export async function setRegistrationPhaseAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  const parsed = parsePhaseForm(form, madridDay());
  if (!parsed.ok) backRegistration(id, parsed.error);
  const v = parsed.value;
  const res = await setPhase(admin, { engagementId: id, phase: v.phase, status: v.status, on: v.on, note: v.note });
  if (!res.ok) backRegistration(id, res.reason);
  if (!res.value.changed) backRegistration(id, "reg-sin-cambio");
  // Solo si CAMBIÓ EL ESTADO de la fase (no por cambiar la fecha o la nota): aviso al cliente (propietario de la cuenta). Un fallo del correo,
  // o de leer el encargo para enviarlo, no deshace el cambio ya guardado.
  let sent = false;
  if (res.value.statusChanged) {
    try {
      const e = await getEngagement(admin, id);
      if (e?.entities) {
        const owner = await getUserDetail(admin, e.entities.billing_owner_id).catch(() => null);
        const outcome = await sendRegistrationPhaseEmail(
          liveDeliverDeps(),
          { engagementId: id, reference: e.reference, phase: v.phase, status: v.status, on: v.on },
          { userId: e.entities.billing_owner_id, to: owner?.email ?? null, revision: res.value.revision, lang: v.lang },
        );
        sent = outcome === "sent";
      }
    } catch {
      sent = false;
    }
  }
  backRegistration(id, sent ? "reg-fase-ok" : "reg-fase-ok-sin-aviso");
}

export async function setRegistrationItemAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = idOf(form);
  const parsed = parseItemForm(form);
  if (!parsed.ok) backRegistration(id, parsed.error);
  const res = await setItem(admin, id, parsed.value.item, parsed.value.status);
  if (!res.ok) backRegistration(id, res.reason);
  backRegistration(id, res.value.changed ? "reg-documento-ok" : "reg-sin-cambio");
}

export async function transitionEngagementAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const parsed = parseTransitionForm(form);
  if (!parsed.ok) {
    const raw = form.get("id");
    if (typeof raw !== "string" || !isUuid(raw)) notFound();
    back(`/admin/gestion/${raw}/`, parsed.error);
  }
  const path = `/admin/gestion/${parsed.value.id}/`;
  const res = await transitionEngagement(admin, parsed.value);
  if (!res.ok) back(path, res.reason);
  back(path, "estado-ok");
}
