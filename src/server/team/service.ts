import "server-only";
import { z } from "zod";
import { isWellFormedLinkToken, type LinkToken } from "@/lib/security/link-token";
import { TeamError, teamErrorFrom } from "./errors";
import { cleanUserText } from "./invite-email";
import { invitationUrl } from "./links";
import { newTeamToken, teamTokenHash } from "./token-hash";
import {
  inviteInputSchema,
  TEAM_ROLES,
  teamListingSchema,
  type InviteInput,
  type MemberRole,
  type TeamListing,
  type TeamRole,
} from "./schema";

/**
 * Operaciones de los usuarios de la empresa (docs/TEAM.md). TODA la autorización vive en la base de datos: las funciones `team_*`
 * (SECURITY DEFINER) leen la identidad del JWT (auth.uid()), exigen sesión no anónima, segundo factor (mfa_ok) y rol en la empresa,
 * bloquean la fila de la empresa para contar plazas y no admiten parámetro de usuario ni de reloj: no hay forma de actuar «como otro».
 * Por eso el `db` de estas funciones es el cliente CON LA SESIÓN DEL USUARIO (no el de service_role). Este módulo valida la entrada
 * en la frontera, genera y hashea el token (en claro solo existe aquí y en el correo) y traduce los errores.
 *
 * Solo dos funciones usan el cliente de service_role: `lookupInvitation` (página de la invitación antes de iniciar sesión) y
 * `expireDueInvitations` (cron), que sí aceptan el reloj inyectado.
 */
export interface TeamRpcResult {
  data: unknown;
  error: { message?: string; code?: string; hint?: string } | null;
}
export interface TeamDb {
  rpc(fn: string, args?: Record<string, unknown>): PromiseLike<TeamRpcResult>;
}
export interface TeamDeps {
  db: TeamDb;
  /** Reloj inyectable para `lookupInvitation` y `expireDueInvitations`. Si falta, manda el de la base de datos. */
  now?: () => Date;
  /** Generador de tokens inyectable (pruebas). */
  newToken?: () => LinkToken;
}

const uuid = z.uuid();
const roleSchema = z.enum(TEAM_ROLES);
const clock = (d: TeamDeps) => (d.now ? d.now().toISOString() : null);

async function call<T = unknown>(deps: TeamDeps, fn: string, args: Record<string, unknown>): Promise<T> {
  let res: TeamRpcResult;
  try {
    res = await deps.db.rpc(fn, args);
  } catch {
    // Red caída o cliente roto: nunca se propaga el error original (podría llevar la URL o la cabecera).
    throw new TeamError("unavailable");
  }
  if (res.error) throw teamErrorFrom(fn, res.error);
  return res.data as T;
}

function parseId(id: unknown, what: string): string {
  const r = uuid.safeParse(id);
  if (!r.success) throw new TeamError("invalid", what);
  return r.data;
}

export interface Invited {
  invitationId: string;
  entityId: string;
  role: TeamRole;
  /** ISO. Siete días desde el envío (o desde el último reenvío). */
  expiresAt: string;
  /** Veces que se ha enviado (1 = primera). Sirve de clave de idempotencia del correo. */
  sendCount: number;
  /** true si ya había una pendiente para ese correo: se ha rotado el enlace y el anterior ya no vale. */
  resend: boolean;
  /** Correo normalizado (minúsculas, sin espacios): a quien hay que escribir. No se guarda en la base (solo huella y pista). */
  email: string;
  /** Nombre legal de la empresa, tal como está en la base (no lo aporta el cliente). Texto de usuario: sanearlo al escribirlo. */
  companyName: string;
  /** Nombre de quien invita, de su perfil en la base (null si no lo tiene). Texto de usuario. */
  inviterName: string | null;
  /** EL ENLACE EN CLARO: se entrega una vez (correo al invitado) y no se guarda ni se registra en ningún sitio. */
  token: string;
  url: string;
}

/**
 * Invita (o reinvita: rota el enlace y renueva los 7 días). Solo owner y admin de la empresa; el rol admin solo lo concede el owner;
 * miembros + pendientes ≤ plazas del plan. Devuelve el enlace en claro: quien llama lo mete en el correo y lo descarta.
 */
export async function inviteMember(deps: TeamDeps, input: InviteInput): Promise<Invited> {
  const parsed = inviteInputSchema.safeParse(input);
  if (!parsed.success) throw new TeamError("invalid", parsed.error.issues[0]?.path.join(".") || undefined);
  const { entityId, email, role } = parsed.data;
  const { token, hash } = (deps.newToken ?? newTeamToken)();
  const r = await call<Record<string, unknown>>(deps, "team_invite", { p_entity: entityId, p_email: email, p_role: role, p_token_hash: hash });
  const invitationId = z.uuid().safeParse(r?.id);
  const expiresAt = z.string().safeParse(r?.expires_at);
  const sendCount = z.number().int().safeParse(r?.send_count);
  const outRole = roleSchema.safeParse(r?.role);
  const companyName = z.string().safeParse(r?.company_name);
  const inviterName = z.string().nullable().safeParse(r?.inviter_name ?? null);
  if (!invitationId.success || !expiresAt.success || !sendCount.success || !outRole.success || !companyName.success || !inviterName.success) {
    throw new TeamError("unavailable");
  }
  return {
    invitationId: invitationId.data,
    entityId,
    role: outRole.data,
    expiresAt: expiresAt.data,
    sendCount: sendCount.data,
    resend: r.resend === true,
    email,
    companyName: companyName.data,
    inviterName: inviterName.data,
    token,
    url: invitationUrl(token),
  };
}

/** Equipo de una empresa: nombres y roles para cualquier miembro; correos, invitaciones, plazas y traza solo para owner y admin. */
export async function listTeam(deps: TeamDeps, entityId: string): Promise<TeamListing> {
  const raw = await call<unknown>(deps, "team_list", { p_entity: parseId(entityId, "entityId") });
  const r = teamListingSchema.safeParse(raw);
  if (!r.success) throw new TeamError("unavailable");
  const d = r.data;
  return {
    myRole: d.my_role,
    members: d.members.map((m) => ({ userId: m.user_id, role: m.role, joinedAt: m.joined_at, fullName: m.full_name, email: m.email, isMe: m.is_me })),
    invitations: d.invitations.map((i) => ({ id: i.id, role: i.role, status: i.status, emailHint: i.email_hint, invitedBy: i.invited_by, resentBy: i.resent_by, createdAt: i.created_at, lastSentAt: i.last_sent_at, expiresAt: i.expires_at, sendCount: i.send_count })),
    seats: d.seats,
    events: d.events.map((e) => ({ id: e.id, action: e.action, actorId: e.actor_id, targetUserId: e.target_user_id, invitationId: e.invitation_id, role: e.role, createdAt: e.created_at })),
  };
}

/** Revoca una invitación pendiente. Idempotente: false si ya estaba revocada o caducada. */
export async function revokeInvitation(deps: TeamDeps, entityId: string, invitationId: string): Promise<boolean> {
  return call<boolean>(deps, "team_revoke_invitation", { p_entity: parseId(entityId, "entityId"), p_invitation: parseId(invitationId, "invitationId") });
}

export interface Accepted {
  entityId: string;
  legalName: string;
  role: MemberRole;
  /** true si la cuenta ya era miembro (o ya había aceptado esta invitación): no se ha cambiado nada. */
  alreadyMember: boolean;
}

/**
 * Acepta por token. El token se hashea aquí (HMAC-SHA256 con el secreto del servidor, `teamTokenHash`) y solo viaja esa huella. La base exige que el correo VERIFICADO de la cuenta coincida con
 * el invitado (minúsculas y recorte, igualdad exacta), que no esté caducada ni usada, y vuelve a comprobar las plazas. Un token mal
 * formado responde igual que uno desconocido, sin tocar la base de datos.
 */
export async function acceptInvitation(deps: TeamDeps, token: unknown): Promise<Accepted> {
  if (!isWellFormedLinkToken(token)) throw new TeamError("invitation_not_found");
  const r = await call<Record<string, unknown>>(deps, "team_accept", { p_token_hash: teamTokenHash(token) });
  const parsed = z.object({ entity_id: z.uuid(), legal_name: z.string(), role: z.enum(["owner", "admin", "member", "viewer"]), already_member: z.boolean() }).safeParse(r);
  if (!parsed.success) throw new TeamError("unavailable");
  return { entityId: parsed.data.entity_id, legalName: parsed.data.legal_name, role: parsed.data.role, alreadyMember: parsed.data.already_member };
}

/** Cambia el rol de un miembro (false si ya lo tenía). Owner: a cualquiera menos al owner y a sí mismo; admin: solo member ↔ viewer. */
export async function changeMemberRole(deps: TeamDeps, entityId: string, userId: string, role: TeamRole): Promise<boolean> {
  const r = roleSchema.safeParse(role);
  if (!r.success) throw new TeamError("invalid", "role");
  return call<boolean>(deps, "team_change_role", { p_entity: parseId(entityId, "entityId"), p_user: parseId(userId, "userId"), p_role: r.data });
}

/** Quita a un miembro (false si ya no lo era). Mismas reglas de rol que cambiar el rol; libera su plaza. */
export async function removeMember(deps: TeamDeps, entityId: string, userId: string): Promise<boolean> {
  return call<boolean>(deps, "team_remove_member", { p_entity: parseId(entityId, "entityId"), p_user: parseId(userId, "userId") });
}

/** El usuario sale de la empresa. El owner no puede (transferir la propiedad queda fuera). */
export async function leaveEntity(deps: TeamDeps, entityId: string): Promise<boolean> {
  return call<boolean>(deps, "team_leave", { p_entity: parseId(entityId, "entityId") });
}

/** Mismos recortes que el correo de la invitación (invite-email.ts). */
export const LOOKUP_COMPANY_MAX = 80;
export const LOOKUP_INVITER_MAX = 60;

export interface PublicInvitation {
  legalName: string;
  /** Nombre de perfil de quien envió el enlace (puede no tener), ya saneado con cleanUserText (null si queda vacío). */
  inviterName: string | null;
  role: TeamRole;
  expiresAt: string;
  /** Estado efectivo: una pendiente con el enlace vencido sale `expired`. */
  status: "pending" | "accepted" | "revoked" | "expired";
}

/**
 * Para la página `/invitacion/<token>/` ANTES de iniciar sesión (cliente de service_role): empresa, rol, estado y el nombre de quien
 * envió el enlace (nunca su identificador ni su correo). Null si el token no tiene la forma o no existe: misma respuesta. No escribe.
 */
export async function lookupInvitation(deps: TeamDeps, token: unknown): Promise<PublicInvitation | null> {
  if (!isWellFormedLinkToken(token)) return null;
  const r = await call<Record<string, unknown> | null>(deps, "team_invitation_lookup", { p_token_hash: teamTokenHash(token), p_now: clock(deps) });
  if (r === null || r === undefined) return null;
  const parsed = z
    .object({ legal_name: z.string(), inviter_name: z.string().nullable(), role: roleSchema, expires_at: z.string(), status: z.enum(["pending", "accepted", "revoked", "expired"]) })
    .safeParse(r);
  if (!parsed.success) throw new TeamError("unavailable");
  // La página es pública (antes de iniciar sesión) y los dos nombres los escribió un usuario: se sanean aquí, en la frontera, igual que en el
  // correo (cleanUserText), para que ninguna pantalla reciba texto en bruto (sin «@», «://», «www.», direccionales ni invisibles).
  const inviter = cleanUserText(parsed.data.inviter_name, LOOKUP_INVITER_MAX);
  return { legalName: cleanUserText(parsed.data.legal_name, LOOKUP_COMPANY_MAX), inviterName: inviter === "" ? null : inviter, role: parsed.data.role, expiresAt: parsed.data.expires_at, status: parsed.data.status };
}

/** Barrido de caducidad (cron, cliente de service_role): devuelve cuántas pasó a «caducada». Idempotente. */
export async function expireDueInvitations(deps: TeamDeps): Promise<number> {
  const n = await call<unknown>(deps, "team_invitations_expire_due", { p_now: clock(deps) });
  if (typeof n !== "number" || !Number.isInteger(n) || n < 0) throw new TeamError("unavailable");
  return n;
}
