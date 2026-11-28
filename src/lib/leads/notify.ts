import "server-only";
import nodemailer from "nodemailer";
import { clientEmail, teamEmail } from "./format";
import type { StoredLead } from "./store";

function transport() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

/** Devuelve el estado real del envío. Sin SMTP configurado no se finge ningún envío. */
export async function notify(lead: StoredLead): Promise<StoredLead["notification"]> {
  const t = transport();
  if (!t) return { team: "no_configurado", client: "no_configurado" };
  const from = process.env.LEADS_FROM ?? "European Commerce Compliance <no-reply@asesoriafiscalecommerce.es>";
  const to = process.env.LEADS_TO ?? "info@praetoriaabogados.es";
  const result: StoredLead["notification"] = { team: "pendiente", client: "desactivado" };
  try {
    const m = teamEmail(lead);
    await t.sendMail({ from, to, replyTo: lead.email, subject: m.subject, text: m.text, html: m.html });
    result.team = "enviado";
  } catch (e) {
    result.team = `error: ${(e as Error).message.slice(0, 120)}`;
  }
  if (process.env.SEND_CLIENT_CONFIRMATION === "true") {
    try {
      const c = clientEmail(lead);
      await t.sendMail({ from, to: lead.email, replyTo: to, subject: c.subject, text: c.text });
      result.client = "enviado";
    } catch (e) {
      result.client = `error: ${(e as Error).message.slice(0, 120)}`;
    }
  }
  return result;
}
