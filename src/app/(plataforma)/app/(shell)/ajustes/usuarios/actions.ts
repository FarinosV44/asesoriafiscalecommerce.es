"use server";

import { revalidatePath } from "next/cache";
import { platformLang } from "@/lib/platform-i18n";
import { assertSameOrigin } from "@/server/request-origin";
import { requireEntityAccess } from "@/server/app/entity";
import type { EntityRole } from "@/server/app/entity-core";
import { verifiedSession } from "@/server/app/guard";
import { allowTeamAction } from "@/server/auth/limiters";
import { liveDeliverDeps } from "@/server/email/account-emails";
import { changeRoleCore, inviteCore, leaveCore, removeMemberCore, revokeCore, type ChangedOk, type Gate, type InvitedOk, type TeamActionEnv, type TeamActionFailure } from "@/server/team/actions-core";
import { teamSessionDeps } from "@/server/team/deps";
import { inviteAndNotify } from "@/server/team/invite-send";

/**
 * Acciones de la pantalla de usuarios de la empresa (`/app/ajustes/usuarios/`). Cada una se puede invocar por POST sin pasar por la
 * página, así que cada una: comprueba el origen (`assertSameOrigin`, como las acciones del panel), pide la sesión verificada, aplica
 * el limitador ANTES de leer las pertenencias, comprueba la pertenencia a `entityId` (explícito, nunca la cookie de empresa activa) y
 * el rol mínimo con `requireEntityAccess`, y llama a las funciones `team_*` con el cliente de la SESIÓN de la persona (nunca
 * service_role): la base vuelve a decidir con el JWT. Quien invita o actúa sale de la sesión, jamás del formulario. Lo que vuelve a la
 * pantalla es un código cerrado (docs/TEAM.md). La lógica está en `src/server/team/actions-core.ts` (probada con dobles).
 */
async function gate(entityId: unknown, min: EntityRole): Promise<Gate | "limited" | null> {
  const s = await verifiedSession();
  if (!s) return null;
  if (!allowTeamAction(s.user.id)) return "limited";
  const access = await requireEntityAccess(entityId, min);
  return access ? { userId: access.user.id, team: teamSessionDeps(access.supabase) } : null;
}

async function env(): Promise<TeamActionEnv> {
  const lang = await platformLang();
  return { gate, invite: (team, input, ctx) => inviteAndNotify(team, liveDeliverDeps(), input, { inviterId: ctx.inviterId, lang }) };
}

const done = <T extends { ok: boolean }>(r: T): T => {
  if (r.ok) revalidatePath("/app/ajustes/usuarios/");
  return r;
};

/** Invita (o reenvía: reinvitar rota el enlace). Owner y admin. El correo sale por el camino normal de envíos, con tope diario. */
export async function inviteUser(input: { entityId: string; email: string; role: string }): Promise<InvitedOk | TeamActionFailure> {
  await assertSameOrigin();
  return done(await inviteCore(await env(), input));
}

/** Revoca una invitación pendiente. Owner y admin. */
export async function revokeUserInvitation(input: { entityId: string; invitationId: string }): Promise<ChangedOk | TeamActionFailure> {
  await assertSameOrigin();
  return done(await revokeCore(await env(), input));
}

/** Cambia el rol de un miembro. Owner (a cualquiera menos al owner y a sí mismo) y admin (member y viewer). */
export async function changeUserRole(input: { entityId: string; userId: string; role: string }): Promise<ChangedOk | TeamActionFailure> {
  await assertSameOrigin();
  return done(await changeRoleCore(await env(), input));
}

/** Quita a un miembro de la empresa. Mismas reglas que cambiar el rol. */
export async function removeUser(input: { entityId: string; userId: string }): Promise<ChangedOk | TeamActionFailure> {
  await assertSameOrigin();
  const r = done(await removeMemberCore(await env(), input));
  return r;
}

/** La persona sale de la empresa. Cualquier miembro menos el owner. El destino (la lista de empresas) lo decide el cliente. */
export async function leaveCompany(input: { entityId: string }): Promise<ChangedOk | TeamActionFailure> {
  await assertSameOrigin();
  const r = await leaveCore(await env(), input);
  if (r.ok) revalidatePath("/app", "layout");
  return r;
}
