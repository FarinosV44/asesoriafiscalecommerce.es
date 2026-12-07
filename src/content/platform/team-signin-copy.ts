import type { PlatformLang } from "@/lib/platform-lang";

/**
 * Textos de la pantalla de acceso del equipo (/acceso/equipo/, D-084): inglés (primer idioma, D-066) y español de España. Solo datos,
 * sin imports de servidor (los importa el formulario de cliente). Un único mensaje de error para todos los fallos: no dice qué paso
 * ha fallado ni si el correo existe.
 */
export interface TeamSignInCopy {
  title: string;
  lead: string;
  code: string;
  codeHint: string;
  submit: string;
  checking: string;
  /** El único error del servidor: credenciales, código, permisos y límites. */
  error: string;
  unavailable: string;
  footer: [string, string];
  shell: { asideLabel: string; kicker: string; headline: string; points: string[] };
}

const en: TeamSignInCopy = {
  title: "Team sign-in",
  lead: "Email, password and the 6-digit code from your authenticator app, in one step.",
  code: "Verification code",
  codeHint: "The 6 digits shown in your authenticator app. They change every 30 seconds.",
  submit: "Sign in",
  checking: "Checking…",
  error: "Credentials or code not valid.",
  unavailable: "Sign-in is not open in this environment yet.",
  footer: ["Not part of the team?", "Customer sign-in"],
  shell: {
    asideLabel: "About this sign-in",
    kicker: "European Commerce Compliance",
    headline: "Team access.",
    points: ["One step: password and authenticator code together.", "Every attempt is rate limited."],
  },
};

const es: TeamSignInCopy = {
  title: "Acceso del equipo",
  lead: "Correo, contraseña y el código de 6 dígitos de tu aplicación de autenticación, en un solo paso.",
  code: "Código de verificación",
  codeHint: "Los 6 dígitos que muestra tu aplicación de autenticación. Cambian cada 30 segundos.",
  submit: "Entrar",
  checking: "Comprobando…",
  error: "Credenciales o código no válidos.",
  unavailable: "El acceso todavía no está abierto en este entorno.",
  footer: ["¿No eres del equipo?", "Acceso de clientes"],
  shell: {
    asideLabel: "Sobre este acceso",
    kicker: "European Commerce Compliance",
    headline: "Acceso del equipo.",
    points: ["Un solo paso: contraseña y código de la aplicación juntos.", "Cada intento tiene un límite."],
  },
};

const CATALOGUE: Record<PlatformLang, TeamSignInCopy> = { en, es };

export const teamSignInCopy = (lang: PlatformLang): TeamSignInCopy => CATALOGUE[lang];
