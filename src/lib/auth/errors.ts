/**
 * Traducción de los errores de Supabase Auth a mensajes del catálogo, sin filtrar el texto original (que puede delatar si un
 * correo existe o revelar detalles del proveedor). Sin React ni Next.
 */
import type { AuthCopy } from "@/content/platform/auth-copy";

type ErrorCopy = AuthCopy["errors"];

/** Errores de iniciar sesión o crear la cuenta desde el navegador (modo Supabase). */
export function translateAuthError(msg: string, e: ErrorCopy): string {
  if (/invalid login/i.test(msg)) return e.invalidCredentials;
  if (/already registered/i.test(msg)) return e.alreadyRegistered;
  if (/password/i.test(msg)) return e.passwordPolicy;
  if (/rate|too many/i.test(msg)) return e.rate;
  return e.generic;
}

/** `true` si Auth dice que el código TOTP no es correcto (a diferencia de un límite de intentos o un fallo de red). */
export function isMfaInvalidCode(msg: string): boolean {
  return /invalid totp|invalid code|code.*(incorrect|invalid)|verification failed/i.test(msg);
}

/** Errores del segundo factor. */
export function translateMfaError(msg: string, e: ErrorCopy): string {
  if (isMfaInvalidCode(msg)) return e.mfaInvalid;
  if (/rate|too many|over_request/i.test(msg)) return e.mfaRate;
  if (/aal2|assurance/i.test(msg)) return e.mfaAal;
  return e.generic;
}
