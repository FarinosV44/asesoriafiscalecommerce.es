"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { assignCase, markMessageEmailed, replyToCase, setCaseStatus } from "@/server/admin/cases";
import { parseReplyBody, parseReplyStatus, parseSetStatus, replyBodyResult } from "@/server/admin/cases-query";
import { requireAdmin } from "@/server/admin/guard";
import { isUuid } from "@/server/admin/query";
import { assertSameOrigin } from "@/server/admin/request-guard";

/**
 * Acciones de «Expedientes». Cada una: (1) origen propio, (2) requireAdmin() en el servidor (404 si no es admin con segundo
 * factor: una acción puede invocarse sin pasar por el layout), (3) validación de entrada, (4) escritura con service_role vía
 * las funciones SQL de la migración 20261205120000, que dejan la fila de auditoría en la misma transacción. El correo NO se
 * envía: la respuesta queda «pendiente de enviar por correo».
 */
function back(id: string, result: string): never {
  redirect(`/admin/expedientes/${id}/?r=${result}#acciones`);
}

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

export async function replyCaseAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = str(form.get("case_id"));
  if (!isUuid(id)) notFound();
  const body = parseReplyBody(form.get("body"));
  // Cada motivo con su clave (vacía, caracteres no admitidos, demasiado larga): re-auditoría D9, I1.
  if (!body.ok) back(id, replyBodyResult(form.get("body")) ?? "vacio");
  const raw = str(form.get("status"));
  const status = raw === "" ? null : parseReplyStatus(raw);
  if (raw !== "" && status === null) back(id, "estado");
  const res = await replyToCase(admin, id, body.ok ? body.body : "", status);
  if (!res.ok) back(id, res.reason);
  revalidatePath("/admin/expedientes/", "layout");
  back(id, "ok");
}

export async function setCaseStatusAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = str(form.get("case_id"));
  if (!isUuid(id)) notFound();
  const status = parseSetStatus(form.get("status"));
  if (!status) back(id, "estado");
  const res = await setCaseStatus(admin, id, status as string);
  if (!res.ok) back(id, res.reason);
  revalidatePath("/admin/expedientes/", "layout");
  // La función devuelve false si el expediente ya estaba en ese estado: no se cambia nada ni se audita.
  back(id, res.changed ? "estado-ok" : "sin-cambio");
}

export async function assignCaseAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const id = str(form.get("case_id"));
  if (!isUuid(id)) notFound();
  const raw = str(form.get("assignee"));
  if (raw !== "" && !isUuid(raw)) back(id, "personal");
  const res = await assignCase(admin, id, raw === "" ? null : raw.toLowerCase());
  if (!res.ok) back(id, res.reason);
  revalidatePath("/admin/expedientes/", "layout");
  // La función devuelve false si ya estaba así (misma persona o sin asignar): no se cambia nada ni se audita.
  back(id, !res.changed ? "sin-cambio" : raw === "" ? "desasignado" : "asignado");
}

export async function markEmailedAction(form: FormData): Promise<void> {
  await assertSameOrigin();
  const admin = await requireAdmin();
  const caseId = str(form.get("case_id"));
  const messageId = str(form.get("message_id"));
  if (!isUuid(caseId) || !isUuid(messageId)) notFound();
  const done = await markMessageEmailed(admin, messageId);
  revalidatePath("/admin/expedientes/", "layout");
  back(caseId, done ? "enviado" : "error");
}
