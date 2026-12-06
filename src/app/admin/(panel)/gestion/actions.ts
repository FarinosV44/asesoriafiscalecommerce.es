"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { createEngagement, transitionEngagement, updateEngagement } from "@/server/admin/engagements";
import { parseCreateForm, parseEditForm, parseTransitionForm } from "@/server/admin/engagements-form";
import { requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Acciones de /admin/gestion/ (encargos de gestión, D-078). Cada una (1) comprueba el origen propio, (2) requireAdmin() en el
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
  const res = await updateEngagement(admin, id, parsed.value);
  if (!res.ok) back(path, res.reason);
  back(path, "ok");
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
