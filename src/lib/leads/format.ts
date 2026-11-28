import { channels, establishments, labelOf, markets, serviceOptions, situations, volumes } from "@/content/catalog";
import { levelLabel, type Level } from "@/rules/engine";
import type { StoredLead } from "./store";

const funnelLabel = { quick: "Presupuesto rápido", tool: "Herramienta gratuita", express: "Contacto exprés" } as const;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function leadRows(l: StoredLead): [string, string][] {
  const rows: [string, string | undefined][] = [
    ["Referencia", l.reference],
    ["Recibida", new Date(l.receivedAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })],
    ["Origen", funnelLabel[l.funnel] + (l.urgent ? " · URGENTE" : "")],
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

export function clientEmail(l: StoredLead) {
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
