import "server-only";
import { sendEmail, type EmailOutcome } from "@/lib/email/send";
import { clientEmail, teamEmail } from "./format";
import type { StoredLead } from "./store";

const label = (o: EmailOutcome | null): string =>
  !o ? "desactivado" : o.status === "sent" ? "enviado" : o.status === "skipped" ? "no_configurado" : `error: ${o.lastError ?? "desconocido"}`;

/**
 * Correo al equipo y confirmación al cliente vía Resend. Devuelve el estado real: sin
 * RESEND_API_KEY y EMAIL_FROM no se envía nada ni se simula el envío.
 */
export async function notify(lead: StoredLead, env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Promise<StoredLead["notification"]> {
  const teamTo = env.EMAIL_TEAM_TO ?? "comercial@asesoriafiscalecommerce.es";
  const [team, client] = await Promise.all([
    // Al equipo: «Responder» va directo al cliente.
    sendEmail(teamTo, teamEmail(lead), `${lead.reference}:team`, env, undefined, lead.email || undefined),
    env.SEND_CLIENT_CONFIRMATION === "true" && lead.email
      ? sendEmail(lead.email, clientEmail(lead), `${lead.reference}:client`, env, undefined, env.EMAIL_REPLY_TO ?? "comercial@asesoriafiscalecommerce.es")
      : Promise.resolve(null),
  ]);
  return { team: label(team), client: label(client) };
}
