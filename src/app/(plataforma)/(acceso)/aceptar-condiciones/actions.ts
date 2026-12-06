"use server";

import { redirect } from "next/navigation";
import { platformLang } from "@/lib/platform-i18n";
import { acceptanceDestination, INVITATION_RETURN_PATH } from "@/lib/auth/terms";
import { acceptTermsCore, type AcceptState } from "@/server/auth/accept-terms";
import { queueWelcomeEmail } from "@/server/email/account-emails";
import { assertSameOrigin } from "@/server/request-origin";
import { readLegalProfile, requireSessionUser } from "@/server/session";

/**
 * Registra la aceptación de las condiciones de uso y del encargo de tratamiento vigentes (RPC accept_terms: la hora y el usuario los
 * pone la base de datos; solo la versión vigente, solo con la declaración empresarial) y, si aún no constaba, la política de
 * privacidad (RPC accept_privacy_policy). La versión no viene del formulario: la fija el servidor (TERMS_VERSION). Siempre se vuelve
 * a comprobar en el servidor, incluida la sesión (requireSessionUser: sin sesión → /acceso/; con segundo factor pendiente →
 * desafío). Esta acción y su página son las únicas que dejan pasar a quien aún no ha aceptado (allowPendingTerms).
 * Antes de nada, el origen de la petición (assertSameOrigin, como las acciones del panel): otro origen recibe la 404.
 */
export async function acceptTerms(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  await assertSameOrigin();
  const { supabase, user } = await requireSessionUser("/aceptar-condiciones/", { allowPendingTerms: true });
  const lang = await platformLang();
  const r = await acceptTermsCore(
    {
      rpc: (fn, args) => supabase.rpc(fn, args),
      readProfile: () => readLegalProfile(supabase, user.id),
      onFirstAcceptance: () => queueWelcomeEmail(user, lang),
    },
    { terms: formData.get("terms"), business: formData.get("business"), privacy: formData.get("privacy") },
  );
  if (!r.ok) return r.state;
  const dest = acceptanceDestination(formData.get("next"));
  // Volver a la invitación NO usa redirect(): Next dibujaría la página de destino dentro de la respuesta de esta acción con las cookies de
  // ESTA petición (`/aceptar-condiciones/`). Con https la cookie `__Host-ecc_invite` (`Path=/`) sí viaja ahí, pero en local por http la `ecc_invite`
  // (ruta `/invitacion/`) no, y saldría «no encontrada»: la navegación completa vale para las dos variantes.
  // Se devuelve el destino y el formulario hace una navegación completa.
  if (dest === INVITATION_RETURN_PATH) return { error: null, hardNavigateTo: INVITATION_RETURN_PATH };
  redirect(dest);
}
