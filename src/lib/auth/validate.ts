/**
 * Validación de los formularios de acceso con los mensajes en el idioma de la plataforma (D-066). Las reglas son las de
 * `src/lib/form-validation.ts` (la versión en español, que sigue disponible); aquí el mensaje sale del catálogo. Las usan
 * los formularios (navegador) y las acciones del servidor, que no se fían de lo que valida el navegador.
 */
import type { ValidationMessages } from "@/content/platform/auth-copy";
import { PASSWORD_MAX_BYTES, PASSWORD_MIN } from "@/lib/form-validation";
import { normalizeTotp } from "@/lib/mfa";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const EMAIL_MAX = 320;

export function validateEmail(raw: string, m: Pick<ValidationMessages, "emailRequired" | "emailFormat">): string | null {
  const v = raw.trim();
  if (!v) return m.emailRequired;
  if (v.length > EMAIL_MAX || !EMAIL.test(v)) return m.emailFormat;
  return null;
}

export function validateNewPassword(v: string, m: Pick<ValidationMessages, "passwordRequired" | "passwordMin" | "passwordMax">): string | null {
  if (!v) return m.passwordRequired;
  if (v.length < PASSWORD_MIN) return m.passwordMin(PASSWORD_MIN, v.length);
  if (new TextEncoder().encode(v).length > PASSWORD_MAX_BYTES) return m.passwordMax(PASSWORD_MAX_BYTES);
  return null;
}

export function validateCurrentPassword(v: string, m: Pick<ValidationMessages, "currentPasswordRequired">): string | null {
  return v ? null : m.currentPasswordRequired;
}

export function validateTotp(code: string, m: Pick<ValidationMessages, "totpRequired" | "totpFormat">): string | null {
  const c = normalizeTotp(code);
  if (c === "") return m.totpRequired;
  if (!/^\d{6}$/.test(c)) return m.totpFormat;
  return null;
}

export { PASSWORD_MIN };
