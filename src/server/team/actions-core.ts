import { z } from "zod";
import type { EntityRole } from "@/server/app/entity-core";
import { TeamError, type TeamErrorCode } from "./errors";
import type { InviteEmailContext, InviteResult } from "./invite-send";
import { inviteInputSchema, TEAM_ROLES, type InviteInput } from "./schema";
import { acceptInvitation, changeMemberRole, leaveEntity, removeMember, revokeInvitation, type TeamDeps } from "./service";

/**
 * Núcleo de las acciones de la pantalla de usuarios de la empresa (`/app/ajustes/usuarios/`) y de aceptar una invitación
 * (`/invitacion/continuar/`), sin Next ni Supabase: las acciones de servidor (`actions.ts`) lo cablean con la sesión real y las pruebas
 * lo ejercitan con dobles (mismo patrón que `entity-core.ts`). Reglas que no se discuten (auditorías de TEAM):
 *  - quien actúa sale SIEMPRE de la sesión (`gate`), nunca de la entrada: el formulario no aporta autor ni usuario;
 *  - `gate` hace, por este orden: sesión verificada, limitador, pertenencia a `entityId` (explícito, nunca la cookie) y rol mínimo.
 *    Devuelve «limited» (limitador agotado) o null (sin sesión, no es de la empresa o rol insuficiente: no se distingue);
 *  - lo que vuelve a la pantalla es un código cerrado, nunca el texto de la base ni el de un fallo (pueden llevar valores);
 *  - el token solo sale de la cookie (`AcceptEnv.token`), jamás de la entrada, y no figura en ningún resultado.
 * La base de datos vuelve a decidir cada acción (funciones `team_*` con el JWT de la persona, docs/TEAM.md).
 */
export type TeamActionCode = TeamErrorCode | "rate_limited" | "owner_only";
export type TeamActionFailure = { ok: false; code: TeamActionCode };

export interface Gate {
  /** Identificador de la persona que actúa, de la sesión. */
  userId: string;
  /** Cliente CON LA SESIÓN de esa persona (no service_role). */
  team: TeamDeps;
}

export interface TeamActionEnv {
  gate(entityId: unknown, min: EntityRole): Promise<Gate | "limited" | null>;
  /** Invita y avisa por correo (`inviteAndNotify`, con el idioma de quien invita ya fijado). */
  invite(team: TeamDeps, input: InviteInput, ctx: Pick<InviteEmailContext, "inviterId">): Promise<InviteResult>;
}

/** Códigos cerrados a partir de cualquier error: un `TeamError` conserva su código (y la pista de solo owner); lo demás es «unavailable». */
export function failureOf(e: unknown): TeamActionFailure {
  if (e instanceof TeamError) {
    if (e.code === "forbidden" && e.hint === "admin_role_owner_only") return { ok: false, code: "owner_only" };
    return { ok: false, code: e.code };
  }
  return { ok: false, code: "unavailable" };
}

async function guarded<T extends object>(env: TeamActionEnv, entityId: unknown, min: EntityRole, run: (g: Gate) => Promise<T>): Promise<({ ok: true } & T) | TeamActionFailure> {
  const g = await env.gate(entityId, min);
  if (g === "limited") return { ok: false, code: "rate_limited" };
  if (!g) return { ok: false, code: "forbidden" };
  try {
    return { ok: true, ...(await run(g)) };
  } catch (e) {
    return failureOf(e);
  }
}

export type InvitedOk = { ok: true; delivery: InviteResult["delivery"]; resend: boolean; role: InviteResult["role"] };

/** Invita (o reinvita). Owner y admin; la base decide además qué roles concede cada uno. La entrada se valida antes de pedir la guarda. */
export async function inviteCore(env: TeamActionEnv, raw: unknown): Promise<InvitedOk | TeamActionFailure> {
  // Solo se leen los tres campos del esquema: cualquier otro (inviterId, userId…) se ignora y no llega al servicio.
  const parsed = inviteInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "invalid" };
  const { entityId, email, role } = parsed.data;
  return guarded(env, entityId, "admin", async (g) => {
    const r = await env.invite(g.team, { entityId, email, role }, { inviterId: g.userId });
    return { delivery: r.delivery, resend: r.resend, role: r.role };
  });
}

const ids = z.object({ entityId: z.uuid(), invitationId: z.uuid() });
const memberIds = z.object({ entityId: z.uuid(), userId: z.uuid() });
const roleChange = memberIds.extend({ role: z.enum(TEAM_ROLES) });
const entityOnly = z.object({ entityId: z.uuid() });

export type ChangedOk = { ok: true; changed: boolean };

/** Revoca una invitación pendiente (idempotente: `changed` false si ya no lo estaba). Owner y admin. */
export async function revokeCore(env: TeamActionEnv, raw: unknown): Promise<ChangedOk | TeamActionFailure> {
  const p = ids.safeParse(raw);
  if (!p.success) return { ok: false, code: "invalid" };
  return guarded(env, p.data.entityId, "admin", async (g) => ({ changed: await revokeInvitation(g.team, p.data.entityId, p.data.invitationId) }));
}

/** Cambia el rol de un miembro. Owner (a cualquiera menos al owner y a sí mismo) y admin (member y viewer); la base lo vuelve a decidir. */
export async function changeRoleCore(env: TeamActionEnv, raw: unknown): Promise<ChangedOk | TeamActionFailure> {
  const p = roleChange.safeParse(raw);
  if (!p.success) return { ok: false, code: "invalid" };
  return guarded(env, p.data.entityId, "admin", async (g) => ({ changed: await changeMemberRole(g.team, p.data.entityId, p.data.userId, p.data.role) }));
}

/** Quita a un miembro (libera su plaza). Mismas reglas que cambiar el rol. */
export async function removeMemberCore(env: TeamActionEnv, raw: unknown): Promise<ChangedOk | TeamActionFailure> {
  const p = memberIds.safeParse(raw);
  if (!p.success) return { ok: false, code: "invalid" };
  return guarded(env, p.data.entityId, "admin", async (g) => ({ changed: await removeMember(g.team, p.data.entityId, p.data.userId) }));
}

/** La persona sale de la empresa (cualquier miembro menos el owner: la base lo rechaza con `owner_protected`). */
export async function leaveCore(env: TeamActionEnv, raw: unknown): Promise<ChangedOk | TeamActionFailure> {
  const p = entityOnly.safeParse(raw);
  if (!p.success) return { ok: false, code: "invalid" };
  return guarded(env, p.data.entityId, "viewer", async (g) => ({ changed: await leaveEntity(g.team, p.data.entityId) }));
}

// ─── Aceptar una invitación ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface AcceptEnv {
  /** Sesión verificada y limitador. «limited»: demasiados intentos; null: sin sesión (o segundo factor pendiente). No lee la cookie. */
  session(): Promise<{ userId: string; team: TeamDeps } | "limited" | null>;
  /** Token de la cookie de invitación, `__Host-ecc_invite` con https o `ecc_invite` en local (null si no hay, o si hay más de una). Se lee solo con sesión y cupo. */
  token(): Promise<string | null>;
}

/** Pistas que la pantalla sabe explicar; cualquier otra se descarta. */
const ACCEPT_HINTS = new Set(["unverified", "expired", "revoked", "accepted"]);

/** Estado del formulario de aceptar (`useActionState`): sin fallo todavía, o el código cerrado y su pista. */
export interface AcceptState {
  code: TeamActionCode | null;
  hint?: string;
}

export type AcceptOk ={ ok: true; entityId: string; alreadyMember: boolean; clearToken: true };
export type AcceptFailure = { ok: false; code: TeamActionCode; hint?: string; clearToken: boolean };

/**
 * Códigos tras los que se borra la cookie: solo «no encontrada» (el token no corresponde a nada). Con los demás se conserva: correo distinto,
 * plazas o fallo permiten reintentar, y caducada, revocada o usada se explican con la misma pantalla al recargar (si se borrara la cookie,
 * la recarga que sigue a la acción cambiaría el mensaje por un genérico «no encontrada»). El token ya no sirve y la cookie caduca a las 2 h.
 */
const FINAL_CODES = new Set<TeamActionCode>(["invitation_not_found"]);

/**
 * Acepta la invitación de la cookie con la sesión de la persona. SOLO la llama un POST explícito (Server Action del botón «Aceptar»): una
 * carga de página no cambia nada (M2). Un token ausente o mal formado responde «no encontrada» sin tocar la base. Devuelve `clearToken`
 * para que quien la cablea borre la cookie cuando ya no sirve.
 */
export async function acceptCore(env: AcceptEnv): Promise<AcceptOk | AcceptFailure> {
  const s = await env.session();
  if (s === "limited") return { ok: false, code: "rate_limited", clearToken: false };
  if (!s) return { ok: false, code: "forbidden", clearToken: false };
  const token = await env.token();
  try {
    const a = await acceptInvitation(s.team, token);
    return { ok: true, entityId: a.entityId, alreadyMember: a.alreadyMember, clearToken: true };
  } catch (e) {
    const f = failureOf(e);
    const hint = e instanceof TeamError && e.hint && ACCEPT_HINTS.has(e.hint) ? e.hint : undefined;
    return { ok: false, code: f.code, ...(hint ? { hint } : {}), clearToken: FINAL_CODES.has(f.code) };
  }
}
