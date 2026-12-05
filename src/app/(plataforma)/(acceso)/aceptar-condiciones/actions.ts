"use server";

import { redirect } from "next/navigation";
import { platformLang } from "@/lib/platform-i18n";
import { acceptTermsCore, type AcceptState } from "@/server/auth/accept-terms";
import { queueWelcomeEmail } from "@/server/email/account-emails";
import { requireSessionUser } from "@/server/session";

/**
 * Registra la aceptación del aviso legal y la política de privacidad vigente del usuario con sesión (RPC accept_privacy_policy:
 * la hora y el usuario los pone la base de datos; solo la versión vigente y solo si aún no consta). Siempre se vuelve a comprobar
 * en el servidor, incluida la sesión (requireSessionUser: sin sesión → /acceso/; con segundo factor pendiente → desafío).
 */
export async function acceptTerms(_prev: AcceptState, formData: FormData): Promise<AcceptState> {
  const { supabase, user } = await requireSessionUser("/aceptar-condiciones/");
  const lang = await platformLang();
  const r = await acceptTermsCore(
    {
      rpc: (fn, args) => supabase.rpc(fn, args),
      alreadyAccepted: async () => {
        const { data } = await supabase.from("profiles").select("privacy_accepted_at").eq("id", user.id).maybeSingle();
        return Boolean(data?.privacy_accepted_at);
      },
      onFirstAcceptance: () => queueWelcomeEmail(user, lang),
    },
    formData.get("accepted"),
  );
  if (!r.ok) return r.state;
  redirect("/app/");
}
