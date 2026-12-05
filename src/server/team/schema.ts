import { z } from "zod";

/** Roles que se pueden conceder. `owner` es único (el propietario de facturación) y no se concede: transferir la propiedad queda fuera. */
export const TEAM_ROLES = ["admin", "member", "viewer"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export type MemberRole = TeamRole | "owner";

/**
 * Normaliza un correo como la base: recorta y pasa a minúsculas; SOLO ASCII imprimible (sin letras con tilde, homógrafos ni
 * caracteres invisibles: la huella de la base compara bytes), con la MISMA forma que `isValidAddress` (src/server/email/resend.ts):
 * lo que aquí vale se puede enviar. Una sola arroba, parte local sin espacios, comas, punto y coma, dos puntos, paréntesis,
 * corchetes, barra invertida ni comillas; dominio de etiquetas alfanuméricas (con guiones en medio) separadas por puntos; sin «{{»
 * ni «}}»; como mucho 254 caracteres. Devuelve null si no vale. No quita el «+alias»: la
 * coincidencia al aceptar es exacta (docs/TEAM.md).
 */
export function normaliseInviteEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (v.length > 254 || /[^\u0020-\u007e]/.test(v) || /\{\{|\}\}/.test(v)) return null;
  return /^[^@\s<>",;:()'\\[\]]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(v) ? v : null;
}

const email = z
  .string()
  .max(400)
  .transform((v, ctx) => {
    const n = normaliseInviteEmail(v);
    if (!n) ctx.addIssue({ code: "custom", message: "email" });
    return n ?? "";
  });

export const inviteInputSchema = z.object({
  entityId: z.uuid(),
  email,
  role: z.enum(TEAM_ROLES),
});
export type InviteInput = z.input<typeof inviteInputSchema>;

/** Lo que devuelve team_list (validado al leerlo: si la base respondiera otra forma, es un fallo, no un dato). */
const memberSchema = z.object({
  user_id: z.uuid(),
  role: z.enum(["owner", "admin", "member", "viewer"]),
  joined_at: z.string(),
  full_name: z.string().nullable(),
  email: z.string().nullable(),
  is_me: z.boolean(),
});
const invitationSchema = z.object({
  id: z.uuid(),
  role: z.enum(TEAM_ROLES),
  /** Pista del correo invitado (primera letra, ••• y dominio). */
  email_hint: z.string().max(260),
  invited_by: z.uuid().nullable(),
  resent_by: z.uuid().nullable(),
  status: z.enum(["pending", "accepted", "revoked", "expired"]),
  created_at: z.string(),
  last_sent_at: z.string(),
  expires_at: z.string(),
  send_count: z.number().int(),
});
const eventSchema = z.object({
  id: z.number().int(),
  action: z.enum(["invite", "reinvite", "revoke", "accept", "role_change", "remove", "leave"]),
  actor_id: z.uuid().nullable(),
  target_user_id: z.uuid().nullable(),
  invitation_id: z.uuid().nullable(),
  role: z.enum(["owner", "admin", "member", "viewer"]).nullable(),
  created_at: z.string(),
});
export const teamListingSchema = z.object({
  my_role: z.enum(["owner", "admin", "member", "viewer"]),
  members: z.array(memberSchema),
  invitations: z.array(invitationSchema),
  seats: z.object({ used: z.number().int(), limit: z.number().int().nullable() }).nullable(),
  events: z.array(eventSchema),
});

export interface TeamMember {
  userId: string;
  role: MemberRole;
  joinedAt: string;
  fullName: string | null;
  /** Solo lo ve quien gestiona (owner y admin); para el resto, null. */
  email: string | null;
  isMe: boolean;
}
export interface TeamInvitation {
  id: string;
  role: TeamRole;
  /** Pista para reconocer a quién se invitó, p. ej. «l•••@acme.test». Se guarda con la fila y se borra con ella. */
  emailHint: string;
  /** Quién invitó la primera vez (null si su cuenta se borró). */
  invitedBy: string | null;
  /** Quién envió el último enlace, si alguien reenvió (null si nadie, o si su cuenta se borró). */
  resentBy: string | null;
  /** Estado efectivo: una pendiente con el enlace vencido figura como `expired` aunque el barrido aún no la haya marcado. */
  status: "pending" | "accepted" | "revoked" | "expired";
  createdAt: string;
  lastSentAt: string;
  expiresAt: string;
  sendCount: number;
}
export interface TeamEvent {
  id: number;
  action: "invite" | "reinvite" | "revoke" | "accept" | "role_change" | "remove" | "leave";
  actorId: string | null;
  targetUserId: string | null;
  /** La invitación a la que se refiere (invite, reinvite, revoke y accept). */
  invitationId: string | null;
  role: MemberRole | null;
  createdAt: string;
}
export interface TeamListing {
  myRole: MemberRole;
  members: TeamMember[];
  /** Vacío para quien no gestiona. */
  invitations: TeamInvitation[];
  /** Plazas ocupadas y límite del plan (null = sin límite); null para quien no gestiona. */
  seats: { used: number; limit: number | null } | null;
  events: TeamEvent[];
}
