import { formatCents } from "@/lib/offers/money";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import { oneLine } from "@/server/email/escape";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent } from "@/server/email/layout";
import type { RenderedEmail } from "@/server/email/templates";
import { teamRecipient } from "@/server/services/notify";

/**
 * Avisos internos al equipo de una oferta (docs/OFFERS.md, O3): aceptada (`offer_accepted`) y pagada (`offer_paid`). Mismo camino que
 * el aviso de solicitudes (`src/server/services/notify.ts`): destinatario `EMAIL_TEAM_TO` (por defecto el correo comercial del sitio),
 * reserva en `email_log` con clave única por oferta (repetir no reenvía, también si Stripe reentrega el evento) y tope diario por titular.
 *
 * Minimización: NO lleva el correo, el nombre, la empresa ni las condiciones del cliente; solo la referencia (no es un secreto), el
 * importe sin IVA y el enlace a la ficha del panel, donde el equipo ve el resto tras identificarse con 2FA. Siempre en español: lo lee el
 * equipo. No hay correo al cliente en O3 (no existe una plantilla de oferta para el cliente aparte de `offer_sent`).
 */
export type OfferTeamEvent = "accepted" | "paid";

export const OFFER_TEAM_DAILY_MAX = 20;
export const offerTeamDedupeKey = (event: OfferTeamEvent, offerId: string) => `offer_${event}:${offerId}`;

const REFERENCE = /^ECC-O-\d{4}-\d{1,8}$/;

export interface OfferTeamInput {
  offerId: string;
  reference: string;
  /** Importe sin IVA en céntimos (lo cobrado o lo que se cobrará); null si no se conoce. */
  amountCents: number | null;
}

export function renderOfferTeamEmail(event: OfferTeamEvent, input: OfferTeamInput): RenderedEmail {
  const ref = REFERENCE.test(input.reference) ? input.reference : "(sin referencia)";
  const amount = input.amountCents === null ? "—" : formatCents(input.amountCents, "es");
  const paid = event === "paid";
  const heading = paid ? "Oferta pagada" : "Oferta aceptada";
  const content: EmailContent = {
    preheader: `${heading}: ${ref}`,
    heading,
    paragraphs: paid
      ? [
          "Stripe ha confirmado el pago de esta oferta. Pagar no inicia el encargo: toca revisarlo (conflicto de intereses, identificación y mandato) y aceptarlo o rechazarlo. Si se rechaza, se devuelve el importe íntegro desde la ficha.",
        ]
      : ["El destinatario ha aceptado la oferta con su cuenta. Falta el pago; el encargo no empieza hasta que lo aceptéis."],
    card: { rows: [{ label: "Referencia", value: oneLine(ref) }, { label: paid ? "Cobrado sin IVA" : "Importe sin IVA", value: amount }] },
    primary: { label: "Abrir la ficha en el panel", href: absoluteUrl(`/admin/ofertas/${input.offerId}/`) },
    showFallbackUrl: true,
    reason: "Aviso interno de la plataforma para el equipo. No contiene datos del cliente.",
  };
  return { subject: `${heading}: ${ref}`, html: renderEmailHtml(content, { lang: "es" }), text: renderEmailText(content, { lang: "es" }) };
}

/** Avisa al equipo. Nunca lanza: un fallo del correo no afecta a la aceptación ni al pago, que ya constan en la base. */
export async function notifyTeamOffer(
  deps: DeliverDeps,
  event: OfferTeamEvent,
  input: OfferTeamInput & { userId: string },
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): Promise<DeliverOutcome> {
  try {
    return await deliverAccountEmail(deps, {
      userId: input.userId,
      kind: event === "paid" ? "offer_paid" : "offer_accepted",
      dedupeKey: offerTeamDedupeKey(event, input.offerId),
      dailyMax: OFFER_TEAM_DAILY_MAX,
      to: teamRecipient(env),
      render: () => renderOfferTeamEmail(event, input),
    });
  } catch {
    return "failed";
  }
}
