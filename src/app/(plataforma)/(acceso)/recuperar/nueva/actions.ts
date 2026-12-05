"use server";

import { redirect } from "next/navigation";
import { platformLang } from "@/lib/platform-i18n";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { allowAccountSecurity } from "@/server/auth/limiters";
import { setNewPasswordCore, type PasswordResult } from "@/server/auth/password";
import { queuePasswordChangedEmail } from "@/server/email/account-emails";
import { recentLinkSession } from "@/server/email/amr";

/**
 * Contraseña nueva tras el enlace de recuperación. Se cambia AQUÍ, con el cliente de sesión del titular (la sesión nace del
 * enlace de un solo uso; con segundo factor, solo vale una vez superado el desafío). El aviso por correo solo sale si Supabase
 * Auth confirma el cambio. Una acción de servidor se puede invocar sin pasar por la página: la sesión se comprueba aquí, y solo
 * vale una nacida hace poco de un enlace del correo (amr verificado, S2); si no, se manda a pedir otro enlace. Tras el cambio se
 * cierran las demás sesiones del titular.
 */
export async function setNewPassword(password: string): Promise<PasswordResult> {
  const lang = await platformLang();
  const supabase = await createSessionClient();
  const state = supabase ? await sessionMfaState(supabase) : null;
  const ok = supabase && state && !state.blocked;
  const result = await setNewPasswordCore(
    {
      lang,
      signedIn: Boolean(ok),
      linkSession: Boolean(state && recentLinkSession(state.amr, Date.now())),
      allow: () => (state ? allowAccountSecurity(state.user.id, "password") : true),
      updatePassword: (pw) => supabase!.auth.updateUser({ password: pw }),
      signOutOthers: () => supabase!.auth.signOut({ scope: "others" }),
      onChanged: () => state && queuePasswordChangedEmail(state.user, lang),
    },
    password,
  );
  if (!result.ok && result.expired) redirect("/recuperar/");
  return result;
}
