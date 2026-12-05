import "server-only";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import type { EmailLang } from "@/server/email/layout";
import { renderEntityInviteEmail } from "./invite-email";
import { inviteMember, type Invited, type TeamDeps } from "./service";
import type { InviteInput } from "./schema";

/** Tope de invitaciones enviadas por persona que invita en 24 h (el de email_log_claim, hasta 50): frena el uso como lanzador de correo. */
export const INVITE_DAILY_MAX = 20;

/** Clave de idempotencia del correo: una por invitación y envío (reinvitar sube `sendCount` y es otro correo). */
export const inviteDedupeKey = (invitationId: string, sendCount: number) => `entity_invite:${invitationId}:${sendCount}`;

export interface InviteEmailContext {
  /** Quien invita (el titular del registro de envíos). */
  inviterId: string;
  /**
   * Idioma de quien invita. El nombre de la empresa y el de quien invita NO se aceptan aquí: salen de la base (team_invite los
   * devuelve), para que el texto de un correo con nuestra marca no lo decida quien llama. Tampoco hay origen: el enlace y el logotipo
   * son siempre los de `site.url`.
   */
  lang?: EmailLang;
}

/**
 * Envía el correo de una invitación ya creada por el camino normal de envíos (reserva en email_log, envío con Idempotency-Key, anotar
 * el resultado): repetir la misma invitación y el mismo `sendCount` devuelve «duplicate» sin escribir otra vez. Nunca lanza.
 */
export function sendInvitationEmail(deps: DeliverDeps, invited: Invited, ctx: InviteEmailContext): Promise<DeliverOutcome> {
  return deliverAccountEmail(deps, {
    userId: ctx.inviterId,
    kind: "entity_invite",
    dedupeKey: inviteDedupeKey(invited.invitationId, invited.sendCount),
    dailyMax: INVITE_DAILY_MAX,
    to: invited.email,
    render: () =>
      renderEntityInviteEmail(
        { companyName: invited.companyName, role: invited.role, inviterName: invited.inviterName, expiresAt: new Date(invited.expiresAt), url: invited.url },
        { lang: ctx.lang },
      ),
  });
}

export interface InviteResult {
  invitationId: string;
  role: Invited["role"];
  expiresAt: string;
  /** true si se reinvitó (había una pendiente para ese correo: el enlace anterior ya no vale). */
  resend: boolean;
  /**
   * Resultado del envío: «sent», «disabled» (sin Resend), «skipped» (no se intentó: la dirección no es válida para enviar),
   * «duplicate», «suppressed» (tope diario) o «failed». Ver DeliverOutcome. La pantalla debe tratar todo lo que no sea «sent» como
   * «la invitación existe pero el correo puede no haber salido» y ofrecer reenviar.
   */
  delivery: DeliverOutcome;
}

/**
 * Invita y avisa por correo. El enlace en claro no sale de aquí (ni se devuelve a la pantalla ni se registra): solo va en el correo.
 * Si el envío falla, la invitación queda creada; invitar otra vez al mismo correo rota el enlace y reenvía.
 */
export async function inviteAndNotify(
  team: TeamDeps,
  email: DeliverDeps,
  input: InviteInput,
  ctx: InviteEmailContext,
): Promise<InviteResult> {
  const invited = await inviteMember(team, input);
  const delivery = await sendInvitationEmail(email, invited, ctx);
  return { invitationId: invited.invitationId, role: invited.role, expiresAt: invited.expiresAt, resend: invited.resend, delivery };
}
