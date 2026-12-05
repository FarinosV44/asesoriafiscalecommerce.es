"use server";

import { authCopy } from "@/content/platform/auth-copy";
import { site } from "@/content/site";
import { translateMfaError } from "@/lib/auth/errors";
import { validateTotp } from "@/lib/auth/validate";
import { disableTotp, unenrollFactor, type MfaApi } from "@/lib/mfa";
import { platformLang } from "@/lib/platform-i18n";
import { allowAccountSecurity } from "@/server/auth/limiters";
import { accessEmailMode, liveAccessDeps } from "@/server/auth/access-live";
import { callbackLink, RECOVERY_NEXT, requestPasswordResetCore } from "@/server/auth/email-access";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { queueMfaDisabledEmail } from "@/server/email/account-emails";
import { disableTwoFactorCore, type SecurityResult } from "@/server/email/security-ops";

/**
 * Retirada del segundo factor desde la pestaña Seguridad. Se hace AQUÍ, con el cliente de sesión del titular: el factor debe ser un
 * TOTP verificado suyo según Auth (no según el navegador), se exige un código vigente (Supabase pide aal2 para retirarlo) y el
 * aviso por correo solo sale si Auth confirma el cambio. «Desactivar» retira TODOS los TOTP verificados con ese único código: tras
 * comprobarlo la sesión es aal2, que es lo que Auth exige para retirar el resto, y dejar uno activo contradiría el botón. La
 * activación la completa el navegador (`notifyMfaEnabled` en `/acceso/mfa/activar/actions.ts`).
 */
export async function disableTwoFactor(factorId: string, code: string): Promise<SecurityResult> {
  const lang = await platformLang();
  const copy = authCopy(lang);
  const s = await verifiedAcceptedSession();
  if (!s) return { ok: false, message: copy.server.signInAgain };
  if (!allowAccountSecurity(s.user.id, "mfa-off")) return { ok: false, message: copy.server.tooMany };
  const mfa = s.supabase.auth.mfa as unknown as MfaApi;
  return disableTwoFactorCore(
    {
      factors: s.user.factors,
      messages: { factorFailed: copy.server.failed },
      validateCode: (c) => validateTotp(c, copy.validation),
      removeFactor: (id, c) => disableTotp(mfa, id, c),
      removeOthers: async (ids) => {
        for (const id of ids) await unenrollFactor(mfa, id);
      },
      translateError: (m) => translateMfaError(m, copy.errors),
      onDisabled: (id) => queueMfaDisabledEmail(s.user, id, lang),
    },
    factorId,
    code,
  );
}

/**
 * «Enviarme un enlace para poner una contraseña nueva». El cambio de contraseña NO se hace desde la sesión abierta: sin la
 * contraseña actual, una sesión robada la cambiaría y dejaría fuera al titular. En su lugar se manda, SOLO al correo de la cuenta
 * según Auth (nunca uno que llegue del navegador), el mismo enlace de recuperación de `/recuperar/`; la página de destino
 * (`/recuperar/nueva/`) exige que la sesión nazca de ese enlace, cierra las demás sesiones y avisa por correo. Sirve también a
 * quien entró con Google y quiere añadir una contraseña. Límite por titular además de los de IP y correo de la recuperación.
 */
export async function emailPasswordLink(): Promise<SecurityResult> {
  const lang = await platformLang();
  const copy = authCopy(lang);
  const s = await verifiedAcceptedSession();
  const email = s?.user.email;
  if (!s || !email) return { ok: false, message: copy.server.signInAgain };
  if (!allowAccountSecurity(s.user.id, "pw-link")) return { ok: false, message: copy.server.tooMany };
  if (accessEmailMode() === "app") {
    const r = await requestPasswordResetCore(await liveAccessDeps(), { email });
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  }
  // Sin Resend ni service role (desarrollo, entornos de prueba): Supabase envía el correo con su plantilla, con el cliente de sesión.
  try {
    const { error } = await s.supabase.auth.resetPasswordForEmail(email, { redirectTo: callbackLink(site.url, RECOVERY_NEXT) });
    return error ? { ok: false, message: copy.server.failed } : { ok: true };
  } catch {
    return { ok: false, message: copy.server.failed };
  }
}
