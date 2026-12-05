import { isUuid, verifiedTotps, type AuthUserLike } from "./session-events";

/**
 * Cambios de seguridad hechos EN EL SERVIDOR con el cliente de sesión del titular, que avisan por correo solo si la operación
 * sale bien (así el titular no puede provocar avisos sin un cambio real). Sin Next ni Supabase: las acciones del servidor de
 * ajustes de seguridad les pasan el cliente de Supabase, las reglas de validación (política de contraseñas y de códigos TOTP, que
 * viven con el acceso y la verificación en dos pasos) y la función que programa el correo; las pruebas, dobles.
 */
export type SecurityResult = { ok: true } | { ok: false; message: string };

const PASSWORD_FAILED = "No se ha podido cambiar. Pide un enlace nuevo.";
const FACTOR_FAILED = "No se ha podido completar. Recarga la página e inténtalo de nuevo.";

export interface PasswordOpsDeps {
  /** Mensajes en el idioma de quien llama (por defecto, el texto en español de arriba): «no cumple los requisitos» y «no se ha podido cambiar». */
  messages?: { invalid: string; failed: string };
  /** Política de contraseñas del servidor: mensaje de error o null si vale. */
  validatePassword(password: string): string | null;
  updatePassword(password: string): Promise<{ error: unknown | null }>;
  onChanged(): void;
}

export async function changePasswordCore(deps: PasswordOpsDeps, raw: unknown): Promise<SecurityResult> {
  const failed = deps.messages?.failed ?? PASSWORD_FAILED;
  if (typeof raw !== "string" || raw.length > 200) return { ok: false, message: deps.messages?.invalid ?? PASSWORD_FAILED };
  const invalid = deps.validatePassword(raw);
  if (invalid) return { ok: false, message: invalid };
  let error: unknown;
  try {
    ({ error } = await deps.updatePassword(raw));
  } catch {
    error = true;
  }
  if (error) return { ok: false, message: failed };
  deps.onChanged();
  return { ok: true };
}

export interface DisableOpsDeps {
  /** Factores del titular según Auth (getUser), nunca del cliente. */
  factors: AuthUserLike["factors"];
  /** Validación del código TOTP: mensaje de error o null si tiene el formato correcto. */
  validateCode(code: string): string | null;
  /** Comprueba el código y retira el factor; lanza si algo falla (el mensaje se pasa a `translateError`). */
  removeFactor(factorId: string, code: string): Promise<void>;
  /** Traduce el error de Auth a un texto para la persona, sin filtrar el original. */
  translateError(message: string): string;
  onDisabled(factorId: string): void;
}

/** Desactiva el 2FA con un código vigente: el factor debe ser un TOTP verificado del titular. */
export async function disableTwoFactorCore(deps: DisableOpsDeps, factorId: unknown, code: unknown): Promise<SecurityResult> {
  const codeText = typeof code === "string" ? code : "";
  const invalid = deps.validateCode(codeText);
  if (invalid) return { ok: false, message: invalid };
  if (!isUuid(factorId) || !verifiedTotps({ id: "", factors: deps.factors }).some((f) => f.id === factorId)) {
    return { ok: false, message: FACTOR_FAILED };
  }
  try {
    await deps.removeFactor(factorId, codeText);
  } catch (e) {
    return { ok: false, message: deps.translateError(e instanceof Error ? e.message : "") };
  }
  deps.onDisabled(factorId);
  return { ok: true };
}
