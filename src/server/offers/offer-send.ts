import "server-only";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import type { EmailLang } from "@/server/email/layout";
import { renderOfferEmail } from "./offer-email";
import type { OfferInterval } from "./schema";
import type { SentOffer } from "./service";

/**
 * Envío del correo de una oferta ya enviada (`sendOffer`) por el camino normal de correos (reserva en email_log, envío con
 * Idempotency-Key, anotación del resultado). El titular del registro es QUIEN ENVÍA (el destinatario puede no tener cuenta) y el tope
 * diario es por administrador y tipo: frena el uso como lanzador de correo. El registro no guarda destinatario, asunto ni contenido, y
 * el token no se guarda ni se registra en ningún sitio: solo va en el correo. Nunca lanza.
 */

/** Tope de ofertas enviadas por administrador en 24 h (el de email_log_claim admite hasta 50). */
export const OFFER_EMAIL_DAILY_MAX = 30;

/**
 * Clave de idempotencia: una por envío. Cada envío o reenvío renueva la caducidad (`expires_at = now() + vigencia`, con la hora de la
 * transacción de la base), de modo que la misma caducidad es el mismo envío y otra es otro: repetir ESTE envío no manda dos correos y un
 * reenvío (otro enlace) sí manda el suyo. Nada secreto: ni el token ni su huella.
 */
export const offerDedupeKey = (offerId: string, expiresAt: string) => `offer_sent:${offerId}:${expiresAt.replace(/[^0-9A-Za-z]/g, "")}`.slice(0, 200);

export interface OfferEmailContext {
  /** Quien envía: titular del registro de correos. */
  adminId: string;
  lang?: EmailLang;
  amountCents: number;
  billingInterval: OfferInterval;
}

export function sendOfferEmail(deps: DeliverDeps, sent: SentOffer, ctx: OfferEmailContext): Promise<DeliverOutcome> {
  return deliverAccountEmail(deps, {
    userId: ctx.adminId,
    kind: "offer_sent",
    dedupeKey: offerDedupeKey(sent.id, sent.expiresAt),
    dailyMax: OFFER_EMAIL_DAILY_MAX,
    to: sent.recipientEmail,
    render: () =>
      renderOfferEmail(
        { reference: sent.reference, title: sent.title, recipientName: sent.recipientName, amountCents: ctx.amountCents, billingInterval: ctx.billingInterval, expiresAt: new Date(sent.expiresAt), url: sent.url },
        { lang: ctx.lang },
      ),
  });
}
