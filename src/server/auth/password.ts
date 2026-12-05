import { authCopy } from "@/content/platform/auth-copy";
import { validateNewPassword } from "@/lib/auth/validate";
import type { PlatformLang } from "@/lib/platform-lang";
import { changePasswordCore } from "@/server/email/security-ops";

/**
 * Contraseña nueva de quien llega por el enlace de recuperación: se cambia EN EL SERVIDOR con el cliente de sesión del titular y
 * el aviso por correo solo sale si Supabase Auth confirma el cambio. Solo vale una sesión nacida hace poco de un enlace del
 * correo (auditoría S2): una sesión de contraseña o de Google que alguien deja abierta no basta para fijar una contraseña
 * nueva sin conocer la antigua. Las reglas del cambio (política, aviso solo si sale bien) viven en `changePasswordCore`
 * (src/server/email/security-ops.ts). Sin Next ni Supabase: recibe las funciones, así que se prueba con dobles.
 */
export type PasswordResult = { ok: true } | { ok: false; message: string; /** La sesión no es de un enlace reciente: la acción manda a /recuperar/. */ expired?: true };

export interface PasswordDeps {
  lang: PlatformLang;
  /** Hay sesión verificada (con el segundo factor superado si lo tiene). */
  signedIn: boolean;
  /** La sesión nació hace poco (≤ 15 min) de un enlace de recuperación o de alta (amr verificado). */
  linkSession: boolean;
  /** Límite por titular: true si se permite. */
  allow(): boolean;
  updatePassword(password: string): Promise<{ error: unknown | null }>;
  /** Cierra el resto de sesiones del titular tras el cambio (signOut scope «others»). No debe lanzar; si falla, el cambio ya está hecho. */
  signOutOthers(): Promise<unknown>;
  onChanged(): void;
}

export async function setNewPasswordCore(deps: PasswordDeps, raw: unknown): Promise<PasswordResult> {
  const copy = authCopy(deps.lang);
  if (!deps.signedIn) return { ok: false, message: copy.server.signInAgain };
  if (!deps.linkSession) return { ok: false, message: copy.server.signInAgain, expired: true };
  if (!deps.allow()) return { ok: false, message: copy.server.tooMany };
  const result = await changePasswordCore(
    {
      validatePassword: (p) => validateNewPassword(p, copy.validation),
      messages: { invalid: copy.server.passwordRequirements, failed: copy.server.passwordChangeFailed },
      updatePassword: deps.updatePassword,
      onChanged: deps.onChanged,
    },
    raw,
  );
  if (result.ok) {
    // Mejor esfuerzo: quien tuviera la contraseña antigua pierde sus otras sesiones abiertas. El cambio ya está hecho.
    try {
      await deps.signOutOthers();
    } catch {
      // silencioso
    }
  }
  return result;
}
