"use server";

import { platformLang } from "@/lib/platform-i18n";
import { sessionMfaState } from "@/lib/supabase/mfa-session";
import { createSessionClient } from "@/lib/supabase/server";
import { queueMfaEnabledEmail } from "@/server/email/account-emails";

/**
 * Tras activar el 2FA en el navegador (el desafío sube la sesión a aal2 en su propio cliente): el servidor solo avisa por
 * correo si Auth refleja un factor TOTP verificado reciente (mfaEnabledChange). Nunca devuelve error: el aviso no puede
 * romper el flujo. Sin sesión, o con el segundo factor pendiente, no hace nada.
 */
export async function notifyMfaEnabled(): Promise<void> {
  try {
    const supabase = await createSessionClient();
    if (!supabase) return;
    const state = await sessionMfaState(supabase);
    if (state && !state.blocked) queueMfaEnabledEmail(state.user, await platformLang());
  } catch {
    // silencioso
  }
}
