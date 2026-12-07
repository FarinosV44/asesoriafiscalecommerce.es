import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de la contraseña de emergencia del segundo factor de /admin (D-085), en inglés y español.
 *
 * SOLO SERVIDOR: viven aquí y no en src/content/platform/auth-copy.ts porque ese catálogo se incrusta en el JavaScript del navegador de todos
 * los visitantes del acceso, y ningún texto sobre esta opción (ni la palabra «administrador») puede llegar a quien no es administrador. Los
 * lee `src/app/(plataforma)/(acceso)/acceso/mfa/page.tsx` (componente de servidor) y solo cuando la opción se ofrece a esa persona; el formulario
 * (`PasswordActionForm`) es genérico y recibe estos textos como propiedades. Ningún módulo con «use client» ni su cadena de importaciones puede
 * importar este archivo (lo comprueba tests/unit/admin-backup-copy.test.ts). No importa `server-only` porque el módulo de la pantalla del desafío
 * lo importa como excepción pura revisada en tests/unit/admin-surface.test.ts.
 */
export interface BackupCopy {
  title: string;
  lead: string;
  prompt: string;
  link: string;
  back: string;
  label: string;
  help: string;
  submit: string;
  checking: string;
  failed: string;
  locked: string;
  enrol: string;
}

const en: BackupCopy = {
  title: "Emergency password",
  lead: "It replaces the code from your authenticator app, only to enter the administration area.",
  prompt: "Cannot use the code?",
  link: "Use the emergency password",
  back: "Back to the verification code",
  label: "Emergency password",
  help: "Only for administrators who cannot use the code. Every attempt is recorded.",
  submit: "Continue with the emergency password",
  checking: "Checking…",
  failed: "We could not verify it. Check the password and try again.",
  locked: "Too many attempts. Wait 15 minutes and try again.",
  enrol: "Set up two-step verification",
};

const es: BackupCopy = {
  title: "Contraseña de emergencia",
  lead: "Sustituye al código de tu aplicación de autenticación solo para entrar en la administración.",
  prompt: "¿No puedes usar el código?",
  link: "Usar la contraseña de emergencia",
  back: "Volver al código de verificación",
  label: "Contraseña de emergencia",
  help: "Solo para administradores que no pueden usar el código. Cada intento queda registrado.",
  submit: "Continuar con la contraseña de emergencia",
  checking: "Comprobando…",
  failed: "No se ha podido verificar. Comprueba la contraseña e inténtalo de nuevo.",
  locked: "Demasiados intentos. Espera 15 minutos y vuelve a probar.",
  enrol: "Activar la verificación en dos pasos",
};

export const backupCopy = (lang: PlatformLang): BackupCopy => (lang === "es" ? es : en);
