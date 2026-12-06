import { site } from "@/content/site";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent } from "@/server/email/layout";
import { oneLine } from "@/server/email/escape";
import type { RenderedEmail } from "@/server/email/templates";
import { caseTitleFor } from "./core";

/**
 * Aviso interno al equipo de una solicitud nueva (`case_opened`). Va a `EMAIL_TEAM_TO` (por defecto, el correo comercial del sitio, como
 * el aviso de las solicitudes públicas) por el camino normal de envíos: reserva en `email_log` con clave única por expediente (repetir
 * no reenvía) y tope diario por persona, envío con clave de idempotencia y resultado anotado.
 *
 * Minimización: el correo NO lleva el texto escrito por la persona, ni su nombre, correo o empresa. Solo el servicio (del catálogo, no
 * texto libre), el identificador corto del expediente y el enlace al panel, donde el equipo ve el resto tras identificarse con 2FA.
 * Siempre en español: lo lee el equipo.
 */
export const CASE_OPENED_DAILY_MAX = 10;
export const caseOpenedDedupeKey = (caseId: string) => `case_opened:${caseId}`;

export function teamRecipient(env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): string {
  return env.EMAIL_TEAM_TO?.trim() || site.email;
}

export function renderCaseOpenedEmail(input: { caseId: string; serviceId: string }): RenderedEmail {
  const service = oneLine(caseTitleFor(input.serviceId));
  const short = input.caseId.slice(0, 8);
  const content: EmailContent = {
    preheader: `Solicitud nueva: ${service}`,
    heading: "Solicitud nueva en el área privada",
    paragraphs: ["Un cliente ha pedido un servicio desde /app/servicios/. Los datos y el mensaje están en el panel."],
    card: { rows: [{ label: "Servicio", value: service }, { label: "Expediente", value: short }] },
    primary: { label: "Abrir en el panel", href: absoluteUrl(`/admin/expedientes/${input.caseId}/`) },
    showFallbackUrl: true,
    reason: "Aviso interno de la plataforma para el equipo. No contiene datos del cliente.",
  };
  return { subject: `Solicitud nueva: ${service} (${short})`, html: renderEmailHtml(content, { lang: "es" }), text: renderEmailText(content, { lang: "es" }) };
}

/** Avisa al equipo. Nunca lanza: un fallo del correo no afecta a la solicitud, que ya está guardada. */
export async function notifyTeamCaseOpened(deps: DeliverDeps, input: { userId: string; caseId: string; serviceId: string }, env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Promise<DeliverOutcome> {
  try {
    return await deliverAccountEmail(deps, {
      userId: input.userId,
      kind: "case_opened",
      dedupeKey: caseOpenedDedupeKey(input.caseId),
      dailyMax: CASE_OPENED_DAILY_MAX,
      to: teamRecipient(env),
      render: () => renderCaseOpenedEmail(input),
    });
  } catch {
    return "failed";
  }
}
