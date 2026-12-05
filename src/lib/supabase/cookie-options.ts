/**
 * Opciones de las cookies de sesión de Supabase (@supabase/ssr las mezcla con las suyas: path «/», SameSite Lax, 400 días).
 * `Secure` solo en producción (siempre HTTPS, D-027): la cookie de sesión nunca viaja por HTTP en claro. En desarrollo, sobre
 * http://localhost, queda sin `Secure` para que la sesión funcione. Sin `server-only`: la usan el navegador, el servidor y el proxy.
 */
export function supabaseCookieOptions(nodeEnv: string | undefined = process.env.NODE_ENV): { secure: boolean } {
  return { secure: nodeEnv === "production" };
}
