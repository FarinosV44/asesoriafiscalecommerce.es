import { site } from "@/content/site";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent, type RenderOptions } from "./layout";
import { oneLine } from "./escape";
import { renderAccessEmail } from "./auth-templates";

/** Tipos de correo de la plataforma (los mismos que admite la tabla email_log). */
export const EMAIL_KINDS = [
  "welcome",
  "login_alert",
  "password_changed",
  "mfa_enabled",
  "mfa_disabled",
  // Correos de acceso propios (alta y contraseña nueva) cuando hay RESEND_API_KEY: los envía la acción de registro o de recuperación.
  "auth_signup",
  "auth_recovery",
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** «3 de diciembre de 2026, 18:42 (hora de Madrid)»: siempre en Europe/Madrid, también en verano. */
export function formatMadridDateTime(d: Date): string {
  const date = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${date}, ${time} (hora de Madrid)`;
}

/** «31/12/2027» en Europe/Madrid. */
export function formatMadridDate(d: Date): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

/** Saludo con el nombre si lo hay (máx. 60 caracteres, en una línea; se escapa al pintar). */
export function greeting(name?: string | null): string {
  const n = oneLine(name ?? "").slice(0, 60).trim();
  return n ? `Hola, ${n}:` : "Hola:";
}

/**
 * Rutas de la plataforma a las que apuntan los correos. Se concentran aquí para ajustarlas en un solo sitio cuando el área
 * privada (U6) y el acceso (U4) fijen sus URL definitivas.
 */
export const ACCOUNT_PATHS = {
  home: "/app/",
  security: "/app/ajustes/seguridad/",
  reset: "/recuperar/",
  welcomeNext: "/app/bienvenida/",
  resetNext: "/app/nueva-contrasena/",
} as const;

function build(subject: string, content: EmailContent, opts?: RenderOptions): RenderedEmail {
  return { subject, html: renderEmailHtml(content, opts), text: renderEmailText(content, opts) };
}

export function renderWelcomeEmail(input: { name?: string | null }, opts?: RenderOptions): RenderedEmail {
  return build(
    `Te damos la bienvenida a ${site.name}`,
    {
      preheader: "Tu cuenta ya está creada. Estos son los primeros pasos.",
      heading: "Tu cuenta ya está lista",
      paragraphs: [greeting(input.name), `Gracias por crear tu cuenta en ${site.name}. Desde tu área privada puedes:`],
      checks: [
        "Completar los datos de tu empresa y de los países donde vendes",
        "Consultar tu plan y lo que incluye",
        "Proteger tu cuenta con la verificación en dos pasos",
      ],
      primary: { label: "Ir a mi cuenta", href: absoluteUrl(ACCOUNT_PATHS.home, opts) },
      note: "Te recomendamos activar la verificación en dos pasos en Ajustes → Seguridad: así nadie podrá entrar solo con tu contraseña.",
    },
    opts,
  );
}

export type LoginMethod = "password" | "google" | "oauth" | "email_link" | "recovery" | "other";

const METHOD_LABEL: Record<LoginMethod, string> = {
  password: "Correo y contraseña",
  google: "Google",
  oauth: "Proveedor externo",
  email_link: "Enlace enviado a tu correo",
  recovery: "Enlace para recuperar la contraseña",
  other: "Otro",
};

export function renderLoginAlertEmail(input: { at: Date; method: LoginMethod; device: string }, opts?: RenderOptions): RenderedEmail {
  return build(
    "Nuevo inicio de sesión en tu cuenta",
    {
      preheader: `Se ha iniciado sesión en tu cuenta de ${site.name}.`,
      heading: "Nuevo inicio de sesión",
      paragraphs: ["Hola:", `Se ha iniciado sesión en tu cuenta de ${site.name}. Si has sido tú, no tienes que hacer nada.`],
      card: {
        rows: [
          { label: "Fecha y hora", value: formatMadridDateTime(input.at) },
          { label: "Método", value: METHOD_LABEL[input.method] },
          { label: "Dispositivo", value: `${input.device} (aproximado)` },
        ],
      },
      primary: { label: "Revisar la seguridad de mi cuenta", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
      alert: {
        title: "¿No has sido tú?",
        text: "Cambia tu contraseña cuanto antes y activa la verificación en dos pasos.",
        link: { label: "Cambiar mi contraseña", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
      },
      note: "El dispositivo se deduce de los datos que envía el navegador y puede no ser exacto. Si entras varias veces seguidas, solo te avisamos una vez.",
    },
    opts,
  );
}

export function renderPasswordChangedEmail(input: { at: Date }, opts?: RenderOptions): RenderedEmail {
  return build(
    "Tu contraseña se ha cambiado",
    {
      preheader: `La contraseña de tu cuenta de ${site.name} ha cambiado.`,
      heading: "Se ha cambiado tu contraseña",
      paragraphs: ["Hola:", `La contraseña de tu cuenta de ${site.name} se cambió el ${formatMadridDateTime(input.at)}. Si has sido tú, no tienes que hacer nada.`],
      primary: { label: "Ver la seguridad de mi cuenta", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
      alert: {
        title: "¿No has sido tú?",
        text: "Pide ahora un enlace para crear otra contraseña y responde a este correo para que revisemos tu cuenta.",
        link: { label: "Crear otra contraseña", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
      },
    },
    opts,
  );
}

export function renderMfaEnabledEmail(input: { at: Date }, opts?: RenderOptions): RenderedEmail {
  return build(
    "Verificación en dos pasos activada",
    {
      preheader: "Tu cuenta ahora pide un código además de la contraseña.",
      heading: "Verificación en dos pasos activada",
      paragraphs: [
        "Hola:",
        `El ${formatMadridDateTime(input.at)} se activó la verificación en dos pasos en tu cuenta. Desde ahora, al entrar te pediremos también el código de tu aplicación de autenticación.`,
        "Conserva el acceso a esa aplicación: sin ella no podrás entrar.",
      ],
      primary: { label: "Ver la seguridad de mi cuenta", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
      alert: { title: "¿No has sido tú?", text: "Responde a este correo cuanto antes para que revisemos tu cuenta." },
    },
    opts,
  );
}

export function renderMfaDisabledEmail(input: { at: Date }, opts?: RenderOptions): RenderedEmail {
  return build(
    "Verificación en dos pasos desactivada",
    {
      preheader: "Tu cuenta ya no pide un código al entrar.",
      heading: "Verificación en dos pasos desactivada",
      paragraphs: [
        "Hola:",
        `El ${formatMadridDateTime(input.at)} se desactivó la verificación en dos pasos de tu cuenta. Desde ahora ya no te pediremos el código al entrar.`,
        "Te recomendamos volver a activarla.",
      ],
      primary: { label: "Volver a activarla", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
      alert: {
        title: "¿No has sido tú?",
        text: "Cambia tu contraseña ahora y vuelve a activar la verificación en dos pasos.",
        link: { label: "Cambiar mi contraseña", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
      },
    },
    opts,
  );
}

/** Ejemplos con datos ficticios para la vista previa y las pruebas. */
export function sampleEmail(kind: EmailKind, opts?: RenderOptions): RenderedEmail {
  const at = new Date("2026-12-03T17:42:00Z");
  const hash = "0".repeat(56);
  switch (kind) {
    case "welcome":
      return renderWelcomeEmail({ name: "María José Fernández de la Peña" }, opts);
    case "login_alert":
      return renderLoginAlertEmail({ at, method: "password", device: "Chrome en Windows" }, opts);
    case "password_changed":
      return renderPasswordChangedEmail({ at }, opts);
    case "mfa_enabled":
      return renderMfaEnabledEmail({ at }, opts);
    case "mfa_disabled":
      return renderMfaDisabledEmail({ at }, opts);
    case "auth_signup":
      return renderAccessEmail(
        "confirmation",
        { url: absoluteUrl(`/auth/confirm/?token_hash=${hash}&type=signup&next=${encodeURIComponent(ACCOUNT_PATHS.welcomeNext)}`, opts), email: "maria.jose@example.com" },
        opts,
      );
    case "auth_recovery":
      return renderAccessEmail(
        "recovery",
        { url: absoluteUrl(`/auth/confirm/?token_hash=${hash}&type=recovery&next=${encodeURIComponent(ACCOUNT_PATHS.resetNext)}`, opts), email: "maria.jose@example.com" },
        opts,
      );
  }
}
