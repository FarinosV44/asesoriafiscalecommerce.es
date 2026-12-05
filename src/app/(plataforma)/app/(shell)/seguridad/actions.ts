"use server";

import { authCopy } from "@/content/platform/auth-copy";
import { translateMfaError } from "@/lib/auth/errors";
import { validateTotp } from "@/lib/auth/validate";
import { disableTotp, type MfaApi } from "@/lib/mfa";
import { platformLang } from "@/lib/platform-i18n";
import { allowAccountSecurity } from "@/server/auth/limiters";
import { verifiedSession } from "@/server/app/guard";
import { queueMfaDisabledEmail } from "@/server/email/account-emails";
import { disableTwoFactorCore, type SecurityResult } from "@/server/email/security-ops";

/**
 * Retirada del segundo factor desde la pestaña Seguridad. Se hace AQUÍ, con el cliente de sesión del titular: el factor debe ser un
 * TOTP verificado suyo según Auth (no según el navegador), se exige un código vigente (Supabase pide aal2 para retirarlo) y el
 * aviso por correo solo sale si Auth confirma el cambio. La activación la completa el navegador (`notifyMfaEnabled` en
 * `/acceso/mfa/activar/actions.ts`); el cambio de contraseña reutiliza `setNewPassword` de `/recuperar/nueva/actions.ts`.
 */
export async function disableTwoFactor(factorId: string, code: string): Promise<SecurityResult> {
  const lang = await platformLang();
  const copy = authCopy(lang);
  const s = await verifiedSession();
  if (!s) return { ok: false, message: copy.server.signInAgain };
  if (!allowAccountSecurity(s.user.id, "mfa-off")) return { ok: false, message: copy.server.tooMany };
  return disableTwoFactorCore(
    {
      factors: s.user.factors,
      validateCode: (c) => validateTotp(c, copy.validation),
      removeFactor: (id, c) => disableTotp(s.supabase.auth.mfa as unknown as MfaApi, id, c),
      translateError: (m) => translateMfaError(m, copy.errors),
      onDisabled: (id) => queueMfaDisabledEmail(s.user, id),
    },
    factorId,
    code,
  );
}
