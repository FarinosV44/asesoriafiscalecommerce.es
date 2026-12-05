import { site } from "@/content/site";
import { oneLine } from "./escape";
import { emailBaseUrl, renderEmailHtml, renderEmailText, type EmailContent, type RenderOptions } from "./layout";
import type { RenderedEmail } from "./templates";

/**
 * Plantillas de Supabase Auth con el mismo diseño que los demás correos. Se generan en supabase/templates/*.html (una prueba
 * comprueba que los archivos coinciden; para regenerarlos: UPDATE_EMAIL_TEMPLATES=1 npx vitest run tests/unit/email-auth-templates.test.ts).
 *
 * Variables de Supabase (https://supabase.com/docs/guides/auth/auth-email-templates): {{ .ConfirmationURL }}, {{ .Token }},
 * {{ .TokenHash }}, {{ .SiteURL }}, {{ .RedirectTo }}, {{ .Data }}, {{ .Email }} y, solo en el cambio de correo, {{ .NewEmail }}.
 * El escape de la plantilla base no altera «{{ .X }}» (no contiene & < > " '): llegan intactas a Supabase, que las sustituye.
 * Logotipo y enlaces fijos al dominio de producción (estas plantillas se suben tal cual al panel de Supabase).
 */
export const AUTH_TEMPLATE_BASE_URL = "https://asesoriafiscalecommerce.es";

export const AUTH_TEMPLATE_NAMES = ["confirmation", "recovery", "magic_link", "email_change", "invite", "reauthentication"] as const;
export type AuthTemplateName = (typeof AUTH_TEMPLATE_NAMES)[number];

const NOT_YOU_REASON = `Recibes este correo porque alguien ha usado esta dirección en ${site.name}. Si no has sido tú, puedes ignorarlo.`;

export const AUTH_TEMPLATES: Record<AuthTemplateName, { subject: string; content: EmailContent }> = {
  confirmation: {
    subject: `Confirma tu correo en ${site.name}`,
    content: {
      preheader: "Un clic para activar tu cuenta.",
      heading: "Confirma tu correo",
      paragraphs: ["Hola:", `Gracias por registrarte en ${site.name}. Para activar tu cuenta, confirma que esta dirección de correo es tuya.`],
      primary: { label: "Confirmar mi correo", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "Si no has creado tú esta cuenta, ignora este mensaje: sin confirmar, la cuenta no se activa.",
      reason: NOT_YOU_REASON,
    },
  },
  recovery: {
    subject: "Crea una contraseña nueva",
    content: {
      preheader: "Enlace para crear una contraseña nueva.",
      heading: "Crea una contraseña nueva",
      paragraphs: ["Hola:", "Hemos recibido una petición para crear una contraseña nueva en tu cuenta ({{ .Email }}). Pulsa el botón para elegirla."],
      primary: { label: "Crear contraseña nueva", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "El enlace solo sirve una vez y caduca al poco tiempo. Si no lo has pedido tú, ignora este correo: tu contraseña actual sigue funcionando.",
      reason: NOT_YOU_REASON,
    },
  },
  magic_link: {
    subject: `Tu enlace para entrar en ${site.name}`,
    content: {
      preheader: "Tu enlace de acceso de un solo uso.",
      heading: "Tu enlace para entrar",
      paragraphs: ["Hola:", `Pulsa el botón para entrar en tu cuenta de ${site.name}.`],
      primary: { label: "Entrar en mi cuenta", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "El enlace solo sirve una vez y caduca al poco tiempo. Si no lo has pedido tú, ignora este correo.",
      reason: NOT_YOU_REASON,
    },
  },
  email_change: {
    subject: "Confirma el cambio de correo",
    content: {
      preheader: "Confirma la nueva dirección de tu cuenta.",
      heading: "Confirma el cambio de correo",
      paragraphs: ["Hola:", "Has pedido cambiar el correo de tu cuenta de {{ .Email }} a {{ .NewEmail }}. Para completar el cambio, confírmalo con el botón."],
      primary: { label: "Confirmar el cambio", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      alert: { title: "¿No lo has pedido tú?", text: "No pulses el enlace, cambia tu contraseña y responde a este correo." },
      reason: NOT_YOU_REASON,
    },
  },
  invite: {
    subject: `Te han invitado a ${site.name}`,
    content: {
      preheader: "Acepta la invitación para crear tu cuenta.",
      heading: "Te han invitado",
      paragraphs: ["Hola:", `Te han invitado a crear una cuenta en ${site.name}. Acepta la invitación para empezar.`],
      primary: { label: "Aceptar la invitación", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "Si no esperabas esta invitación, ignora este correo.",
      reason: NOT_YOU_REASON,
    },
  },
  reauthentication: {
    subject: "Tu código de confirmación",
    content: {
      preheader: "Código para confirmar la operación.",
      heading: "Tu código de confirmación",
      paragraphs: ["Hola:", "Usa este código para confirmar la operación que estás haciendo en tu cuenta:"],
      code: "{{ .Token }}",
      note: "No lo compartas con nadie: nunca te lo pediremos por teléfono ni por correo. Si no has sido tú, cambia tu contraseña.",
      reason: NOT_YOU_REASON,
    },
  },
};

/**
 * Variantes en inglés de los dos correos que enviamos nosotros (D-066: el inglés es el primer idioma de la plataforma). Las
 * plantillas de Supabase de arriba (supabase/templates/*.html, español) no cambian: solo se usan en el modo Supabase.
 */
const NOT_YOU_REASON_EN = `You are receiving this because someone used this address on ${site.name}. If it was not you, you can ignore it.`;

export const ACCESS_TEMPLATES_EN: Record<AccessTemplateName, { subject: string; content: EmailContent }> = {
  confirmation: {
    subject: `Confirm your email for ${site.name}`,
    content: {
      preheader: "One click to activate your account.",
      heading: "Confirm your email",
      paragraphs: ["Hello,", `Thanks for signing up to ${site.name}. To activate your account, confirm that this email address is yours.`],
      primary: { label: "Confirm my email", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "If you did not create this account, ignore this message: it stays inactive until it is confirmed.",
      reason: NOT_YOU_REASON_EN,
    },
  },
  recovery: {
    subject: "Choose a new password",
    content: {
      preheader: "A link to choose a new password.",
      heading: "Choose a new password",
      paragraphs: ["Hello,", "We received a request to choose a new password for your account ({{ .Email }}). Press the button to pick it."],
      primary: { label: "Choose a new password", href: "{{ .ConfirmationURL }}" },
      showFallbackUrl: true,
      note: "The link works once and expires soon. If you did not ask for it, ignore this email: your current password still works.",
      reason: NOT_YOU_REASON_EN,
    },
  },
};

export function renderAuthTemplate(name: AuthTemplateName): string {
  return renderEmailHtml(AUTH_TEMPLATES[name].content, { baseUrl: AUTH_TEMPLATE_BASE_URL, outlookVml: false });
}

/** Correos de acceso que enviamos NOSOTROS por Resend (alta y contraseña nueva) con el diseño de estas plantillas. */
export type AccessTemplateName = Extract<AuthTemplateName, "confirmation" | "recovery">;

/**
 * Pinta la plantilla de confirmación o de contraseña nueva sustituyendo {{ .ConfirmationURL }} por nuestro enlace
 * (/auth/confirm/?token_hash=…) y {{ .Email }} por la dirección. El escape de la plantilla base se aplica después, así que
 * el enlace y el correo llegan escapados al HTML. Si quedara alguna variable sin sustituir, lanza (nunca se envía «{{ … }}»).
 */
export function renderAccessEmail(name: AccessTemplateName, vars: { url: string; email: string }, opts?: RenderOptions): RenderedEmail {
  const t = opts?.lang === "en" ? ACCESS_TEMPLATES_EN[name] : AUTH_TEMPLATES[name];
  // El enlace del botón solo puede ser el nuestro (nunca una URL ajena que llegue por error de quien llama).
  if (!vars.url.startsWith(`${emailBaseUrl(opts)}/auth/confirm/`)) throw new Error("renderAccessEmail: enlace fuera de /auth/confirm/");
  // Reemplazo con función: «$&» y similares en el enlace o el correo no se interpretan.
  const sub = (s: string) => s.replaceAll("{{ .ConfirmationURL }}", () => vars.url).replaceAll("{{ .Email }}", () => oneLine(vars.email));
  const c = t.content;
  const content: EmailContent = {
    ...c,
    preheader: sub(c.preheader),
    heading: sub(c.heading),
    paragraphs: c.paragraphs.map(sub),
    primary: c.primary && { label: sub(c.primary.label), href: sub(c.primary.href) },
    note: c.note && sub(c.note),
    reason: c.reason && sub(c.reason),
  };
  if (JSON.stringify(content).includes("{{")) throw new Error("renderAccessEmail: variable sin sustituir");
  return { subject: t.subject, html: renderEmailHtml(content, opts), text: renderEmailText(content, opts) };
}
