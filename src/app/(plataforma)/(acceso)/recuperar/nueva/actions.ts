"use server";

import { platformLang } from "@/lib/platform-i18n";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { allowAccountSecurity } from "@/server/auth/limiters";
import { setNewPasswordCore, type PasswordResult } from "@/server/auth/password";
import { queuePasswordChangedEmail } from "@/server/email/account-emails";

/**
 * Contraseña nueva tras el enlace de recuperación. Se cambia AQUÍ, con el cliente de sesión del titular (la sesión nace del
 * enlace de un solo uso; con segundo factor, solo vale una vez superado el desafío). El aviso por correo solo sale si Supabase
 * Auth confirma el cambio. Una acción de servidor se puede invocar sin pasar por la página: la sesión se comprueba aquí.
 */
export async function setNewPassword(password: string): Promise<PasswordResult> {
  const lang = await platformLang();
  const supabase = await createSessionClient();
  const state = supabase ? await sessionMfaState(supabase) : null;
  const ok = supabase && state && !state.blocked;
  return setNewPasswordCore(
    {
      lang,
      signedIn: Boolean(ok),
      allow: () => (state ? allowAccountSecurity(state.user.id, "password") : true),
      updatePassword: (pw) => supabase!.auth.updateUser({ password: pw }),
      onChanged: () => state && queuePasswordChangedEmail(state.user),
    },
    password,
  );
}
