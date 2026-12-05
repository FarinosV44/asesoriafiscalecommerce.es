import { channels, establishments, labelOf, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { levelLabel, type Level } from "@/rules/engine";
import type { StoredLead } from "./store";
import { countryLabel, ui } from "@/content/intl/ui";

const funnelLabel = { quick: "Presupuesto rápido", tool: "Herramienta gratuita", express: "Contacto exprés", intl: "Captación internacional", notify: "Aviso de apertura de la plataforma" } as const;
const langLabel = { es: "Español", en: "Inglés", fr: "Francés", de: "Alemán", it: "Italiano", nl: "Neerlandés" } as const;
const esUi = ui.es.form; // etiquetas del equipo en español + código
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
    ["Materiales de envase", l.intl?.materials?.length ? l.intl.materials.map((m) => lbl(esUi.epr.materialOptions, m)).join(", ") : undefined],
    ["Toneladas/año (aprox.)", lbl(esUi.epr.tonnesOptions, l.intl?.tonnes)],
    ["Destino de los envases", lbl(esUi.epr.flowOptions, l.intl?.flow)],
    ["Sistema colectivo (SCRAP)", lbl(esUi.epr.schemeOptions, l.intl?.scheme)],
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
  it: (l: StoredLead) => ({
    subject: `Abbiamo ricevuto la sua richiesta (${l.reference})`,
    text: `Gentile ${l.name},

grazie per aver contattato European Commerce Compliance. Il suo riferimento è ${l.reference}.

Un professionista esaminerà la richiesta e le risponderà nei giorni lavorativi (ora spagnola). Se è urgente, chiami il +34 960 382 362 indicando il riferimento.

Questa conferma di ricezione non comporta l'accettazione dell'incarico e non sospende alcun termine. Il rapporto professionale inizia quando accetta per iscritto il nostro preventivo.

Cordiali saluti
European Commerce Compliance
Studio legale: Praetoria Abogados, Spagna`,
  }),
  nl: (l: StoredLead) => ({
    subject: `Wij hebben uw aanvraag ontvangen (${l.reference})`,
    text: `Geachte ${l.name},

Dank u voor uw bericht aan European Commerce Compliance. Uw referentie is ${l.reference}.

Een professional bekijkt uw aanvraag en antwoordt op werkdagen (Spaanse tijd). Is het dringend, bel dan +34 960 382 362 en vermeld de referentie.

Deze ontvangstbevestiging betekent niet dat wij de opdracht hebben aanvaard en schort geen termijnen op. De samenwerking begint wanneer u onze offerte schriftelijk aanvaardt.

Met vriendelijke groet,
European Commerce Compliance
Advocatenkantoor: Praetoria Abogados, Spanje`,
  }),
};

export function clientEmail(l: StoredLead) {
  if (l.funnel === "notify" && l.locale === "en") {
    return {
      subject: `We'll let you know when the platform opens (${l.reference})`,
      text: `Dear ${l.name},

We have added your email to the list for the opening of the European Commerce Compliance platform. We will only use it for that notice.

If you need help with a registration or a deadline in the meantime, reply to this email or call +34 960 382 362.

Kind regards,
European Commerce Compliance
Legal backing: Praetoria Abogados, Spain`,
    };
  }
  if (l.locale && l.locale !== "es") return clientCopy[l.locale](l);
  if (l.funnel === "notify") {
    return {
      subject: `Te avisaremos cuando abra la plataforma (${l.reference})`,
      text: `Hola, ${l.name}:

Hemos apuntado tu correo para avisarte cuando abra la plataforma de European Commerce Compliance. Solo lo usaremos para ese aviso.

Si mientras tanto necesitas ayuda con un registro o un plazo, contesta a este correo o llámanos al +34 960 382 362.

Un saludo,
European Commerce Compliance
Con el respaldo jurídico de Praetoria Abogados`,
    };
  }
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
