import "server-only";
import { trackerCopy } from "@/content/platform/registration-tracker-copy";
import type { PhaseId, PhaseStatus } from "@/lib/registration/phases";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import { oneLine } from "@/server/email/escape";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent, type EmailLang } from "@/server/email/layout";
import type { RenderedEmail } from "@/server/email/templates";
import { formatDay } from "@/server/services/views";

/**
 * Correo `registration_phase` (D-093): avisa al cliente de que el equipo ha cambiado una fase del alta de su encargo. Español de España e inglés
 * natural (D-066); el idioma lo elige quien actualiza (la persona destinataria no tiene idioma guardado). Sale SOLO si la base de datos dice que
 * hubo un cambio real (`admin_registration_phase_set` devuelve `o_changed`); repetir el mismo estado no envía nada.
 *
 * Minimización: el correo lleva el nombre de la fase, el estado, la fecha del hito, la referencia del encargo y un enlace al área privada. NO lleva
 * la nota del equipo (se lee en el área privada, tras iniciar sesión), ni el nombre de la empresa, ni datos personales. El enlace es siempre
 * `site.url` (la plantilla no acepta un origen). La clave de idempotencia lleva la revisión de la fase: reintentar el mismo cambio no manda
 * dos correos y un cambio posterior (otra revisión) manda el suyo.
 */
export const REGISTRATION_EMAIL_DAILY_MAX = 20;

export const registrationDedupeKey = (engagementId: string, phase: PhaseId, revision: number) => `registration_phase:${engagementId}:${phase}:${revision}`;

/** La referencia es nuestra (ECC-E-AAAA-NNNN); aun así solo pasan letras, cifras y guiones al asunto. */
const safeReference = (r: string) => r.replace(/[^A-Za-z0-9-]/g, "").slice(0, 24);

export interface RegistrationEmailInput {
  engagementId: string;
  reference: string;
  phase: PhaseId;
  status: PhaseStatus;
  /** AAAA-MM-DD, solo con status = done. */
  on: string | null;
}

export function renderRegistrationPhaseEmail(input: RegistrationEmailInput, opts: { lang?: EmailLang } = {}): RenderedEmail {
  const lang: EmailLang = opts.lang === "es" ? "es" : "en";
  const c = trackerCopy(lang);
  const ref = safeReference(input.reference);
  const phase = oneLine(c.phases[input.phase].label);
  const state = input.status === "done" && input.on ? `${c.status.done} ${c.onDate(formatDay(input.on, lang))}` : c.status[input.status];
  const content: EmailContent =
    lang === "es"
      ? {
          preheader: `Actualización del alta: ${phase}`,
          heading: "Hay novedades en tu alta",
          paragraphs: [
            input.status === "done"
              ? `Hemos completado un paso del alta de tu encargo: ${phase}.`
              : input.status === "not_applicable"
                ? `Este paso del alta de tu encargo no aplica a tu empresa: ${phase}.`
                : `Hemos reabierto un paso del alta de tu encargo: ${phase}.`,
            "Puedes ver todos los pasos y los documentos que necesitamos en tu área privada.",
          ],
          card: { rows: [{ label: "Encargo", value: ref }, { label: "Paso", value: phase }, { label: "Estado", value: state }] },
          primary: { label: "Ver el seguimiento", href: absoluteUrl(`/app/servicios/encargos/${input.engagementId}/`) },
          showFallbackUrl: true,
          reason: "Te escribimos porque tienes un encargo con nosotros y el equipo ha actualizado su seguimiento.",
        }
      : {
          preheader: `Registration update: ${phase}`,
          heading: "There is news on your registration",
          paragraphs: [
            input.status === "done"
              ? `We have completed a step in your engagement's registration: ${phase}.`
              : input.status === "not_applicable"
                ? `This step of your engagement's registration does not apply to your company: ${phase}.`
                : `We have reopened a step in your engagement's registration: ${phase}.`,
            "You can see all the steps and the documents we need in your private area.",
          ],
          card: { rows: [{ label: "Engagement", value: ref }, { label: "Step", value: phase }, { label: "Status", value: state }] },
          primary: { label: "View progress", href: absoluteUrl(`/app/servicios/encargos/${input.engagementId}/`) },
          showFallbackUrl: true,
          reason: "We are writing because you have an engagement with us and our team has updated its progress.",
        };
  return { subject: lang === "es" ? `Actualización del alta: ${phase} (${ref})` : `Registration update: ${phase} (${ref})`, html: renderEmailHtml(content, { lang }), text: renderEmailText(content, { lang }) };
}

export interface RegistrationEmailContext {
  /** Titular del registro de correos: el propietario de la cuenta a la que se avisa. */
  userId: string;
  to: string | null;
  revision: number;
  lang?: EmailLang;
}

/** Envía el aviso por el camino normal de correos (reserva en email_log, envío con Idempotency-Key, anotación del resultado). Nunca lanza. */
export async function sendRegistrationPhaseEmail(deps: DeliverDeps, input: RegistrationEmailInput, ctx: RegistrationEmailContext): Promise<DeliverOutcome> {
  try {
    return await deliverAccountEmail(deps, {
      userId: ctx.userId,
      kind: "registration_phase",
      dedupeKey: registrationDedupeKey(input.engagementId, input.phase, ctx.revision),
      dailyMax: REGISTRATION_EMAIL_DAILY_MAX,
      to: ctx.to,
      render: () => renderRegistrationPhaseEmail(input, { lang: ctx.lang }),
    });
  } catch {
    return "failed";
  }
}
