/**
 * Foto de perfil para el avatar de la cuenta: `avatar_url` o `picture` de los metadatos del usuario (las rellena Google al registrarse
 * con él). Solo se acepta una URL https de un subdominio de `googleusercontent.com` (el origen que admite la CSP, sin puerto ni
 * credenciales): los metadatos los puede editar la propia persona y nada más debe llegar a un `<img>`. Sin foto válida, `null`.
 */
const AVATAR_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.googleusercontent\.com$/;

export function accountAvatarUrl(metadata: Record<string, unknown> | null | undefined): string | null {
  for (const key of ["avatar_url", "picture"]) {
    const raw = metadata?.[key];
    if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) continue;
    try {
      const u = new URL(raw);
      if (u.protocol === "https:" && AVATAR_HOST.test(u.hostname) && u.port === "" && u.username === "" && u.password === "") return u.href;
    } catch {
      /* no es una URL */
    }
  }
  return null;
}
