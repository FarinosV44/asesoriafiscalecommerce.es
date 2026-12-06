"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/server/request-origin";
import { requireSessionUser } from "@/server/session";
import { rememberActiveEntity } from "@/server/app/entity-cookie";
import { allowInvitationAccept } from "@/server/auth/limiters";
import { acceptCore, type AcceptState } from "@/server/team/actions-core";
import { teamSessionDeps } from "@/server/team/deps";
import { INVITATION_CONTINUE_PATH, clearInvitationCookies, invitationCookieName, singleInvitationCookie } from "@/server/team/links";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Acepta la invitación. ES EL ÚNICO camino que cambia algo (POST explícito del botón «Aceptar»): abrir la página no acepta nada. El
 * token sale SOLO de la cookie de invitación (`__Host-ecc_invite` con https, `ecc_invite` en local) (el formulario no lleva ni lee ningún campo; con más de una cookie con ese nombre se
 * trata como «no encontrada»), la persona sale de la sesión, y primero se comprueba el origen, la sesión (`requireSessionUser`: segundo
 * factor y condiciones vigentes; sin ellas redirige a /aceptar-condiciones/ con vuelta a esta invitación) y el limitador; después
 * `team_accept` (cliente de la SESIÓN, no service_role) vuelve a exigir correo verificado igual al invitado, plazas y condiciones. La
 * cookie se borra (TODAS sus variantes, los dos nombres, no solo la propia) al aceptar y cuando el token no corresponde a ninguna invitación o hay cookies repetidas; con correo distinto,
 * plazas, condiciones o un fallo se conserva para reintentar, y caducada, revocada o usada también (la pantalla las explica al
 * recargar). Nunca se devuelve texto de la base ni el token.
 */
export async function acceptInvitationAction(_prev: AcceptState, _form: FormData): Promise<AcceptState> {
  await assertSameOrigin();
  const store = await cookies();
  const result = await acceptCore({
    session: async () => {
      const s = await requireSessionUser(INVITATION_CONTINUE_PATH);
      return allowInvitationAccept(s.user.id) ? { userId: s.user.id, team: teamSessionDeps(s.supabase) } : "limited";
    },
    token: async () => singleInvitationCookie((await headers()).get("cookie"), store.get(invitationCookieName())?.value),
  });
  if (result.clearToken) clearInvitationCookies((name, value, options) => store.set(name, value, options));
  if (!result.ok) return { code: result.code, ...(result.hint ? { hint: result.hint } : {}) };
  await rememberActiveEntity(result.entityId);
  revalidatePath("/app", "layout");
  redirect("/app/");
}

/**
 * «¿No es la cuenta correcta?»: cierra la sesión y vuelve a iniciar sesión con destino de nuevo en la invitación (la cookie de invitación, `__Host-ecc_invite` con https o `ecc_invite` en local,
 * se conserva: sigue siendo de la misma persona y caduca sola a las 2 h).
 */
export async function signOutForInvitation(): Promise<void> {
  await assertSameOrigin();
  const supabase = await createSessionClient();
  await supabase?.auth.signOut();
  redirect(`/acceso/?next=${encodeURIComponent(INVITATION_CONTINUE_PATH)}`);
}
