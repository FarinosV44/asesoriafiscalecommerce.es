"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/server/request-origin";
import { rememberActiveEntity } from "@/server/app/entity-cookie";
import { verifiedSession } from "@/server/app/guard";
import { allowInvitationAccept } from "@/server/auth/limiters";
import { acceptCore, type AcceptState } from "@/server/team/actions-core";
import { teamSessionDeps } from "@/server/team/deps";
import { INVITATION_CONTINUE_PATH, INVITATION_COOKIE, invitationCookieOptions } from "@/server/team/links";
import { createSessionClient } from "@/lib/supabase/server";

/**
 * Acepta la invitación. ES EL ÚNICO camino que cambia algo (POST explícito del botón «Aceptar»): abrir la página no acepta nada. El
 * token sale SOLO de la cookie `ecc_invite` (el formulario no lleva ni lee ningún campo), la persona sale de la sesión, y primero se
 * comprueba el origen, la sesión verificada y el limitador; después `team_accept` (cliente de la SESIÓN, no service_role) vuelve a
 * exigir correo verificado igual al invitado, plazas y condiciones aceptadas. La cookie se borra al aceptar y cuando la invitación ya no
 * sirve (caducada, revocada, usada, desconocida); con correo distinto, plazas o un fallo se conserva para reintentar. Nunca se
 * devuelve texto de la base ni el token.
 */
export async function acceptInvitationAction(_prev: AcceptState, _form: FormData): Promise<AcceptState> {
  await assertSameOrigin();
  const store = await cookies();
  const result = await acceptCore({
    session: async () => {
      const s = await verifiedSession();
      if (!s) return null;
      return allowInvitationAccept(s.user.id) ? { userId: s.user.id, team: teamSessionDeps(s.supabase) } : "limited";
    },
    token: async () => store.get(INVITATION_COOKIE)?.value ?? null,
  });
  if (result.clearToken) store.set(INVITATION_COOKIE, "", { ...invitationCookieOptions(), maxAge: 0 });
  if (!result.ok) return { code: result.code, ...(result.hint ? { hint: result.hint } : {}) };
  await rememberActiveEntity(result.entityId);
  revalidatePath("/app", "layout");
  redirect("/app/");
}

/**
 * «¿No es la cuenta correcta?»: cierra la sesión y vuelve a iniciar sesión con destino de nuevo en la invitación (la cookie `ecc_invite`
 * se conserva: sigue siendo de la misma persona y caduca sola a las 2 h).
 */
export async function signOutForInvitation(): Promise<void> {
  await assertSameOrigin();
  const supabase = await createSessionClient();
  await supabase?.auth.signOut();
  redirect(`/acceso/?next=${encodeURIComponent(INVITATION_CONTINUE_PATH)}`);
}
