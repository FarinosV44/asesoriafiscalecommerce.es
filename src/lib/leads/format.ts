import { channels, establishments, labelOf, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { levelLabel, type Level } from "@/rules/engine";
import type { StoredLead } from "./store";
import { countryLabel, ui } from "@/content/intl/ui";

const funnelLabel = { quick: "Presupuesto rápido", tool: "Herramienta gratuita", express: "Contacto exprés", intl: "Captación internacional" } as const;
const langLabel = { es: "Español", en: "Inglés", fr: "Francés", de: "Alemán" } as const;
const esUi = ui.en.form; // las etiquetas de códigos se muestran en inglés + código para el equipo
const lbl = (list: { code: string; label: string }[], code?: string) => (code ? `${list.find((o) => o.code === code)?.label ?? code} (${code})` : undefined);

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function leadRows(l: StoredLead): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Referencia", l.reference],
    ["Recibida", new Date(l.receivedAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })],
    ["Origen", funnelLabel[l.funnel] + (l.urgent ? " · URGENTE" : "")],
    ["Idioma", l.locale && l.locale !== "es" ? langLabel[l.locale] : undefined],
    ["País de establecimiento", l.intl?.country ? countryLabel(l.intl.country, "es") : undefined],
    ["Rol", lbl(esUi.roles, l.intl?.role)],
    ["Necesidad", l.intl?.needs.length ? l.intl.needs.map((n) => lbl(esUi.needs, n)).join(", ") : undefined],
    ["Canales en España", l.intl?.channels.length ? l.intl.channels.map((c) => lbl(esUi.channelOptions, c)).join(", ") : undefined],
    ["Producto", l.intl?.product],
    ["Clientes", lbl(esUi.salesOptions, l.intl?.sales)],
    ["Estado", lbl(esUi.statusOptions, l.intl?.status)],
    ["Plazo", lbl(esUi.urgencyOptions, l.intl?.urgency)],
    ["Nombre", l.name],
    ["Correo", l.email || undefined],
    ["Teléfono", l.phone || undefined],
    ["Empresa", l.company],
    ["Establecida en", l.establishment && labelOf(establishments, l.establishment)],
    ["Situación", l.situation && labelOf(situations, l.situation)],
    ["Servicios", l.services.map((s) => labelOf(serviceOptions, s)).join(", ") || undefined],
    ["Países", l.markets.map((m) => labelOf(markets, m)).join(", ") || undefined],
    ["Canales", l.channels.map((c) => labelOf(channels, c)).join(", ") || undefined],
    ["Volumen fuera", l.volume && labelOf(volumes, l.volume)],
    ["Mensaje", l.message],
    ["Página de envío", l.sourcePage],
    ["Página de entrada", l.landingPage],
    ["Referente", l.referrer],
    ["Campaña", l.utm ? [l.utm.source, l.utm.medium, l.utm.campaign].filter(Boolean).join(" / ") || undefined : undefined],
    ["Comunicaciones comerciales", l.marketing ? "Acepta" : "No acepta"],
  ];
  return rows.filter((r): r is [string, string] => Boolean(r[1]));
}

export function teamEmail(l: StoredLead) {
  const rows = leadRows(l);
  const toolText = l.tool
    ? `\n\nDiagnóstico (${l.tool.slug}, reglas ${l.tool.rulesVersion}, orientativo):\n` +
      l.tool.findings.map((f) => `- [${levelLabel[f.level as Level] ?? f.level}] ${f.title}`).join("\n")
    : "";
  const text = rows.map(([k, v]) => `${k}: ${v}`).join("\n") + toolText;
  const html =
    `<table style="font-family:Arial,sans-serif;font-size:14px;border-collapse:collapse">` +
    rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#6b5f56;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;white-space:pre-wrap">${esc(v)}</td></tr>`).join("") +
    `</table>` +
    (l.tool
      ? `<h3 style="font-family:Arial,sans-serif">Diagnóstico orientativo (${esc(l.tool.slug)})</h3><ul style="font-family:Arial,sans-serif;font-size:14px">` +
        l.tool.findings.map((f) => `<li><b>${esc(levelLabel[f.level as Level] ?? f.level)}</b>: ${esc(f.title)}</li>`).join("") +
        `</ul>`
      : "");
  const subject = `${l.urgent ? "[URGENTE] " : ""}Solicitud ${l.reference} · ${funnelLabel[l.funnel]} · ${l.company || l.name}`;
  return { subject, text, html };
}

const clientCopy = {
  en: (l: StoredLead) => ({
    subject: `We have received your request (${l.reference})`,
    text: `Dear ${l.name},

Thank you for contacting European Commerce Compliance. Your reference is ${l.reference}.

A professional will review your request and reply on working days (Spanish time). If it is urgent, call +34 960 382 362 and quote the reference.

This acknowledgement does not mean we have accepted the engagement and does not stop any deadline. The professional relationship starts when you accept our quote in writing.

Kind regards,
European Commerce Compliance
Legal backing: Praetoria Abogados, Spain`,
  }),
  fr: (l: StoredLead) => ({
    subject: `Nous avons bien reçu votre demande (${l.reference})`,
    text: `Bonjour ${l.name},

Merci d'avoir contacté European Commerce Compliance. Votre référence est ${l.reference}.

Un professionnel étudiera votre demande et vous répondra les jours ouvrables (heure espagnole). En cas d'urgence, appelez le +34 960 382 362 en indiquant la référence.

Cet accusé de réception ne vaut pas acceptation de la mission et n'interrompt aucun délai. La relation professionnelle commence lorsque vous acceptez notre devis par écrit.

Cordialement,
European Commerce Compliance
Cabinet partenaire : Praetoria Abogados, Espagne`,
  }),
  de: (l: StoredLead) => ({
    subject: `Wir haben Ihre Anfrage erhalten (${l.reference})`,
    text: `Guten Tag ${l.name},

vielen Dank für Ihre Anfrage bei European Commerce Compliance. Ihre Referenz lautet ${l.reference}.

Eine Fachperson prüft Ihre Anfrage und antwortet an Werktagen (spanische Zeit). Bei Dringlichkeit rufen Sie +34 960 382 362 an und nennen die Referenz.

Diese Eingangsbestätigung bedeutet keine Mandatsannahme und hemmt keine Fristen. Das Mandat beginnt, wenn Sie unser Angebot schriftlich annehmen.

Mit freundlichen Grüßen
European Commerce Compliance
Rechtlicher Partner: Praetoria Abogados, Spanien`,
  }),
};

export function clientEmail(l: StoredLead) {
  if (l.locale && l.locale !== "es") return clientCopy[l.locale](l);
  const subject = `Hemos recibido tu solicitud (${l.reference})`;
  const text = `Hola, ${l.name}:

Hemos recibido tu solicitud en European Commerce Compliance. Su referencia es ${l.reference}.

Un profesional del equipo la revisará y te contestará en horario laboral. Si es urgente, llámanos al +34 960 382 362 indicando la referencia.

Este acuse no supone la aceptación del encargo ni interrumpe ningún plazo. La relación profesional empieza cuando aceptes por escrito nuestro presupuesto.

Un saludo,
European Commerce Compliance
Con el respaldo jurídico de Praetoria Abogados`;
  return { subject, text };
}
