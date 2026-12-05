/** Parte pura del idioma de la plataforma (D-066). Sin imports de servidor: la usan el cliente, el servidor y las pruebas. */
export const PLATFORM_LANGS = ["en", "es"] as const;
export type PlatformLang = (typeof PLATFORM_LANGS)[number];
export const DEFAULT_PLATFORM_LANG: PlatformLang = "en";

/** Cookie con la elección explícita de la persona (la escribe la acción del selector de idioma). */
export const LANG_COOKIE = "ecc_lang";

export const isPlatformLang = (v: unknown): v is PlatformLang => typeof v === "string" && (PLATFORM_LANGS as readonly string[]).includes(v);

/**
 * Mejor idioma de `Accept-Language` entre los de la plataforma, por calidad (q) y, a igualdad, por orden de aparición.
 * `en-GB` vale `en`; `es-419`, `es`. Cabeceras largas o mal formadas no lanzan: se ignora lo que no se entiende.
 */
export function bestAcceptLanguage(header: string | null | undefined): PlatformLang | null {
  if (!header || header.length > 500) return null;
  let best: { lang: PlatformLang; q: number } | null = null;
  for (const part of header.split(",").slice(0, 20)) {
    const [tag, ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isPlatformLang(primary)) continue;
    let q = 1;
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p);
      if (m) q = Number.isFinite(Number(m[1])) ? Number(m[1]) : 0;
    }
    if (q <= 0) continue;
    if (!best || q > best.q) best = { lang: primary, q };
  }
  return best?.lang ?? null;
}

/** Cookie válida (en|es) > Accept-Language > inglés. Una cookie con otro valor se ignora. */
export function resolvePlatformLang(input: { cookie?: string | null; acceptLanguage?: string | null }): PlatformLang {
  if (isPlatformLang(input.cookie)) return input.cookie;
  return bestAcceptLanguage(input.acceptLanguage) ?? DEFAULT_PLATFORM_LANG;
}
