import "server-only";
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, resolvePlatformLang, type PlatformLang } from "./platform-lang";

/**
 * Idioma de la plataforma (D-066: el inglés es el primer idioma; el español, el segundo). Las rutas de la plataforma van sin
 * prefijo de idioma, así que el idioma sale de la cookie `ecc_lang` (la fija el selector de idioma) y, si no hay cookie, de
 * `Accept-Language`. Por defecto, inglés. La parte pura vive en `platform-lang.ts` (sin `server-only`, para el cliente y las pruebas).
 */
export { LANG_COOKIE, PLATFORM_LANGS, DEFAULT_PLATFORM_LANG, resolvePlatformLang, bestAcceptLanguage, isPlatformLang, type PlatformLang } from "./platform-lang";

/** Idioma de la petición en curso. Solo servidor (lee cookies y cabeceras: hace dinámica la página). */
export async function platformLang(): Promise<PlatformLang> {
  const [store, h] = await Promise.all([cookies(), headers()]);
  return resolvePlatformLang({ cookie: store.get(LANG_COOKIE)?.value, acceptLanguage: h.get("accept-language") });
}
