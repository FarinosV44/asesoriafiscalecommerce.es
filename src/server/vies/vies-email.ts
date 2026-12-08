import { site } from "@/content/site";
import { displayVat } from "@/lib/vies/format";
import { deliverAccountEmail, type DeliverDeps, type DeliverOutcome } from "@/server/email/deliver";
import { oneLine } from "@/server/email/escape";
import { absoluteUrl, renderEmailHtml, renderEmailText, type EmailContent, type EmailLang, type RenderOptions } from "@/server/email/layout";
import { teamRecipient } from "@/server/services/notify";
import { formatMadridDateTime, greeting, type RenderedEmail } from "@/server/email/templates";
import { cleanUserText } from "@/server/team/invite-email";

/**
 * Correos de la Vigilancia VIES (D-097): cuando un número vigilado cambia de estado en el VIES, un correo a las personas con rol de
 * propietario o administrador de la empresa (en el idioma que se guardó al añadir el número) y uno interno al equipo (siempre en español).
 *
 * Tipo `vies_status` en `email_log` (reserva con clave única por número y cambio: un reintento del trabajo no duplica, un cambio posterior sí
 * genera otro aviso). Nunca lanza.
 *
 * Datos personales: el número de IVA de un autónomo es un dato personal. El correo al cliente lo lleva (lo guardó él y pidió el aviso); el del
 * equipo es un aviso de servicio neutro con el nombre de la empresa, el estado y el número ENMASCARADO (prefijo del país y los tres últimos
 * caracteres), con el enlace a la ficha del titular de la cuenta en el panel. El cliente sabe que el equipo recibe el aviso (lo dicen su
 * pantalla, el correo y la política de privacidad). El nombre de la empresa es texto del cliente: va saneado y dentro de frases fijas.
 * Estados cerrados (`active` y `not_active`): ningún texto del VIES (nombre, dirección) llega al correo.
 */
export type ViesWatchStatus = "active" | "not_active";

export interface ViesAlert {
  id: string;
  country: string;
  number: string;
  status: ViesWatchStatus;
  previous_status: ViesWatchStatus | null;
  status_changed_at: string;
  lang: EmailLang;
  entity_id: string;
  /** Titular de la cuenta de la empresa: clave estable de la reserva del aviso interno (la empresa puede quedarse sin destinatarios). */
  billing_owner_id: string;
  entity_name: string;
  recipients: { user_id: string; email: string; name: string | null }[];
}

/** Tope diario por persona y tipo (`email_log_claim`): una empresa con 5 números que cambian a la vez no llega a 20. */
export const VIES_STATUS_DAILY_MAX = 20;

/** Clave única de un cambio: el número (id) y el instante del cambio. Un reintento del mismo cambio es «duplicate»; el siguiente cambio es otra clave. */
export const viesDedupeKey = (watchId: string, changedAt: string, audience: "client" | "team", userId?: string) =>
  `vies:${audience}:${watchId}:${changedAt.replace(/[^0-9A-Za-z]/g, "")}${userId ? `:${userId.slice(0, 8)}` : ""}`.slice(0, 200);

const STATUS_LABEL: Record<EmailLang, Record<ViesWatchStatus, string>> = {
  es: { active: "Activo en el VIES", not_active: "No activo en el VIES" },
  en: { active: "Active in VIES", not_active: "Not active in VIES" },
};

/** «ES***678»: el prefijo del país y los tres últimos caracteres; el resto, fuera (un NIF de autónomo es un dato personal). */
export function maskVat(country: string, number: string): string {
  const full = displayVat(country, number);
  if (full.length <= 6) return `${full.slice(0, 2)}***`;
  return `${full.slice(0, 2)}***${full.slice(-3)}`;
}

function isStatus(v: unknown): v is ViesWatchStatus {
  return v === "active" || v === "not_active";
}

/** Valida la forma del aviso que devuelve la base de datos; null si no cumple (se descarta sin enviar ni registrar datos). */
export function parseViesAlert(raw: unknown): ViesAlert | null {
  if (typeof raw !== "object" || raw === null) return null;
  const a = raw as Record<string, unknown>;
  if (typeof a.id !== "string" || typeof a.country !== "string" || typeof a.number !== "string") return null;
  if (!isStatus(a.status) || (a.previous_status !== null && !isStatus(a.previous_status))) return null;
  if (typeof a.status_changed_at !== "string" || Number.isNaN(Date.parse(a.status_changed_at))) return null;
  if (typeof a.entity_id !== "string" || typeof a.billing_owner_id !== "string") return null;
  const recipients = Array.isArray(a.recipients)
    ? a.recipients.flatMap((r) => {
        if (typeof r !== "object" || r === null) return [];
        const x = r as Record<string, unknown>;
        return typeof x.user_id === "string" && typeof x.email === "string" ? [{ user_id: x.user_id, email: x.email, name: typeof x.name === "string" ? x.name : null }] : [];
      })
    : [];
  return {
    id: a.id,
    country: a.country,
    number: a.number,
    status: a.status,
    previous_status: (a.previous_status as ViesWatchStatus | null) ?? null,
    status_changed_at: a.status_changed_at,
    lang: a.lang === "es" ? "es" : "en",
    entity_id: a.entity_id,
    billing_owner_id: a.billing_owner_id,
    entity_name: typeof a.entity_name === "string" ? a.entity_name : "",
    recipients,
  };
}

export function renderViesClientEmail(alert: ViesAlert, recipientName: string | null, opts: RenderOptions = {}): RenderedEmail {
  const lang: EmailLang = opts.lang === "es" ? "es" : "en";
  const o: RenderOptions = { ...opts, lang };
  const vat = displayVat(alert.country, alert.number);
  const company = cleanUserText(alert.entity_name, 120);
  const when = formatMadridDateTime(new Date(alert.status_changed_at), lang);
  const now = STATUS_LABEL[lang][alert.status];
  const before = alert.previous_status ? STATUS_LABEL[lang][alert.previous_status] : "-";
  const active = alert.status === "active";
  const link = absoluteUrl("/app/vies/", o);
  const content: EmailContent =
    lang === "es"
      ? {
          preheader: `${vat}: ahora «${now.toLowerCase()}».`,
          heading: active ? "Un número vigilado vuelve a estar activo" : "Un número vigilado ha dejado de estar activo",
          paragraphs: [
            greeting(recipientName, "es"),
            active
              ? `El VIES, el sistema de la Comisión Europea para comprobar números de IVA, ahora da como activo el número ${vat}${company ? ` de ${company}` : ""}.`
              : `El VIES, el sistema de la Comisión Europea para comprobar números de IVA, ya no da como activo el número ${vat}${company ? ` de ${company}` : ""}.`,
            active
              ? "Es la confirmación que suelen pedir los proveedores y las plataformas para facturar sin IVA operaciones entre empresas de la UE."
              : "Puede deberse a una baja o un cambio en el registro de operadores intracomunitarios de su país, a un alta todavía en trámite o a un dato aún sin actualizar. Antes de emitir facturas sin IVA, confírmalo con la administración tributaria de ese país.",
          ],
          card: {
            rows: [
              { label: "Número", value: vat },
              { label: "Estado anterior", value: before },
              { label: "Estado actual", value: now },
              { label: "Detectado", value: when },
            ],
          },
          primary: { label: "Ver la vigilancia VIES", href: link },
          showFallbackUrl: true,
          note: "La comprobación se hace una vez al día. Un resultado «no disponible» del VIES no cuenta como cambio: solo avisamos cuando el VIES contesta con claridad. El equipo de ECC recibe también este aviso, con el número enmascarado, para poder ayudarte si lo necesitas.",
          reason: `Recibes este correo porque eres propietario o administrador de una empresa con vigilancia VIES en ${site.name}. Es un aviso de servicio, sin publicidad. Puedes dejar de recibirlo quitando el número en el área privada.`,
        }
      : {
          preheader: `${vat}: now "${now.toLowerCase()}".`,
          heading: active ? "A number you monitor is active again" : "A number you monitor is no longer active",
          paragraphs: [
            greeting(recipientName, "en"),
            active
              ? `VIES, the European Commission system for checking VAT numbers, now reports ${vat}${company ? ` (${company})` : ""} as active.`
              : `VIES, the European Commission system for checking VAT numbers, no longer reports ${vat}${company ? ` (${company})` : ""} as active.`,
            active
              ? "This is the confirmation suppliers and platforms usually ask for before zero-rating business-to-business sales within the EU."
              : "It can be caused by a deregistration or a change in the intra-EU operators register of that country, a registration still being processed, or data that has not been updated yet. Before issuing invoices without VAT, confirm it with that country's tax authority.",
          ],
          card: {
            rows: [
              { label: "Number", value: vat },
              { label: "Previous status", value: before },
              { label: "Current status", value: now },
              { label: "Detected", value: when },
            ],
          },
          primary: { label: "View VIES monitoring", href: link },
          showFallbackUrl: true,
          note: "The check runs once a day. An \"unavailable\" answer from VIES does not count as a change: we only write when VIES answers clearly. The ECC team also receives this notice, with the number masked, so that it can help you if you need it.",
          reason: `You are receiving this because you are an owner or administrator of a company with VIES monitoring at ${site.name}. It is a service notice, not marketing. You can stop it by removing the number in your account.`,
        };
  const subject = lang === "es" ? `VIES: ${vat} ahora figura como ${active ? "activo" : "no activo"}` : `VIES: ${vat} is now ${active ? "active" : "not active"}`;
  return { subject: oneLine(subject), html: renderEmailHtml(content, o), text: renderEmailText(content, o) };
}

/** Aviso interno: siempre en español, con el número enmascarado y el enlace al panel de la empresa. */
export function renderViesTeamEmail(alert: ViesAlert, opts: RenderOptions = {}): RenderedEmail {
  const o: RenderOptions = { ...opts, lang: "es" };
  const masked = maskVat(alert.country, alert.number);
  const company = cleanUserText(alert.entity_name, 120) || "(sin nombre)";
  const now = STATUS_LABEL.es[alert.status];
  const before = alert.previous_status ? STATUS_LABEL.es[alert.previous_status] : "-";
  const content: EmailContent = {
    preheader: `${masked}: ${now.toLowerCase()}`,
    heading: "Cambio de estado en la vigilancia VIES",
    paragraphs: ["Un número que vigila un cliente en la plataforma ha cambiado de estado en el VIES. Es un aviso de servicio: el cliente ya ha recibido el suyo."],
    card: {
      rows: [
        { label: "Empresa", value: company },
        { label: "Número", value: masked },
        { label: "Antes", value: before },
        { label: "Ahora", value: now },
        { label: "Detectado", value: formatMadridDateTime(new Date(alert.status_changed_at), "es") },
      ],
    },
    primary: { label: "Abrir el cliente en el panel", href: absoluteUrl(`/admin/usuarios/${encodeURIComponent(alert.billing_owner_id)}/`, o) },
    showFallbackUrl: true,
    reason: "Aviso interno de la plataforma para el equipo. El número va enmascarado.",
  };
  return { subject: oneLine(`VIES: cambio de estado de ${masked} (${now})`), html: renderEmailHtml(content, o), text: renderEmailText(content, o) };
}

export interface ViesNotifyResult {
  /** Destinatarios del cliente con envío hecho o ya hecho antes. */
  delivered: number;
  /** Envíos que fallaron y merecen reintento (el aviso queda pendiente). */
  failed: number;
  /** Sin Resend ni registro de envíos: no se ha intentado nada (el aviso queda pendiente). */
  disabled: number;
}

const DONE: ReadonlySet<DeliverOutcome> = new Set(["sent", "duplicate"]);

/**
 * Envía el aviso a cada propietario o administrador y al equipo. `duplicate` cuenta como hecho (ya se envió en otra ejecución); `skipped`
 * (dirección no válida) y `suppressed` (tope diario) no se reintentan eternamente: `skipped` se da por hecho, `suppressed` y `failed`
 * dejan el aviso pendiente para la siguiente ejecución. Nunca lanza.
 */
export async function notifyViesChange(deps: DeliverDeps, alert: ViesAlert, baseUrl?: string, env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Promise<ViesNotifyResult> {
  const result: ViesNotifyResult = { delivered: 0, failed: 0, disabled: 0 };
  const tally = (o: DeliverOutcome) => {
    if (DONE.has(o) || o === "skipped") result.delivered++;
    else if (o === "disabled") result.disabled++;
    else result.failed++;
  };
  const opts = (lang: EmailLang): RenderOptions => ({ lang, ...(baseUrl ? { baseUrl } : {}) });
  for (const r of alert.recipients) {
    try {
      tally(
        await deliverAccountEmail(deps, {
          userId: r.user_id,
          kind: "vies_status",
          dedupeKey: viesDedupeKey(alert.id, alert.status_changed_at, "client", r.user_id),
          dailyMax: VIES_STATUS_DAILY_MAX,
          to: r.email,
          render: () => renderViesClientEmail(alert, r.name ? cleanUserText(r.name, 80) || null : null, opts(alert.lang)),
        }),
      );
    } catch {
      result.failed++;
    }
  }
  // El aviso al equipo se reserva a nombre del titular de la cuenta de la empresa (clave estable, la tabla pide un titular) y sale aunque la
  // empresa no tenga ahora ningún destinatario con correo confirmado.
  const holder = alert.billing_owner_id;
  {
    try {
      tally(
        await deliverAccountEmail(deps, {
          userId: holder,
          kind: "vies_status",
          dedupeKey: viesDedupeKey(alert.id, alert.status_changed_at, "team"),
          dailyMax: VIES_STATUS_DAILY_MAX,
          to: teamRecipient(env),
          render: () => renderViesTeamEmail(alert, opts("es")),
        }),
      );
    } catch {
      result.failed++;
    }
  }
  return result;
}
