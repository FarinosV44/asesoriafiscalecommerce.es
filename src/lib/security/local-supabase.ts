const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * ¿La URL de Supabase apunta a esta máquina (localhost, 127.0.0.1, ::1)? Sin URL o con una URL ilegible, no. Criterio ÚNICO de «base local»:
 * lo usan `mfaRequired` (src/server/admin/access.ts) y el secreto de desarrollo de las invitaciones (src/server/team/token-hash.ts).
 */
export function isLocalSupabaseUrl(url: string | undefined): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url ?? "").hostname);
  } catch {
    return false;
  }
}
