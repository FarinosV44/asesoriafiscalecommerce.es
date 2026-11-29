"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { notify } from "@/lib/leads/notify";
import { leadStatuses, listLeads, updateNotification, updateStatus, type StoredLead } from "@/lib/leads/store";

/** Acciones del panel. Solo llegan aquí peticiones que han pasado la autenticación de src/proxy.ts. */
export async function setLeadStatus(form: FormData) {
  const reference = String(form.get("reference") ?? "");
  const status = String(form.get("status") ?? "") as StoredLead["status"];
  if (!leadStatuses.includes(status)) return;
  await updateStatus(reference, status);
  revalidatePath("/admin", "layout");
  redirect(`/admin/solicitudes/${reference}/?guardado=1`);
}

export async function retryEmails() {
  const pending = (await listLeads()).filter((l) => l.notification.team !== "enviado");
  for (const l of pending) await updateNotification(l.reference, await notify(l));
  revalidatePath("/admin", "layout");
  redirect(`/admin/solicitudes/?reintentadas=${pending.length}`);
}
