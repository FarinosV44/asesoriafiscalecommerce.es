import { authCopy } from "@/content/platform/auth-copy";
import { validateNewPassword } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Contraseña nueva de quien llega por el enlace de recuperación (o desde sus ajustes): se cambia EN EL SERVIDOR con el cliente de
 * sesión del titular y el aviso por correo solo sale si Supabase Auth confirma el cambio. Sin Next ni Supabase: recibe la
 * función que cambia la contraseña, el límite y el aviso, así que se prueba con dobles.
 */
export type PasswordResult = { ok: true } | { ok: false; message: string };

export interface PasswordDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene). */
  signedIn: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  updatePassword(password: string): Promise<{ error: unknown | null }>;
  onChanged(): void;
}

const PASSWORD_MAX = 200;

export async function setNewPasswordCore(deps: PasswordDeps, raw: unknown): Promise<PasswordResult> {
  const copy = authCopy(deps.lang);
  if (!deps.signedIn) return { ok: false, message: copy.server.signInAgain };
  if (!deps.allow()) return { ok: false, message: copy.server.tooMany };
  if (typeof raw !== "string" || raw.length > PASSWORD_MAX) return { ok: false, message: copy.server.passwordRequirements };
  const invalid = validateNewPassword(raw, copy.validation);
  if (invalid) return { ok: false, message: invalid };
  let error: unknown;
  try {
    ({ error } = await deps.updatePassword(raw));
  } catch {
    error = true;
  }
  if (error) return { ok: false, message: copy.server.passwordChangeFailed };
  deps.onChanged();
  return { ok: true };
}
