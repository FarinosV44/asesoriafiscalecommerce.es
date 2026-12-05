"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notify } from "@/lib/leads/notify";
import { leadStatuses, listLeads, updateNotification, updateStatus, type StoredLead } from "@/lib/leads/store";
import { logAdmin } from "@/server/admin/audit";
import { requireAdmin } from "@/server/admin/guard";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Acciones de las solicitudes web (leads en disco, D-008). Una acción de servidor se invoca por POST a la URL de la página,
 * sin pasar por el layout: cada una comprueba por su cuenta origen propio y requireAdmin() (admin activo con segundo factor).
 * La fila de auditoría se escribe ANTES del cambio: sin rastro no hay cambio.
 */
export async function setLeadStatus(form: FormData) {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const reference = String(form.get("reference") ?? "");
  const status = String(form.get("status") ?? "") as StoredLead["status"];
  if (!leadStatuses.includes(status)) return;
  await logAdmin(admin, "lead.status", `/admin/solicitudes/${reference}/`, { targetId: reference, meta: { to: status } });
  await updateStatus(reference, status);
  revalidatePath("/admin", "layout");
  redirect(`/admin/solicitudes/${reference}/?guardado=1`);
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
