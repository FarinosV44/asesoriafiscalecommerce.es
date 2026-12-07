"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { notify } from "@/lib/leads/notify";
import { eraseLead, getLead, leadStatuses, listLeads, updateNotification, updateStatus, type StoredLead } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { requireAdmin } from "@/server/admin/guard";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Acciones de las solicitudes web (solicitudes web: Supabase y copia en disco, D-087). Una acción de servidor se invoca por POST a la URL de la página,
 * sin pasar por el layout: cada una comprueba por su cuenta origen propio y requireAdmin() (admin activo con segundo factor).
 * La fila de auditoría se escribe ANTES del cambio: sin rastro no hay cambio.
 */
export async function setLeadStatus(form: FormData) {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const reference = String(form.get("reference") ?? "");
  const status = String(form.get("status") ?? "") as StoredLead["status"];
  if (!leadStatuses.includes(status)) return;
  // La referencia viene del navegador: se valida contra el fichero ANTES de auditar (sin solicitud no hay fila ni cambio).
  const lead = await getLead(reference);
  if (!lead) notFound();
  await logAdmin(admin, "lead.status", `/admin/solicitudes/${lead.reference}/`, { targetId: lead.reference, meta: { from: lead.status, to: status, changed: lead.status !== status } });
  if (!(await updateStatus(lead.reference, status))) notFound();
  revalidatePath("/admin", "layout");
  redirect(`/admin/solicitudes/${lead.reference}/?guardado=1`);
}

/**
 * Borra una solicitud web de los DOS almacenes (tabla y copia de disco): derecho de supresión o solicitud de prueba. Definitivo y sin
 * deshacer, por eso pide la casilla de confirmación. La referencia viene del navegador: se valida contra el almacén ANTES de auditar. La
 * fila de auditoría (`lead.erase`) lleva solo la referencia y el estado, nunca los datos de la solicitud, y se escribe antes del borrado.
 */
export async function eraseWebLead(form: FormData) {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const lead = await getLead(String(form.get("reference") ?? ""));
  if (!lead) notFound();
  if (form.get("confirm") !== "borrar") redirect(`/admin/solicitudes/${lead.reference}/?sin_confirmar=1`);
  await logAdmin(admin, "lead.erase", `/admin/solicitudes/${lead.reference}/`, { targetId: lead.reference, meta: { status: lead.status } });
  let failed = false;
  try {
    await eraseLead(lead.reference);
  } catch {
    failed = true; // eraseLead ya ha registrado la etiqueta; se puede repetir
  }
  revalidatePath("/admin", "layout");
  redirect(failed ? `/admin/solicitudes/${lead.reference}/?no_borrada=1` : "/admin/solicitudes/?borrada=1");
}

export async function retryEmails() {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const pending = (await listLeads()).filter((l) => l.notification.team !== "enviado");
  await logAdmin(admin, "leads.retry_emails", "/admin/solicitudes/", { meta: { pending: pending.length } });
  for (const l of pending) await updateNotification(l.reference, await notify(l));
  revalidatePath("/admin", "layout");
  redirect(`/admin/solicitudes/?reintentadas=${pending.length}`);
}
