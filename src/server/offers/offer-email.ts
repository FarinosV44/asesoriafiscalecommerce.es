import { site } from "@/content/site";
import { formatCents } from "@/lib/offers/money";
import { oneLine } from "@/server/email/escape";
import { renderEmailHtml, renderEmailText, type EmailContent, type EmailLang, type RenderOptions } from "@/server/email/layout";
import { formatMadridDateTime, type RenderedEmail } from "@/server/email/templates";
import { cleanUserText } from "@/server/team/invite-email";
import type { OfferInterval } from "./schema";

/**
 * Correo `offer_sent`: la propuesta personalizada con su enlace (docs/OFFERS.md, O2). Español de España e inglés natural (D-066): el
 * idioma lo elige quien envía (de la persona destinataria no sabemos nada y puede no tener cuenta).
 *
 * Contenido: referencia, título, importe SIN IVA (el IVA lo calcula Stripe Tax al pagar), periodicidad, vigencia y el botón. No lleva
 * las condiciones ni las partidas (se ven en la página de la oferta con el enlace), ni el correo del destinatario. El único enlace es el de
 * la oferta; su dominio es siempre `site.url` (esta plantilla no acepta un origen). El nombre del destinatario y el título los escribe el
 * personal: van saneados (cleanUserText) y la plantilla los escapa dentro de frases fijas. El asunto es fijo (solo la referencia).
 */
export interface OfferEmailInput {
  reference: string;
  title: string;
  recipientName?: string | null;
  amountCents: number;
  billingInterval: OfferInterval;
  expiresAt: Date;
  /** Enlace completo `/oferta/<token>/` (offerUrl). */
  url: string;
}

const INTERVAL: Record<EmailLang, Record<OfferInterval, string>> = {
  es: { one_off: "Pago único", month: "Cuota mensual", quarter: "Cuota trimestral", year: "Cuota anual" },
  en: { one_off: "One-off payment", month: "Monthly fee", quarter: "Quarterly fee", year: "Annual fee" },
};

/** La referencia es nuestra (ECC-O-AAAA-NNNN); aun así solo pasan letras, cifras y guiones al asunto. */
const safeReference = (r: string) => r.replace(/[^A-Za-z0-9-]/g, "").slice(0, 24);

export function renderOfferEmail(input: OfferEmailInput, opts: RenderOptions = {}): RenderedEmail {
  const lang: EmailLang = opts.lang === "en" ? "en" : "es";
  const o: RenderOptions = { ...opts, lang };
  const ref = safeReference(input.reference);
  const title = cleanUserText(input.title, 120) || ref;
  const name = cleanUserText(input.recipientName, 60);
  const amount = formatCents(input.amountCents, lang);
  const expires = formatMadridDateTime(input.expiresAt, lang);
  const interval = INTERVAL[lang][input.billingInterval] ?? INTERVAL[lang].one_off;

  const content: EmailContent =
    lang === "en"
      ? {
          preheader: "Your proposal is ready. Open it before the link expires.",
          heading: "You have a proposal from us",
          paragraphs: [
            name ? `Hello ${name},` : "Hello,",
            `We are sending you the proposal “${title}”. Open it with the button to see the items, the conditions and the price.`,
            "To accept and pay it you need an account. If you do not have one yet, you can create it in the same step, with this same email address.",
          ],
          card: {
            rows: [
              { label: "Reference", value: ref },
              { label: "Amount (excl. VAT)", value: amount },
              { label: "Billing", value: interval },
              { label: "Valid until", value: expires },
            ],
          },
          primary: { label: "View the proposal", href: input.url },
          showFallbackUrl: true,
          note: "Paying does not start the engagement: it is subject to us accepting it, and if we do not, we refund the full amount. VAT is calculated from your billing details when you pay. The link is personal: please do not forward it. If you were not expecting this proposal, ignore this email.",
          reason: `You are receiving this email because ${site.name} sent a proposal to this address. It is not marketing, and we will not write to you again about it unless we send you a new link.`,
        }
      : {
          preheader: "Tu propuesta está lista. Ábrela antes de que caduque el enlace.",
          heading: "Tienes una propuesta nuestra",
          paragraphs: [
            name ? `Hola ${name}:` : "Hola:",
            `Te enviamos la propuesta «${title}». Ábrela con el botón para ver las partidas, las condiciones y el precio.`,
            "Para aceptarla y pagarla necesitas una cuenta. Si todavía no la tienes, puedes crearla en el mismo paso, con este mismo correo.",
          ],
          card: {
            rows: [
              { label: "Referencia", value: ref },
              { label: "Importe (sin IVA)", value: amount },
              { label: "Cobro", value: interval },
              { label: "Válida hasta", value: expires },
            ],
          },
          primary: { label: "Ver la propuesta", href: input.url },
          showFallbackUrl: true,
          note: "Pagar no inicia el encargo: queda sujeto a que lo aceptemos y, si no lo aceptamos, te devolvemos el importe íntegro. El IVA se calcula con tus datos de facturación al pagar. El enlace es personal: no lo reenvíes. Si no esperabas esta propuesta, ignora este correo.",
          reason: `Recibes este correo porque ${site.name} ha enviado una propuesta a esta dirección. No es publicidad y no volveremos a escribirte sobre ella salvo que te enviemos un enlace nuevo.`,
        };

  const subject = lang === "en" ? `Proposal ${ref} from ${site.name}` : `Propuesta ${ref} de ${site.name}`;
  return { subject: oneLine(subject), html: renderEmailHtml(content, o), text: renderEmailText(content, o) };
}
