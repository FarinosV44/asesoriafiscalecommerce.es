"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { platformLang } from "@/lib/platform-i18n";
import { createSessionClient } from "@/lib/supabase/server";
import { allowProfileUpdate } from "@/server/auth/limiters";
import { verifiedAcceptedSession } from "@/server/app/guard";
import { SIGN_OUT_FAILED_QUERY } from "@/server/app/security-view";
import { saveCompanyProfileCore, type SaveProfileResult } from "@/server/app/profile";

/**
 * Guarda empresa, país, NIF-IVA y nombre del titular (incorporación y Ajustes). Una acción de servidor se puede invocar sin pasar
 * por la página: la sesión se comprueba aquí y todo lo que llega del navegador se valida de nuevo. El identificador del perfil
 * sale de la sesión, nunca del formulario; RLS y el GRANT por columna de `profiles` hacen el resto.
 */
export async function saveCompanyProfile(input: { fullName?: string; companyName: string; country: string; vatNumber: string }): Promise<SaveProfileResult> {
  const lang = await platformLang();
  const s = await verifiedAcceptedSession();
  const result = await saveCompanyProfileCore(
    {
      lang,
      signedIn: Boolean(s),
      allow: () => (s ? allowProfileUpdate(s.user.id) : true),
      update: async (patch) => (await s!.supabase.from("profiles").update(patch).eq("id", s!.user.id).select("id")),
    },
    input,
  );
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

/**
 * «Cerrar sesión en todos los dispositivos»: `scope: "global"` revoca todas las sesiones del titular en Supabase Auth (las
 * demás dejan de renovarse; su JWT sigue siendo válido hasta que caduque, como máximo una hora por defecto). Vuelve a /acceso/; si Auth devuelve un error, vuelve a /app/seguridad/ con un aviso (las sesiones siguen abiertas); el ancla `#actividad` lleva la vista a la tarjeta donde está el aviso, que si no queda fuera de pantalla.
 */
export async function signOutEverywhere(): Promise<void> {
  const supabase = await createSessionClient();
  // Si Auth falla (5xx, red), supabase-js devuelve { error } y NO revoca nada: volver a /acceso/ haría creer que todo se cerró.
  const res = await supabase?.auth.signOut({ scope: "global" });
  if (res?.error) redirect(`/app/seguridad/?${SIGN_OUT_FAILED_QUERY}#actividad`);
  redirect("/acceso/");
}
