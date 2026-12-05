"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { updateAdvisoryRequest } from "@/server/admin/advisory";
import { parseAdminNote, parsePaymentLink, parseRequestStatus } from "@/server/admin/advisory-query";
import { requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Acción de «Encargos» (solicitudes de encargo profesional). (1) Origen propio, (2) requireAdmin() en el servidor, (3)
 * validación (uuid, estado de la lista cerrada, enlace de Stripe, nota acotada), (4) escritura con service_role vía
 * admin_update_advisory_request, que audita en la misma transacción (solo metadatos: nunca el enlace ni la nota).
 * El pago NO sustituye la aceptación del encargo (D-045): el enlace solo se guarda para enviarlo con la hoja de encargo.
 */
function back(id: string, result: string): never {
  redirect(`/admin/encargos/${id}/?r=${result}`);
}

export async function updateAdvisoryRequestAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const raw = form.get("id");
  const id = typeof raw === "string" ? raw : "";
  if (!isUuid(id)) notFound();
  const status = parseRequestStatus(form.get("status"));
  if (!status) back(id, "estado");
  const link = parsePaymentLink(form.get("payment_link"));
  if (!link.ok) back(id, "enlace");
  const note = parseAdminNote(form.get("admin_note"));
  if (!note.ok) back(id, "nota");
  const saved = await updateAdvisoryRequest(admin, id, { status: status as string, paymentLink: link.ok ? link.link : null, note: note.ok ? note.note : null });
  if (!saved) back(id, "error");
  revalidatePath("/admin/encargos/", "layout");
  back(id, "ok");
}
