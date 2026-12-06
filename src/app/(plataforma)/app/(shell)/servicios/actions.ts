"use server";

import { revalidatePath } from "next/cache";
import { allowCaseMessage, allowServiceRequest } from "@/server/auth/limiters";
import { liveDeliverDeps, runAfterResponse } from "@/server/email/account-emails";
import { requireEntityAccessLimited } from "@/server/app/entity";
import { assertSameOrigin } from "@/server/request-origin";
import { requestServiceCore, sendCaseMessageCore, type ServiceResult } from "@/server/services/core";
import { servicesRepo } from "@/server/services/data";
import { notifyTeamCaseOpened } from "@/server/services/notify";

/**
 * Acciones de `/app/servicios/` (unidad D9). Una acción de servidor se puede invocar sin pasar por la página, así que cada una, por este
 * orden: comprueba el origen (`assertSameOrigin`), verifica la sesión con 2FA y condiciones vigentes, aplica el limitador por persona
 * ANTES de leer las pertenencias, comprueba que la persona es miembro de `entityId` (explícito: nunca la cookie de empresa activa) con
 * el rol mínimo y solo entonces valida y escribe, con la SESIÓN de la persona bajo RLS (nunca el rol de servicio). Los resultados son
 * códigos cerrados (`ServiceErrorCode`): el mensaje de la base no sale.
 *
 * Pedir un servicio abre un expediente (`open_client_case`) y avisa al equipo por correo tras responder. No cobra nada: el cobro llega con
 * una oferta del equipo y el pago no se marca desde aquí. Enviar un mensaje solo escribe en un expediente abierto de la propia persona.
 */
export type RequestServiceInput = { entityId: string; serviceId: string; note: string };
export type RequestServiceResult = ServiceResult<{ caseId: string; serviceId: string }>;

export async function requestService(input: RequestServiceInput): Promise<RequestServiceResult> {
  await assertSameOrigin();
  // Se necesita al menos «member»: un visor lee, no pide.
  const gate = await requireEntityAccessLimited(input?.entityId, "member", allowServiceRequest);
  if (!gate.ok) return { ok: false, code: gate.reason === "rate" ? "rate" : "forbidden" };
  const { supabase, user, entity } = gate.access;
  const result = await requestServiceCore({ repo: servicesRepo(supabase) }, { entityId: entity.id, country: entity.country, input: { serviceId: input?.serviceId, note: input?.note } });
  if (!result.ok) return result;
  revalidatePath("/app", "layout");
  runAfterResponse(() => notifyTeamCaseOpened(liveDeliverDeps(), { userId: user.id, caseId: result.data.caseId, serviceId: result.data.serviceId }));
  return result;
}

export type SendMessageInput = { entityId: string; caseId: string; body: string };
export type SendMessageResult = ServiceResult<{ caseId: string }>;

export async function sendCaseMessage(input: SendMessageInput): Promise<SendMessageResult> {
  await assertSameOrigin();
  const gate = await requireEntityAccessLimited(input?.entityId, "member", allowCaseMessage);
  if (!gate.ok) return { ok: false, code: gate.reason === "rate" ? "rate" : "forbidden" };
  const { supabase, user, entity } = gate.access;
  const result = await sendCaseMessageCore({ repo: servicesRepo(supabase) }, { entityId: entity.id, userId: user.id, caseId: input?.caseId, body: input?.body });
  if (result.ok) revalidatePath("/app/servicios", "layout");
  return result;
}
