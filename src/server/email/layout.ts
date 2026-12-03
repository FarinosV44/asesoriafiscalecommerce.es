import { site } from "@/content/site";
import { escapeHtml, oneLine } from "./escape";

/**
 * Plantilla base de los correos (los de la plataforma y, con las variables de Supabase, los de Auth: supabase/templates/).
 * HTML de tablas con estilos en línea (lo único que Gmail, Outlook y Apple Mail pintan igual), 560 px de ancho y fluido por
 * debajo, botón «a prueba de Outlook» (VML), preheader oculto, modo oscuro razonable (prefers-color-scheme y la marca
 * data-ogsc de Outlook.com) y texto plano alternativo con el mismo contenido. Todo dato variable se escapa AQUÍ: las plantillas
 * pasan texto plano, nunca HTML.
 *
 * Colores (D-054: azul tinta con acento cobre). Contrastes calculados con la fórmula WCAG: blanco sobre cobre 5,31:1; cobre
 * sobre papel 4,79:1; azul tinta sobre blanco 15,70:1; gris de apoyo sobre papel 5,31:1. El logotipo es el aprobado
 * (public/brand/icon-192.png): no se toca.
 */
export const EMAIL_COLORS = {
  azul: "#12233f",
  azulOscuro: "#0b1730",
  cobre: "#a8541f",
  cobreOscuro: "#8c4217",
  cobreClaro: "#f6e9df",
  papel: "#f5f3ef",
  tinta: "#1c2230",
  tinta2: "#3d4a5e",
  tinta3: "#5a6578",
  linea: "#d9dce2",
  aviso: "#b3261e",
  avisoClaro: "#fbe9e6",
} as const;

const C = EMAIL_COLORS;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const PRODUCTION_URL = "https://asesoriafiscalecommerce.es";
/** Logotipo aprobado (PNG de 192 px, se muestra a 40 px: nítido en pantallas de doble densidad). */
export const EMAIL_LOGO_PATH = "/brand/icon-192.png";

export type EmailLink = { label: string; href: string };
export type EmailRow = { label: string; value: string };

export interface EmailContent {
  /** Línea de vista previa en la bandeja (oculta en el cuerpo). */
  preheader: string;
  heading: string;
  /** Párrafos de texto plano (se escapan). */
  paragraphs: string[];
  /** Ficha de datos (p. ej. fecha, método, dispositivo). */
  card?: { title?: string; rows: EmailRow[] };
  /** Lista con marca de verificación. */
  checks?: string[];
  /** Código de un solo uso, grande y centrado (reautenticación). */
  code?: string;
  /** Recuadro de aviso («¿No has sido tú?»). */
  alert?: { title: string; text: string; link?: EmailLink };
  primary?: EmailLink;
  /** Si se indica, «Si el botón no funciona, copia este enlace» con la dirección del botón principal. */
  showFallbackUrl?: boolean;
  /** Letra pequeña al final del cuerpo. */
  note?: string;
  /** Por qué recibe el correo (pie). Por defecto, «tienes una cuenta». */
  reason?: string;
}

const DEFAULT_REASON = `Te escribimos porque tienes una cuenta en ${site.name}. Es un correo de servicio o de seguridad de tu cuenta, sin publicidad.`;

export interface RenderOptions {
  /** Origen absoluto sin barra final para enlaces y logotipo. Por defecto, el del sitio (NEXT_PUBLIC_SITE_URL). */
  baseUrl?: string;
  /**
   * Botón VML para Outlook de escritorio con comentarios condicionales (por defecto, sí). Las plantillas de Supabase lo
   * desactivan: su motor de plantillas (Go html/template) puede quitar los comentarios y dejaría el enlace oculto con
   * mso-hide; sin VML, Outlook pinta el enlace normal.
   */
  outlookVml?: boolean;
}

/** Origen absoluto del sitio para los correos: solo http(s) y sin barra final; si no es válido, el de producción. */
export function emailBaseUrl(opts: RenderOptions = {}): string {
  const raw = (opts.baseUrl ?? site.url).trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s/"'<>]+$/i.test(raw) ? raw : PRODUCTION_URL;
}

/** Enlace absoluto a una ruta del sitio. */
export function absoluteUrl(path: string, opts: RenderOptions = {}): string {
  return `${emailBaseUrl(opts)}${path.startsWith("/") ? path : `/${path}`}`;
}

const p = (text: string, extra = "") =>
  `<p class="ecc-text" style="margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:24px;color:${C.tinta2};${extra}">${escapeHtml(text)}</p>`;

function button(link: EmailLink, vml: boolean): string {
  const href = escapeHtml(link.href);
  const label = escapeHtml(link.label);
  const anchor = `<a class="ecc-button" href="${href}" target="_blank" rel="noopener" style="display:inline-block;max-width:100%;box-sizing:border-box;padding:13px 26px;font-family:${FONT};font-size:16px;font-weight:bold;line-height:20px;color:#ffffff;text-decoration:none;border-radius:8px;${vml ? "mso-hide:all;" : ""}">${label}</a>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 8px;">
  <tr>
    <td align="center" bgcolor="${C.cobre}" style="border-radius:8px;background:${C.cobre};">
      ${vml ? `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:46px;v-text-anchor:middle;width:300px;" arcsize="16%" stroke="f" fillcolor="${C.cobre}"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${label}</center></v:roundrect><![endif]-->` : ""}
      ${vml ? `<!--[if !mso]><!-- -->${anchor}<!--<![endif]-->` : anchor}
    </td>
  </tr>
</table>`;
}

function card(c: NonNullable<EmailContent["card"]>): string {
  const title = c.title
    ? `<tr><td colspan="2" class="ecc-accent" style="padding:0 0 8px;font-family:${FONT};font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;color:${C.cobre};">${escapeHtml(c.title)}</td></tr>`
    : "";
  const rows = c.rows
    .map(
      (r) => `<tr>
        <td class="ecc-muted ecc-rule" valign="top" style="padding:9px 12px 9px 0;border-top:1px solid ${C.linea};font-family:${FONT};font-size:14px;line-height:20px;color:${C.tinta3};white-space:nowrap;">${escapeHtml(r.label)}</td>
        <td class="ecc-text ecc-rule" valign="top" style="padding:9px 0;border-top:1px solid ${C.linea};font-family:${FONT};font-size:14px;line-height:20px;font-weight:bold;color:${C.tinta};word-break:break-word;">${escapeHtml(r.value)}</td>
      </tr>`,
    )
    .join("\n");
  return `<table role="presentation" class="ecc-box" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.papel};border:1px solid ${C.linea};border-radius:10px;margin:4px 0 22px;">
  <tr><td style="padding:16px 18px 10px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${title}${rows}</table>
  </td></tr>
</table>`;
}

function checks(items: string[]): string {
  const rows = items
    .map(
      (it) => `<tr>
        <td valign="top" class="ecc-accent" style="width:26px;padding:5px 0;font-family:${FONT};font-size:16px;line-height:22px;font-weight:bold;color:${C.cobre};">&#10003;</td>
        <td valign="top" class="ecc-text" style="padding:5px 0;font-family:${FONT};font-size:15px;line-height:22px;color:${C.tinta2};">${escapeHtml(it)}</td>
      </tr>`,
    )
    .join("\n");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">${rows}</table>`;
}

function codeBox(code: string): string {
  return `<table role="presentation" class="ecc-box" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.cobreClaro};border-radius:10px;margin:4px 0 22px;">
  <tr><td align="center" class="ecc-heading" style="padding:18px 12px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:30px;line-height:36px;letter-spacing:0.25em;font-weight:bold;color:${C.azul};">${escapeHtml(code)}</td></tr>
</table>`;
}

function alertBox(a: NonNullable<EmailContent["alert"]>): string {
  const link = a.link
    ? ` <a href="${escapeHtml(a.link.href)}" target="_blank" rel="noopener" style="color:${C.aviso};font-weight:bold;text-decoration:underline;">${escapeHtml(a.link.label)}</a>`
    : "";
  return `<table role="presentation" class="ecc-alert" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.avisoClaro};border-left:4px solid ${C.aviso};border-radius:6px;margin:4px 0 22px;">
  <tr><td style="padding:14px 16px;font-family:${FONT};font-size:15px;line-height:22px;color:${C.tinta};" class="ecc-text">
    <strong style="display:block;margin:0 0 4px;color:${C.aviso};" class="ecc-alert-title">${escapeHtml(a.title)}</strong>${escapeHtml(a.text)}${link}
  </td></tr>
</table>`;
}

function fallback(href: string): string {
  return `<p class="ecc-muted" style="margin:16px 0 0;font-family:${FONT};font-size:13px;line-height:19px;color:${C.tinta3};">Si el botón no funciona, copia y pega este enlace en tu navegador:<br><a href="${escapeHtml(href)}" target="_blank" rel="noopener" style="color:${C.cobre};text-decoration:underline;word-break:break-all;">${escapeHtml(href)}</a></p>`;
}

/**
 * Documento HTML completo del correo.
 *
 * @param content - Bloques de contenido en texto plano (se escapan aquí).
 * @param opts - Origen para enlaces y logotipo.
 */
export function renderEmailHtml(content: EmailContent, opts: RenderOptions = {}): string {
  const base = emailBaseUrl(opts);
  const vml = opts.outlookVml !== false;
  const home = escapeHtml(base + "/");
  const logo = escapeHtml(`${base}${EMAIL_LOGO_PATH}`);
  const brand = escapeHtml(site.name);
  const contact = escapeHtml(site.email);
  const domain = escapeHtml(base.replace(/^https?:\/\//, ""));

  const body = [
    ...content.paragraphs.map((t) => p(t)),
    content.code ? codeBox(content.code) : "",
    content.card ? card(content.card) : "",
    content.checks?.length ? checks(content.checks) : "",
    content.primary ? button(content.primary, vml) : "",
    content.primary && content.showFallbackUrl ? fallback(content.primary.href) : "",
    content.alert ? `<div style="height:16px;line-height:16px;font-size:0;">&nbsp;</div>${alertBox(content.alert)}` : "",
    content.note ? p(content.note, `font-size:13px;line-height:19px;color:${C.tinta3};margin:16px 0 0;`).replace('class="ecc-text"', 'class="ecc-muted"') : "",
  ]
    .filter(Boolean)
    .join("\n              ");

  return `<!doctype html>
<html lang="es" dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
  <meta name="color-scheme" content="light dark">
  <meta name="supported-color-schemes" content="light dark">
  <title>${escapeHtml(content.heading)}</title>
${vml ? "  <!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->" : ""}
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body { margin: 0; padding: 0; -webkit-text-size-adjust: 100%; }
    a.ecc-button:hover { background: ${C.cobreOscuro}; }
    @media only screen and (max-width: 600px) {
      .ecc-container { width: 100% !important; max-width: 100% !important; }
      .ecc-pad { padding-left: 22px !important; padding-right: 22px !important; }
      .ecc-outer { padding: 12px 8px !important; }
      .ecc-h1 { font-size: 22px !important; line-height: 28px !important; }
    }
    @media (prefers-color-scheme: dark) {
      .ecc-page, .ecc-outer { background: #0a1220 !important; }
      .ecc-card { background: #101d33 !important; }
      .ecc-heading, .ecc-brand { color: #ffffff !important; }
      .ecc-text { color: #e3e8ef !important; }
      .ecc-muted { color: #aeb9c8 !important; }
      .ecc-accent { color: #e6a577 !important; }
      .ecc-box { background: #16294a !important; border-color: #2a3d66 !important; }
      .ecc-rule { border-color: #2a3d66 !important; }
      .ecc-alert { background: #3a1d1a !important; }
      .ecc-alert-title { color: #ffb4ab !important; }
      .ecc-footer { background: #0b1730 !important; border-color: #2a3d66 !important; }
      .ecc-card a:not(.ecc-button) { color: #e6a577 !important; }
      .ecc-card .ecc-alert a { color: #ffb4ab !important; }
    }
    [data-ogsc] .ecc-heading, [data-ogsc] .ecc-brand { color: #ffffff !important; }
    [data-ogsc] .ecc-text { color: #e3e8ef !important; }
    [data-ogsc] .ecc-muted { color: #aeb9c8 !important; }
  </style>
</head>
<body class="ecc-page" style="margin:0;padding:0;background:${C.papel};">
  <div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${C.papel};">${escapeHtml(content.preheader)}&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
  <table role="presentation" class="ecc-page" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.papel};">
    <tr>
      <td class="ecc-outer" align="center" style="padding:28px 12px;background:${C.papel};">
        <table role="presentation" class="ecc-container ecc-card" width="560" cellpadding="0" cellspacing="0" border="0" style="width:560px;max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid ${C.linea};">
          <tr>
            <td style="padding:0;font-size:0;line-height:0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
                <td width="72%" style="height:6px;line-height:6px;font-size:0;background:${C.azul};">&nbsp;</td>
                <td width="28%" style="height:6px;line-height:6px;font-size:0;background:${C.cobre};">&nbsp;</td>
              </tr></table>
            </td>
          </tr>
          <tr>
            <td class="ecc-pad" style="padding:26px 40px 6px;">
              <a href="${home}" target="_blank" rel="noopener" style="text-decoration:none;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                  <td valign="middle" style="padding:0 12px 0 0;"><img src="${logo}" width="40" height="40" alt="" style="display:block;width:40px;height:40px;border:0;border-radius:8px;outline:none;"></td>
                  <td valign="middle" class="ecc-brand" style="font-family:${FONT};font-size:17px;line-height:22px;font-weight:bold;color:${C.azul};">${brand}</td>
                </tr></table>
              </a>
            </td>
          </tr>
          <tr>
            <td class="ecc-pad" style="padding:22px 40px 30px;">
              <h1 class="ecc-heading ecc-h1" style="margin:0 0 18px;font-family:${FONT};font-size:24px;line-height:31px;font-weight:bold;color:${C.tinta};">${escapeHtml(content.heading)}</h1>
              ${body}
            </td>
          </tr>
          <tr>
            <td class="ecc-pad ecc-footer" style="padding:20px 40px 24px;background:${C.papel};border-top:1px solid ${C.linea};">
              <p class="ecc-muted" style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:19px;color:${C.tinta3};">¿Dudas? Responde a este correo o escríbenos a <a href="mailto:${contact}" style="color:${C.cobre};text-decoration:underline;">${contact}</a>.</p>
              <p class="ecc-muted" style="margin:0 0 6px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.tinta3};">${escapeHtml(content.reason ?? DEFAULT_REASON)}</p>
              <p class="ecc-muted" style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.tinta3};">${brand} · <a href="${home}" target="_blank" rel="noopener" style="color:${C.tinta3};text-decoration:underline;">${domain}</a></p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Texto plano alternativo con el mismo contenido (lo leen algunos clientes y los lectores de pantalla). Cada dato variable va en
 * una sola línea: un salto de línea en un nombre o en el navegador no puede inventar líneas nuevas.
 */
export function renderEmailText(content: EmailContent, opts: RenderOptions = {}): string {
  const base = emailBaseUrl(opts);
  const out: string[] = [oneLine(content.heading), ""];
  for (const t of content.paragraphs) out.push(oneLine(t), "");
  if (content.code) out.push(oneLine(content.code), "");
  if (content.card) {
    if (content.card.title) out.push(oneLine(content.card.title));
    for (const r of content.card.rows) out.push(`- ${oneLine(r.label)}: ${oneLine(r.value)}`);
    out.push("");
  }
  if (content.checks?.length) {
    for (const c of content.checks) out.push(`- ${oneLine(c)}`);
    out.push("");
  }
  if (content.primary) out.push(`${oneLine(content.primary.label)}: ${oneLine(content.primary.href)}`, "");
  if (content.alert) {
    out.push(`${oneLine(content.alert.title)} ${oneLine(content.alert.text)}`);
    if (content.alert.link) out.push(`${oneLine(content.alert.link.label)}: ${oneLine(content.alert.link.href)}`);
    out.push("");
  }
  if (content.note) out.push(oneLine(content.note), "");
  out.push(
    "--",
    `¿Dudas? Responde a este correo o escríbenos a ${site.email}.`,
    oneLine(content.reason ?? DEFAULT_REASON),
    `${site.name} · ${base}/`,
  );
  return out.join("\n");
}
