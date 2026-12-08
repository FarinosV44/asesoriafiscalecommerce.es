"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { site } from "@/content/site";
import { LANG_COOKIE, isPlatformLang } from "@/lib/platform-lang";
import { safeNext } from "@/lib/safe-next";
import { createSessionClient } from "@/lib/supabase/server";
import { SECOND_STEP_COOKIE, SECOND_STEP_COOKIE_PATH } from "@/lib/auth/second-step-cookie";
import { clearOfferCookies } from "@/server/offers/links";

const ONE_YEAR_S = 60 * 60 * 24 * 365;

/**
 * Selector de idioma de la plataforma: fija la cookie `ecc_lang` (en|es) y vuelve a la página de origen. Funciona sin
 * JavaScript (formulario con botones). El idioma se valida contra la lista cerrada y el destino pasa por `safeNext`
 * (solo rutas del propio sitio): ni un idioma ni un destino inventados llegan a la cookie ni a la redirección.
 */
export async function setLanguage(formData: FormData): Promise<void> {
  const lang = formData.get("lang");
  const next = safeNext(typeof formData.get("next") === "string" ? (formData.get("next") as string) : null, "/acceso/");
  if (isPlatformLang(lang)) {
    (await cookies()).set(LANG_COOKIE, lang, { path: "/", maxAge: ONE_YEAR_S, sameSite: "lax", httpOnly: true, secure: site.url.startsWith("https://") });
  }
  redirect(next);
}

/** Cierra la sesión (Supabase borra las cookies) y vuelve a la pantalla de acceso. */
export async function signOut(): Promise<void> {
  const supabase = await createSessionClient();
  await supabase?.auth.signOut();
  // Si había una cookie de paso del segundo factor (D-085), se borra también (ruta /admin, la misma con la que se fijó). Ya va ligada a la sesión que se cierra.
  const store = await cookies();
  store.delete({ name: SECOND_STEP_COOKIE, path: SECOND_STEP_COOKIE_PATH });
  // Y la cookie de una oferta abierta en este navegador (las dos variantes, docs/OFFERS.md O3, L2): quien entre después no la hereda.
  clearOfferCookies((name, value, options) => store.set(name, value, options));
  redirect("/acceso/");
}
