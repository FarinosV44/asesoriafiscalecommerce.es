import { site } from "@/content/site";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent, type EmailLang, type RenderOptions } from "./layout";
import { oneLine } from "./escape";
import { renderAccessEmail } from "./auth-templates";
import { ONBOARDING_PATH } from "@/lib/auth/onboarding";
import { calendarCopy } from "@/content/platform/calendar-copy";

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
  // Recordatorios de plazos del calendario (unidad D6): los envía la tarea programada, con una reserva en email_log por plazo y persona.
  "deadline_reminder",
] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/**
 * «3 de diciembre de 2026, 18:42 (hora de Madrid)» (en inglés, «3 December 2026, 18:42 (Madrid time)»): siempre en
 * Europe/Madrid, también en verano. Sin idioma, español.
 */
export function formatMadridDateTime(d: Date, lang: EmailLang = "es"): string {
  if (lang === "en") {
    const date = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric" }).format(d);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
    return `${date}, ${time} (Madrid time)`;
  }
  const date = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${date}, ${time} (hora de Madrid)`;
}

/** «31/12/2027» en Europe/Madrid. */
export function formatMadridDate(d: Date): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

/** Saludo con el nombre si lo hay (máx. 60 caracteres, en una línea; se escapa al pintar). */
export function greeting(name?: string | null, lang: EmailLang = "es"): string {
  const n = oneLine(name ?? "").slice(0, 60).trim();
  if (lang === "en") return n ? `Hello ${n},` : "Hello,";
  return n ? `Hola, ${n}:` : "Hola:";
}

/**
 * Rutas de la plataforma a las que apuntan los correos. Se concentran aquí para ajustarlas en un solo sitio cuando el área
 * privada (U6) y el acceso (U4) fijen sus URL definitivas. `security` apunta a la pestaña real (`/app/seguridad/`); `/app/ajustes/seguridad/`
 * sigue existiendo solo como redirección para los avisos ya enviados.
 */
export const ACCOUNT_PATHS = {
  home: "/app/",
  security: "/app/seguridad/",
  reset: "/recuperar/",
  welcomeNext: ONBOARDING_PATH,
  resetNext: "/app/nueva-contrasena/",
  calendar: "/app/calendario/",
} as const;

function build(subject: string, content: EmailContent, opts?: RenderOptions): RenderedEmail {
  return { subject, html: renderEmailHtml(content, opts), text: renderEmailText(content, opts) };
}

export function renderWelcomeEmail(input: { name?: string | null }, opts?: RenderOptions): RenderedEmail {
  if (opts?.lang === "en") {
    return build(
      `Welcome to ${site.name}`,
      {
        preheader: "Your account is ready. Here are the first steps.",
        heading: "Your account is ready",
        paragraphs: [greeting(input.name, "en"), `Thanks for creating your account with ${site.name}. From your private area you can:`],
        checks: [
          "Complete the details of your company and of the countries where you sell",
          "See your plan and what it includes",
          "Protect your account with two-step verification",
        ],
        primary: { label: "Go to my account", href: absoluteUrl(ACCOUNT_PATHS.home, opts) },
        note: "We recommend turning on two-step verification under Settings → Security: that way nobody can sign in with your password alone.",
      },
      opts,
    );
  }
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

const METHOD_LABEL_EN: Record<LoginMethod, string> = {
  password: "Email and password",
  google: "Google",
  oauth: "External provider",
  email_link: "Link sent to your email",
  recovery: "Password recovery link",
  other: "Other",
};

export function renderLoginAlertEmail(input: { at: Date; method: LoginMethod; device: string }, opts?: RenderOptions): RenderedEmail {
  if (opts?.lang === "en") {
    return build(
      "New sign-in to your account",
      {
        preheader: `Someone signed in to your ${site.name} account.`,
        heading: "New sign-in",
        paragraphs: ["Hello,", `Someone signed in to your ${site.name} account. If it was you, there is nothing to do.`],
        card: {
          rows: [
            { label: "Date and time", value: formatMadridDateTime(input.at, "en") },
            { label: "Method", value: METHOD_LABEL_EN[input.method] },
            { label: "Device", value: `${input.device} (approximate)` },
          ],
        },
        primary: { label: "Review my account security", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
        alert: {
          title: "Was it not you?",
          text: "Change your password right away and turn on two-step verification.",
          link: { label: "Change my password", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
        },
        note: "The device is inferred from what the browser sends and may not be exact. If you sign in several times in a row, we only alert you once.",
      },
      opts,
    );
  }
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
  if (opts?.lang === "en") {
    return build(
      "Your password was changed",
      {
        preheader: `The password of your ${site.name} account has changed.`,
        heading: "Your password was changed",
        paragraphs: ["Hello,", `The password of your ${site.name} account was changed on ${formatMadridDateTime(input.at, "en")}. If it was you, there is nothing to do.`],
        primary: { label: "See my account security", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
        alert: {
          title: "Was it not you?",
          text: "Request a link now to choose another password, and reply to this email so we can review your account.",
          link: { label: "Choose another password", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
        },
      },
      opts,
    );
  }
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
  if (opts?.lang === "en") {
    return build(
      "Two-step verification turned on",
      {
        preheader: "Your account now asks for a code as well as the password.",
        heading: "Two-step verification turned on",
        paragraphs: [
          "Hello,",
          `On ${formatMadridDateTime(input.at, "en")} two-step verification was turned on for your account. From now on, signing in will also ask for the code from your authenticator app.`,
          "Keep access to that app: without it you will not be able to sign in.",
        ],
        primary: { label: "See my account security", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
        alert: { title: "Was it not you?", text: "Reply to this email right away so we can review your account." },
      },
      opts,
    );
  }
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
  if (opts?.lang === "en") {
    return build(
      "Two-step verification turned off",
      {
        preheader: "Your account no longer asks for a code when you sign in.",
        heading: "Two-step verification turned off",
        paragraphs: [
          "Hello,",
          `On ${formatMadridDateTime(input.at, "en")} two-step verification was turned off for your account. From now on we will no longer ask for the code when you sign in.`,
          "We recommend turning it back on.",
        ],
        primary: { label: "Turn it back on", href: absoluteUrl(ACCOUNT_PATHS.security, opts) },
        alert: {
          title: "Was it not you?",
          text: "Change your password now and turn two-step verification back on.",
          link: { label: "Change my password", href: absoluteUrl(ACCOUNT_PATHS.reset, opts) },
        },
      },
      opts,
    );
  }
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

/** Un plazo en el correo de recordatorio: texto plano (se escapa al pintar). `detail` es «Modelo 349 · 4T 2026» (null en los propios). */
export type ReminderEmailItem = { date: string; title: string; detail: string | null; daysLeft: number; addedBy?: string | null };

/** «31 de enero de 2027» / «31 January 2027», a partir de AAAA-MM-DD (sin zona horaria: es un día de calendario). */
function formatDay(iso: string, lang: EmailLang): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return oneLine(iso).slice(0, 10);
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "es-ES", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" }).format(d);
}

/**
 * Recordatorio de plazos del calendario (unidad D6): una persona, una empresa y los plazos que se acercan según sus preferencias.
 * Dice la fecha que ve en su calendario, sin afirmar ninguna obligación; el pie recuerda que es una estimación y no asesoramiento.
 * Títulos y razón social salen de datos de la persona: se escapan en la plantilla base y se pasan a una línea.
 */
export function renderDeadlineReminderEmail(input: { name?: string | null; company: string; items: ReminderEmailItem[] }, opts?: RenderOptions): RenderedEmail {
  const lang: EmailLang = opts?.lang === "en" ? "en" : "es";
  const c = calendarCopy(lang).email;
  const company = oneLine(input.company).slice(0, 160);
  const n = input.items.length;
  const when = (days: number) => (days <= 0 ? c.dueToday : c.dueIn(days));
  return build(
    c.subject(n, company),
    {
      preheader: c.preheader(n),
      heading: c.heading,
      paragraphs: [greeting(input.name, lang), c.intro(company)],
      card: {
        title: c.forms,
        rows: input.items.map((i) => ({ label: formatDay(i.date, lang), value: `${oneLine(i.title)}${i.detail ? ` (${oneLine(i.detail)})` : ""}${i.addedBy ? ` · ${oneLine(i.addedBy)}` : ""} · ${when(i.daysLeft)}` })),
      },
      primary: { label: c.cta, href: absoluteUrl(ACCOUNT_PATHS.calendar, opts) },
      note: c.note,
      reason: c.reason,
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
    case "deadline_reminder":
      return renderDeadlineReminderEmail(
        {
          name: "María José Fernández de la Peña",
          company: "Acme GmbH",
          items: [
            { date: "2027-01-30", title: opts?.lang === "en" ? "Intra-EU transactions return" : "Declaración de operaciones intracomunitarias", detail: opts?.lang === "en" ? "Form 349 · 4Q 2026" : "Modelo 349 · 4T 2026", daysLeft: 3 },
            { date: "2027-01-31", title: opts?.lang === "en" ? "Renew power of attorney" : "Renovar poder", detail: null, daysLeft: 4 },
          ],
        },
        opts,
      );
  }
}
