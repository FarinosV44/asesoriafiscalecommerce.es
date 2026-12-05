import { verifiedTotps, type AuthUserLike } from "./session-events";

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
  /** Comprueba el código contra UN factor (sube la sesión a aal2); lanza si no coincide o falla (el mensaje va a `translateError`). */
  verifyCode(factorId: string, code: string): Promise<void>;
  /** Retira un factor verificado (la sesión ya es aal2 tras `verifyCode`); lanza si falla. */
  removeFactor(factorId: string): Promise<void>;
  /** Traduce el error de Auth a un texto para la persona, sin filtrar el original. */
  translateError(message: string): string;
  /** `true` si el error de `verifyCode` es «código incorrecto» (probar el siguiente factor); cualquier otro (límite, red, Auth caído) corta la búsqueda. */
  isInvalidCode(message: string): boolean;
  /** Se llama UNA vez y solo cuando todos los factores se han retirado; recibe el factor que coincidió con el código. */
  onDisabled(factorId: string): void;
  /** Mensaje en el idioma de quien llama para «no hay factor» y «no se ha podido retirar todo» (por defecto, el español de arriba). */
  messages?: { factorFailed: string };
}

/**
 * Tope de factores contra los que se prueba el código en una sola petición (nunca más de 5): cada intento cuenta para el límite de
 * verificaciones de Auth, así que el coste de equivocarse está acotado. Quien tenga más factores que el tope solo comprueba los primeros.
 */
export const MAX_FACTORS_TRIED = 3;

/**
 * Desactiva el 2FA con un código vigente. Quien tiene varios TOTP no sabe cuál de ellos genera el código que teclea, así que se
 * prueba contra cada TOTP verificado del titular (según Auth, no según el navegador) hasta que uno coincide; con esa comprobación
 * la sesión es aal2 y se retiran TODOS los verificados (dejar uno activo contradiría el botón). Se retiran PRIMERO los demás y el que
 * coincidió AL FINAL: GoTrue baja a aal1 las sesiones atadas al factor que se retira (`DowngradeSessionsToAAL1`), y con la sesión en aal1 ya
 * no deja retirar ninguno más. Una búsqueda que topa con un error que no es «código incorrecto» (límite, red) se corta. El aviso por correo sale solo si
 * todas las retiradas han salido bien; si alguna falla, la pantalla recarga la lista y la persona puede repetirlo.
 */
export async function disableTwoFactorCore(deps: DisableOpsDeps, code: unknown): Promise<SecurityResult> {
  const codeText = typeof code === "string" ? code : "";
  const invalid = deps.validateCode(codeText);
  if (invalid) return { ok: false, message: invalid };
  const ids = verifiedTotps({ id: "", factors: deps.factors }).map((f) => f.id);
  if (ids.length === 0) return { ok: false, message: deps.messages?.factorFailed ?? FACTOR_FAILED };
  let matched: string | null = null;
  let firstError = "";
  for (const id of ids.slice(0, MAX_FACTORS_TRIED)) {
    try {
      await deps.verifyCode(id, codeText);
      matched = id;
      break;
    } catch (e) {
      const message = e instanceof Error ? e.message : "";
      if (!firstError) firstError = message;
      if (!deps.isInvalidCode(message)) break;
    }
  }
  if (!matched) return { ok: false, message: deps.translateError(firstError) };
  try {
    for (const id of [...ids.filter((x) => x !== matched), matched]) await deps.removeFactor(id);
  } catch {
    return { ok: false, message: deps.messages?.factorFailed ?? FACTOR_FAILED };
  }
  deps.onDisabled(matched);
  return { ok: true };
}
